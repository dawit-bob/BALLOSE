import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { notify } from '../lib/audit.js';
import { screenText } from '../lib/social.js';
import { checkBadges } from '../lib/progression.js';
const MAX_MEMBERS = 30;
async function membership(teamId, userId) {
    return one('SELECT role FROM team_members WHERE team_id=$1 AND user_id=$2', [teamId, userId]);
}
export default async function teamRoutes(app) {
    app.get('/teams', async (req) => {
        const f = parse(z.object({ q: z.string().max(40).optional() }), req.query);
        return q(`SELECT t.id, t.name, t.tag, t.description, t.points, t.is_public,
        (SELECT count(*) FROM team_members m WHERE m.team_id=t.id AND m.role <> 'invited')::int AS members
      FROM teams t WHERE t.tenant_id=$1 AND t.is_public AND ($2::text IS NULL OR t.name ILIKE '%'||$2||'%' OR t.tag ILIKE $2||'%')
      ORDER BY t.points DESC LIMIT 50`, [req.tenantId, f.q ?? null]);
    });
    app.get('/me/teams', async (req) => {
        const u = requireUser(req);
        return q(`SELECT t.id, t.name, t.tag, t.points, m.role FROM team_members m JOIN teams t ON t.id=m.team_id WHERE m.user_id=$1 ORDER BY m.role='invited', t.name`, [u.id]);
    });
    app.post('/teams', async (req, reply) => {
        const u = requireUser(req);
        const b = parse(z.object({
            name: z.string().min(3).max(32), tag: z.string().min(2).max(5).regex(/^[A-Za-z0-9]+$/),
            description: z.string().max(280).default(''), isPublic: z.boolean().default(true),
        }), req.body);
        const name = screenText(b.name), desc = screenText(b.description);
        if (name.flagged)
            throw badRequest('Please choose a different team name');
        const owned = await one('SELECT count(*)::int AS n FROM teams WHERE owner_id=$1', [u.id]);
        if ((owned?.n ?? 0) >= 3)
            throw conflict('You can captain up to 3 teams');
        const t = await tx(async (c) => {
            const { rows: [team] } = await c.query(`INSERT INTO teams (tenant_id, name, tag, description, is_public, owner_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, name, tag`, [req.tenantId, name.clean, b.tag.toUpperCase(), desc.clean, b.isPublic, u.id]);
            await c.query(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1,$2,'captain')`, [team.id, u.id]);
            return team;
        });
        await checkBadges(u.id);
        reply.status(201);
        return t;
    });
    app.get('/teams/:id', async (req) => {
        const id = parse(uuid, req.params.id);
        const t = await one(`SELECT id, name, tag, description, points, is_public, created_at FROM teams WHERE id=$1 AND tenant_id=$2`, [id, req.tenantId]);
        if (!t)
            throw notFound('Team');
        const mine = req.user ? await membership(id, req.user.id) : null;
        if (!t.is_public && !mine)
            throw notFound('Team');
        const members = await q(`SELECT u.username, u.display_name, u.avatar, u.level, m.role, m.joined_at FROM team_members m JOIN users u ON u.id=m.user_id
      WHERE m.team_id=$1 AND m.role <> 'invited' ORDER BY (m.role='captain') DESC, (m.role='officer') DESC, u.level DESC`, [id]);
        const tournaments = await q(`SELECT tr.id, tr.title, tr.status, tr.ends_at FROM tournaments tr WHERE tr.team_based AND EXISTS
      (SELECT 1 FROM tournament_entries e WHERE e.tournament_id=tr.id AND e.team_id=$1) ORDER BY tr.ends_at DESC LIMIT 10`, [id]);
        const achievements = await q(`SELECT kind, payload, created_at FROM activity WHERE kind='team_achievement' AND payload->>'teamId'=$1 ORDER BY created_at DESC LIMIT 10`, [id]);
        return { ...t, members, myRole: mine?.role ?? null, tournaments, achievements };
    });
    app.post('/teams/:id/join', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const t = await one('SELECT id, is_public, owner_id, name FROM teams WHERE id=$1 AND tenant_id=$2', [id, req.tenantId]);
        if (!t)
            throw notFound('Team');
        const m = await membership(id, u.id);
        if (m && m.role !== 'invited')
            throw conflict('Already a member');
        if (!t.is_public && !m)
            throw forbidden('This team is invite-only');
        const count = await one(`SELECT count(*)::int AS n FROM team_members WHERE team_id=$1 AND role <> 'invited'`, [id]);
        if ((count?.n ?? 0) >= MAX_MEMBERS)
            throw conflict('Team is full');
        await q(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1,$2,'member') ON CONFLICT (team_id, user_id) DO UPDATE SET role='member', joined_at=now()`, [id, u.id]);
        await notify(t.owner_id, 'team_join', { team: t.name, username: u.username });
        await checkBadges(u.id);
        return { ok: true };
    });
    app.post('/teams/:id/invite', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const { username } = parse(z.object({ username: z.string() }), req.body);
        const m = await membership(id, u.id);
        if (!m || !['captain', 'officer'].includes(m.role))
            throw forbidden('Only captains and officers can invite');
        const t = await one(`SELECT id, is_minor FROM users WHERE tenant_id=$1 AND username=lower($2) AND status='active'`, [req.tenantId, username]);
        if (!t)
            throw notFound('Player');
        if (!u.isMinor && t.is_minor)
            throw forbidden('This player cannot be invited');
        await q(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1,$2,'invited') ON CONFLICT DO NOTHING`, [id, t.id]);
        const team = await one('SELECT name FROM teams WHERE id=$1', [id]);
        await notify(t.id, 'team_invite', { teamId: id, team: team.name, from: u.username });
        return { ok: true };
    });
    app.post('/teams/:id/leave', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const m = await membership(id, u.id);
        if (!m)
            throw notFound('Membership');
        if (m.role === 'captain') {
            const next = await one(`SELECT user_id FROM team_members WHERE team_id=$1 AND user_id<>$2 AND role IN ('officer','member') ORDER BY (role='officer') DESC, joined_at LIMIT 1`, [id, u.id]);
            if (!next) {
                await q('DELETE FROM teams WHERE id=$1', [id]);
                return { ok: true, disbanded: true };
            }
            await q(`UPDATE team_members SET role='captain' WHERE team_id=$1 AND user_id=$2`, [id, next.user_id]);
            await q('UPDATE teams SET owner_id=$2 WHERE id=$1', [id, next.user_id]);
        }
        await q('DELETE FROM team_members WHERE team_id=$1 AND user_id=$2', [id, u.id]);
        return { ok: true };
    });
    app.post('/teams/:id/members/:username/role', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const { role } = parse(z.object({ role: z.enum(['officer', 'member', 'remove']) }), req.body);
        const m = await membership(id, u.id);
        if (m?.role !== 'captain')
            throw forbidden('Only the captain can manage members');
        const t = await one(`SELECT id FROM users WHERE tenant_id=$1 AND username=lower($2)`, [req.tenantId, req.params.username]);
        if (!t || t.id === u.id)
            throw badRequest('Invalid member');
        if (role === 'remove')
            await q('DELETE FROM team_members WHERE team_id=$1 AND user_id=$2', [id, t.id]);
        else
            await q(`UPDATE team_members SET role=$3 WHERE team_id=$1 AND user_id=$2 AND role <> 'invited'`, [id, t.id, role]);
        return { ok: true };
    });
}
//# sourceMappingURL=teams.js.map