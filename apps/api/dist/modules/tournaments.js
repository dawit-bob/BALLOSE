import { z } from 'zod';
import crypto from 'node:crypto';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { hasRole, requireRole, requireUser } from '../lib/auth.js';
import { activity, audit, notify } from '../lib/audit.js';
import { awardXp, grantBadge } from '../lib/progression.js';
const createSchema = z.object({
    title: z.string().min(3).max(80),
    description: z.string().max(2000).default(''),
    gameId: uuid,
    format: z.enum(['leaderboard', 'knockout', 'league']).default('leaderboard'),
    cadence: z.enum(['daily', 'weekly', 'monthly', 'one_off', 'seasonal']).default('one_off'),
    teamBased: z.boolean().default(false),
    visibility: z.enum(['public', 'private']).default('public'),
    region: z.string().length(2).optional(),
    maxParticipants: z.number().int().min(2).max(100000).optional(),
    attemptsAllowed: z.number().int().min(1).max(1000).optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    rules: z.string().min(10).max(5000),
    prizeType: z.enum(['none', 'cosmetic', 'xp', 'real_world']).default('xp'),
    prizeDescription: z.string().max(500).optional(),
    eligibility: z.string().max(2000).optional(),
    legalReviewed: z.boolean().default(false),
    sponsorCampaignId: uuid.optional(),
});
export async function assertTournamentPlayable(tournamentId, userId, gameId) {
    const t = await one(`SELECT t.*, e.attempts, e.disqualified FROM tournaments t
    LEFT JOIN tournament_entries e ON e.tournament_id=t.id AND e.user_id=$2 WHERE t.id=$1`, [tournamentId, userId]);
    if (!t || t.game_id !== gameId)
        throw notFound('Tournament');
    if (t.attempts === null || t.attempts === undefined)
        throw forbidden('Join the tournament first');
    if (t.disqualified)
        throw forbidden('You have been disqualified from this tournament');
    const now = new Date();
    if (now < new Date(t.starts_at) || now > new Date(t.ends_at) || t.status !== 'live')
        throw conflict('Tournament is not live');
    if (t.attempts_allowed && t.attempts >= t.attempts_allowed)
        throw conflict('No attempts remaining');
    await q('UPDATE tournament_entries SET attempts=attempts+1 WHERE tournament_id=$1 AND user_id=$2', [tournamentId, userId]);
}
export async function onTournamentScore(tournamentId, userId, score) {
    const t = await one(`SELECT t.id, t.format, g.score_direction FROM tournaments t JOIN games g ON g.id=t.game_id WHERE t.id=$1`, [tournamentId]);
    if (!t)
        return { counted: false };
    const better = t.score_direction === 'asc' ? 'LEAST' : 'GREATEST';
    await q(`UPDATE tournament_entries SET best_score = CASE WHEN best_score IS NULL THEN $3 ELSE ${better}(best_score, $3) END WHERE tournament_id=$1 AND user_id=$2`, [tournamentId, userId, score]);
    if (t.format === 'knockout') {
        // Record into the player's open match in the current round
        const m = await one(`SELECT * FROM tournament_matches WHERE tournament_id=$1 AND winner_id IS NULL AND (a_user=$2 OR b_user=$2) ORDER BY round DESC LIMIT 1`, [tournamentId, userId]);
        if (m) {
            const col = m.a_user === userId ? 'a_score' : 'b_score';
            await q(`UPDATE tournament_matches SET ${col} = CASE WHEN ${col} IS NULL THEN $2 ELSE ${better}(${col}, $2) END WHERE id=$1`, [m.id, score]);
        }
    }
    return { counted: true };
}
export async function tournamentStandings(tournamentId, limit = 100) {
    const t = await one(`SELECT t.team_based, g.score_direction FROM tournaments t JOIN games g ON g.id=t.game_id WHERE t.id=$1`, [tournamentId]);
    if (!t)
        throw notFound('Tournament');
    const dir = t.score_direction === 'asc' ? 'ASC' : 'DESC';
    if (t.team_based) {
        // Team score: sum of the best 3 member scores (asc games: lower is better, so sum of best 3 lowest)
        return q(`WITH ranked AS (
        SELECT e.team_id, e.best_score, row_number() OVER (PARTITION BY e.team_id ORDER BY e.best_score ${dir}) AS rn
        FROM tournament_entries e WHERE e.tournament_id=$1 AND e.best_score IS NOT NULL AND NOT e.disqualified AND e.team_id IS NOT NULL)
      SELECT rank() OVER (ORDER BY sum(best_score) ${dir})::int AS rank, tm.id AS team_id, tm.name, tm.tag, sum(best_score)::bigint AS score, count(*)::int AS counted_members
      FROM ranked r JOIN teams tm ON tm.id=r.team_id WHERE rn <= 3 GROUP BY tm.id ORDER BY rank LIMIT $2`, [tournamentId, limit]);
    }
    return q(`SELECT rank() OVER (ORDER BY e.best_score ${dir}, e.joined_at)::int AS rank, e.best_score AS score, e.attempts,
      u.username, u.display_name, u.avatar, u.level, CASE WHEN u.is_minor THEN NULL ELSE u.country END AS country
    FROM tournament_entries e JOIN users u ON u.id=e.user_id
    WHERE e.tournament_id=$1 AND e.best_score IS NOT NULL AND NOT e.disqualified ORDER BY rank LIMIT $2`, [tournamentId, limit]);
}
/** Seeds round 1 of a knockout bracket from entries (random seeding, byes for odd counts). */
export async function seedKnockout(tournamentId) {
    const entries = await q('SELECT user_id FROM tournament_entries WHERE tournament_id=$1 AND NOT disqualified ORDER BY random()', [tournamentId]);
    if (entries.length < 2)
        return 0;
    let slot = 0;
    for (let i = 0; i < entries.length; i += 2) {
        const a = entries[i].user_id, b = entries[i + 1]?.user_id ?? null;
        await q(`INSERT INTO tournament_matches (tournament_id, round, slot, a_user, b_user, winner_id) VALUES ($1,1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [tournamentId, slot++, a, b, b ? null : a]);
    }
    return slot;
}
/** Resolves the current knockout round and creates the next. Missing scores lose; double no-show → lower seed (a) advances. */
export async function advanceKnockout(tournamentId) {
    const t = await one(`SELECT g.score_direction FROM tournaments t JOIN games g ON g.id=t.game_id WHERE t.id=$1`, [tournamentId]);
    const cur = await one('SELECT max(round) AS r FROM tournament_matches WHERE tournament_id=$1', [tournamentId]);
    if (!cur?.r)
        return { round: 0, done: false };
    const matches = await q('SELECT * FROM tournament_matches WHERE tournament_id=$1 AND round=$2 ORDER BY slot', [tournamentId, cur.r]);
    const asc = t.score_direction === 'asc';
    const winners = [];
    for (const m of matches) {
        let w = m.winner_id;
        if (!w) {
            if (m.a_score === null && m.b_score === null)
                w = m.a_user;
            else if (m.a_score === null)
                w = m.b_user;
            else if (m.b_score === null)
                w = m.a_user;
            else
                w = (asc ? m.a_score <= m.b_score : m.a_score >= m.b_score) ? m.a_user : m.b_user;
            await q('UPDATE tournament_matches SET winner_id=$2 WHERE id=$1', [m.id, w]);
        }
        winners.push(w);
    }
    if (winners.length <= 1)
        return { round: cur.r, done: true, champion: winners[0] };
    for (let i = 0, slot = 0; i < winners.length; i += 2, slot++) {
        const a = winners[i], b = winners[i + 1] ?? null;
        await q(`INSERT INTO tournament_matches (tournament_id, round, slot, a_user, b_user, winner_id) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [tournamentId, cur.r + 1, slot, a, b, b ? null : a]);
    }
    return { round: cur.r + 1, done: false };
}
/** Closes a tournament: awards XP to the top finishers, champion badge, and team points. Idempotent via xp_ledger refs. */
export async function finishTournament(tournamentId) {
    const t = await one('SELECT * FROM tournaments WHERE id=$1', [tournamentId]);
    if (!t || t.status === 'finished' || t.status === 'cancelled')
        return;
    let champion;
    if (t.format === 'knockout') {
        let r;
        let guard = 0;
        do {
            r = await advanceKnockout(tournamentId);
            guard++;
        } while (!r.done && guard < 20);
        champion = r.champion;
    }
    const standings = t.team_based ? [] : await tournamentStandings(tournamentId, 10);
    const prizes = [300, 200, 150, 100, 80, 60, 50, 40, 30, 20];
    if (!t.team_based) {
        for (const [i, s] of standings.entries()) {
            const u = await one('SELECT id FROM users WHERE username=lower($1) AND tenant_id=$2', [s.username, t.tenant_id]);
            if (!u)
                continue;
            if (t.prize_type !== 'none')
                await awardXp(u.id, prizes[i], 'tournament', `${tournamentId}:${i + 1}`);
            await notify(u.id, 'tournament_result', { tournamentId, title: t.title, rank: s.rank });
            if (i === 0 && !champion)
                champion = u.id;
        }
    }
    else {
        const teams = await tournamentStandings(tournamentId, 10);
        for (const [i, tm] of teams.entries()) {
            await q('UPDATE teams SET points = points + $2 WHERE id=$1', [tm.team_id, [500, 300, 200, 100, 80, 60, 50, 40, 30, 20][i]]);
            if (i === 0) {
                const cap = await one(`SELECT user_id FROM team_members WHERE team_id=$1 AND role='captain'`, [tm.team_id]);
                if (cap)
                    await activity(cap.user_id, 'team_achievement', { teamId: tm.team_id, title: `Won ${t.title}` }, 'public');
            }
        }
    }
    if (champion) {
        await grantBadge(champion, 'tournament_champion');
        await activity(champion, 'tournament_won', { title: t.title, tournamentId }, 'public');
    }
    await q(`UPDATE tournaments SET status='finished' WHERE id=$1`, [tournamentId]);
}
export default async function tournamentRoutes(app) {
    app.get('/tournaments', async (req) => {
        const f = parse(z.object({ status: z.enum(['live', 'scheduled', 'finished']).optional(), cadence: z.string().optional() }), req.query);
        return q(`SELECT t.id, t.title, t.description, t.format, t.cadence, t.team_based, t.region, t.starts_at, t.ends_at, t.status, t.prize_type, t.prize_description,
        g.slug AS game_slug, g.title AS game_title, g.cover_url, c.name AS sponsor_name, c.branding AS sponsor_branding,
        (SELECT count(*) FROM tournament_entries e WHERE e.tournament_id=t.id)::int AS participants
      FROM tournaments t JOIN games g ON g.id=t.game_id LEFT JOIN campaigns c ON c.id=t.sponsor_campaign_id
      WHERE t.tenant_id=$1 AND t.visibility='public' AND t.status <> 'draft' AND ($2::text IS NULL OR t.status=$2) AND ($3::text IS NULL OR t.cadence=$3)
      ORDER BY (t.status='live') DESC, t.starts_at ASC LIMIT 60`, [req.tenantId, f.status ?? null, f.cadence ?? null]);
    });
    app.post('/tournaments', async (req, reply) => {
        const u = requireUser(req);
        const b = parse(createSchema, req.body);
        const staff = hasRole(u, ['moderator']);
        if (b.endsAt <= b.startsAt)
            throw badRequest('End must be after start');
        // Players may run private, non-prize tournaments among friends. Public/prize/sponsored tournaments are staff or business-run.
        if (!staff) {
            let sponsoredByMe = false;
            if (b.sponsorCampaignId) {
                // Businesses may run public tournaments under their own active, approved campaign.
                const c = await one(`SELECT 1 FROM campaigns c JOIN org_members m ON m.org_id=c.org_id WHERE c.id=$1 AND m.user_id=$2 AND c.status='active'`, [b.sponsorCampaignId, u.id]);
                if (!c)
                    throw forbidden('Sponsor campaign must be one of your active campaigns');
                sponsoredByMe = true;
            }
            if (b.visibility !== 'private' && !sponsoredByMe)
                throw forbidden('Only private tournaments can be created by players');
            if (b.prizeType === 'real_world' || b.prizeType === 'cosmetic')
                throw forbidden('Prizes require a staff-run tournament');
        }
        if (b.prizeType === 'real_world') {
            if (!b.legalReviewed || !b.eligibility)
                throw badRequest('Real-world prizes require legal review and published eligibility rules');
            requireRole(req, 'admin');
        }
        const joinCode = b.visibility === 'private' ? crypto.randomBytes(4).toString('hex').toUpperCase() : null;
        const status = b.startsAt <= new Date() ? 'live' : 'scheduled';
        const t = await one(`INSERT INTO tournaments (tenant_id, title, description, game_id, format, cadence, team_based, visibility, join_code, region, max_participants,
        attempts_allowed, starts_at, ends_at, status, rules, prize_type, prize_description, eligibility, legal_reviewed, sponsor_campaign_id, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id, join_code, status`, [req.tenantId, b.title, b.description, b.gameId, b.format, b.cadence, b.teamBased, b.visibility, joinCode, b.region ?? null, b.maxParticipants ?? null,
            b.attemptsAllowed ?? null, b.startsAt, b.endsAt, status, b.rules, b.prizeType, b.prizeDescription ?? null, b.eligibility ?? null, b.legalReviewed,
            b.sponsorCampaignId ?? null, u.id]);
        await audit(req, 'tournament.create', 'tournament', t.id, { title: b.title, prize: b.prizeType });
        reply.status(201);
        return t;
    });
    app.get('/tournaments/by-code/:code', async (req) => {
        const t = await one(`SELECT id, title FROM tournaments WHERE tenant_id=$1 AND join_code=$2 AND status IN ('scheduled','live')`, [req.tenantId, String(req.params.code).toUpperCase()]);
        if (!t)
            throw notFound('Tournament');
        return t;
    });
    app.get('/tournaments/:id', async (req) => {
        const id = parse(uuid, req.params.id);
        const t = await one(`SELECT t.*, g.slug AS game_slug, g.title AS game_title, g.cover_url, g.score_direction, c.name AS sponsor_name, c.branding AS sponsor_branding,
        (SELECT count(*) FROM tournament_entries e WHERE e.tournament_id=t.id)::int AS participants
      FROM tournaments t JOIN games g ON g.id=t.game_id LEFT JOIN campaigns c ON c.id=t.sponsor_campaign_id WHERE t.id=$1 AND t.tenant_id=$2`, [id, req.tenantId]);
        if (!t)
            throw notFound('Tournament');
        const me = req.user ? await one('SELECT best_score, attempts, team_id, disqualified FROM tournament_entries WHERE tournament_id=$1 AND user_id=$2', [id, req.user.id]) : null;
        if (t.visibility === 'private' && !me && t.created_by !== req.user?.id)
            return { id: t.id, title: t.title, visibility: 'private', requiresCode: true };
        if (t.created_by !== req.user?.id)
            delete t.join_code;
        const bracket = t.format === 'knockout' ? await q(`SELECT m.round, m.slot, m.a_score, m.b_score, ua.username AS a, ub.username AS b, uw.username AS winner
      FROM tournament_matches m LEFT JOIN users ua ON ua.id=m.a_user LEFT JOIN users ub ON ub.id=m.b_user LEFT JOIN users uw ON uw.id=m.winner_id
      WHERE m.tournament_id=$1 ORDER BY m.round, m.slot`, [id]) : [];
        return { ...t, me, standings: await tournamentStandings(id, 100), bracket };
    });
    app.post('/tournaments/:id/join', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ joinCode: z.string().optional(), teamId: uuid.optional() }), req.body ?? {});
        return tx(async (c) => {
            const { rows: [t] } = await c.query('SELECT * FROM tournaments WHERE id=$1 AND tenant_id=$2 FOR UPDATE', [id, req.tenantId]);
            if (!t)
                throw notFound('Tournament');
            if (!['scheduled', 'live'].includes(t.status))
                throw conflict('Registration is closed');
            if (t.format === 'knockout' && t.status === 'live')
                throw conflict('Knockout brackets close when the tournament starts');
            if (t.visibility === 'private' && b.joinCode !== t.join_code)
                throw forbidden('Invalid join code');
            if (t.region) {
                const me = (await c.query('SELECT country FROM users WHERE id=$1', [u.id])).rows[0];
                if (me?.country !== t.region)
                    throw forbidden(`This tournament is limited to ${t.region}`);
            }
            if (t.prize_type === 'real_world' && u.isMinor)
                throw forbidden('Prize tournaments are limited to players 18+');
            const { rows: [{ n }] } = await c.query('SELECT count(*)::int AS n FROM tournament_entries WHERE tournament_id=$1', [id]);
            if (t.max_participants && n >= t.max_participants)
                throw conflict('Tournament is full');
            let teamId = null;
            if (t.team_based) {
                if (!b.teamId)
                    throw badRequest('Choose a team to represent');
                const m = (await c.query(`SELECT 1 FROM team_members WHERE team_id=$1 AND user_id=$2 AND role <> 'invited'`, [b.teamId, u.id])).rows[0];
                if (!m)
                    throw forbidden('You are not a member of that team');
                teamId = b.teamId;
            }
            await c.query(`INSERT INTO tournament_entries (tournament_id, user_id, team_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [id, u.id, teamId]);
            return { joined: true };
        });
    });
    app.post('/tournaments/:id/disputes', async (req, reply) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ reason: z.string().min(10).max(2000), sessionId: uuid.optional() }), req.body);
        const d = await one(`INSERT INTO disputes (tournament_id, session_id, user_id, reason) VALUES ($1,$2,$3,$4) RETURNING id, status`, [id, b.sessionId ?? null, u.id, b.reason]);
        reply.status(201);
        return d;
    });
    // Staff controls
    app.post('/tournaments/:id/start', async (req) => {
        requireRole(req, 'moderator');
        const id = parse(uuid, req.params.id);
        const t = await one(`UPDATE tournaments SET status='live', starts_at=LEAST(starts_at, now()) WHERE id=$1 AND status='scheduled' RETURNING format`, [id]);
        if (!t)
            throw conflict('Tournament is not in a startable state');
        const matches = t.format === 'knockout' ? await seedKnockout(id) : 0;
        await audit(req, 'tournament.start', 'tournament', id);
        return { ok: true, matches };
    });
    app.post('/tournaments/:id/advance', async (req) => {
        requireRole(req, 'moderator');
        const id = parse(uuid, req.params.id);
        const r = await advanceKnockout(id);
        await audit(req, 'tournament.advance', 'tournament', id, r);
        return r;
    });
    app.post('/tournaments/:id/finish', async (req) => {
        requireRole(req, 'moderator');
        const id = parse(uuid, req.params.id);
        await finishTournament(id);
        await audit(req, 'tournament.finish', 'tournament', id);
        return { ok: true };
    });
    app.post('/tournaments/:id/disqualify', async (req) => {
        requireRole(req, 'moderator');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ username: z.string(), reason: z.string().min(3) }), req.body);
        const u = await one('SELECT id FROM users WHERE username=lower($1) AND tenant_id=$2', [b.username, req.tenantId]);
        if (!u)
            throw notFound('Player');
        await q('UPDATE tournament_entries SET disqualified=true WHERE tournament_id=$1 AND user_id=$2', [id, u.id]);
        await notify(u.id, 'tournament_disqualified', { tournamentId: id, reason: b.reason });
        await audit(req, 'tournament.disqualify', 'tournament', id, b);
        return { ok: true };
    });
}
//# sourceMappingURL=tournaments.js.map