import { z } from 'zod';
import crypto from 'node:crypto';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { activity, notify } from '../lib/audit.js';
import { awardXp, bumpMissions } from '../lib/progression.js';
import { areFriends, isBlockedEitherWay } from '../lib/social.js';
const code = () => crypto.randomBytes(5).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g, 'X').slice(0, 7);
const BATTLE_VIEW = `b.id, b.invite_code, b.status, b.challenger_score, b.opponent_score, b.expires_at, b.created_at, b.completed_at, b.rematch_of,
  g.id AS game_id, g.slug AS game_slug, g.title AS game_title, g.cover_url, g.score_direction,
  c.username AS challenger, c.display_name AS challenger_name, c.avatar AS challenger_avatar,
  o.username AS opponent, o.display_name AS opponent_name, o.avatar AS opponent_avatar,
  w.username AS winner`;
const BATTLE_FROM = `FROM battles b JOIN games g ON g.id=b.game_id JOIN users c ON c.id=b.challenger_id
  LEFT JOIN users o ON o.id=b.opponent_id LEFT JOIN users w ON w.id=b.winner_id`;
/** Hide the opponent's score until you have played — keeps it fair. */
function present(b, viewer, viewerIsChallenger) {
    if (b.status !== 'completed' && viewer) {
        const myScore = viewerIsChallenger ? b.challenger_score : b.opponent_score;
        if (myScore === null) {
            if (viewerIsChallenger)
                b.opponent_score = b.opponent_score === null ? null : 'hidden';
            else
                b.challenger_score = b.challenger_score === null ? null : 'hidden';
        }
    }
    return b;
}
export async function onBattleScore(battleId, userId, score) {
    return tx(async (c) => {
        const { rows: [b] } = await c.query(`SELECT b.*, g.score_direction, g.title FROM battles b JOIN games g ON g.id=b.game_id WHERE b.id=$1 FOR UPDATE`, [battleId]);
        if (!b || !['pending', 'active'].includes(b.status))
            return { counted: false };
        const isChallenger = b.challenger_id === userId;
        const col = isChallenger ? 'challenger_score' : 'opponent_score';
        if (b[col] !== null)
            return { counted: false, reason: 'already_played' };
        b[col] = score;
        await c.query(`UPDATE battles SET ${col}=$2 WHERE id=$1`, [battleId, score]);
        const other = isChallenger ? b.opponent_id : b.challenger_id;
        if (b.challenger_score !== null && b.opponent_score !== null && b.opponent_id) {
            const asc = b.score_direction === 'asc';
            let winner = null;
            if (b.challenger_score !== b.opponent_score) {
                const challengerWins = asc ? b.challenger_score < b.opponent_score : b.challenger_score > b.opponent_score;
                winner = challengerWins ? b.challenger_id : b.opponent_id;
            }
            await c.query(`UPDATE battles SET status='completed', winner_id=$2, completed_at=now() WHERE id=$1`, [battleId, winner]);
            for (const p of [b.challenger_id, b.opponent_id]) {
                await awardXp(p, p === winner ? 40 : 15, 'battle', battleId, c);
                await notify(p, 'battle_result', { battleId, game: b.title, won: p === winner, draw: winner === null }, c);
            }
            if (winner) {
                await bumpMissions(winner, 'battles_won', 1, c);
                await activity(winner, 'battle_won', { game: b.title, battleId }, 'friends', c);
            }
            return { counted: true, completed: true, won: winner === userId, draw: winner === null };
        }
        if (other)
            await notify(other, 'battle_your_turn', { battleId, game: b.title }, c);
        return { counted: true, completed: false };
    });
}
export default async function battleRoutes(app) {
    app.post('/battles', async (req, reply) => {
        const u = requireUser(req);
        const b = parse(z.object({ gameId: uuid, opponent: z.string().optional(), rematchOf: uuid.optional() }), req.body);
        const g = await one(`SELECT id, supports_battles, status, title FROM games WHERE id=$1`, [b.gameId]);
        if (!g || g.status !== 'published')
            throw notFound('Game');
        if (!g.supports_battles)
            throw badRequest('This game does not support battles');
        let opponentId = null;
        if (b.opponent) {
            const o = await one(`SELECT id FROM users WHERE tenant_id=$1 AND username=lower($2) AND status='active'`, [req.tenantId, b.opponent]);
            if (!o)
                throw notFound('Opponent');
            if (o.id === u.id)
                throw badRequest('You cannot battle yourself');
            if (await isBlockedEitherWay(u.id, o.id))
                throw notFound('Opponent');
            if (!(await areFriends(u.id, o.id)))
                throw forbidden('You can challenge friends directly, or share an invite link');
            opponentId = o.id;
        }
        const open = await one(`SELECT count(*)::int AS n FROM battles WHERE challenger_id=$1 AND status IN ('pending','active')`, [u.id]);
        if ((open?.n ?? 0) >= 25)
            throw conflict('You have too many open battles');
        const row = await one(`INSERT INTO battles (tenant_id, game_id, challenger_id, opponent_id, invite_code, status, expires_at, rematch_of)
      VALUES ($1,$2,$3,$4,$5,$6, now() + interval '48 hours', $7) RETURNING id, invite_code`, [req.tenantId, b.gameId, u.id, opponentId, code(), opponentId ? 'active' : 'pending', b.rematchOf ?? null]);
        if (opponentId)
            await notify(opponentId, 'battle_challenge', { battleId: row.id, from: u.username, game: g.title });
        reply.status(201);
        return { id: row.id, inviteCode: row.invite_code, inviteUrl: `/battle/${row.invite_code}` };
    });
    app.get('/battles/invite/:code', async (req) => {
        const { code: c } = req.params;
        const b = await one(`SELECT ${BATTLE_VIEW} ${BATTLE_FROM} WHERE b.invite_code=$1 AND b.tenant_id=$2`, [c, req.tenantId]);
        if (!b)
            throw notFound('Battle');
        // Invite preview never reveals scores
        return { ...b, challenger_score: b.challenger_score === null ? null : 'hidden', opponent_score: null };
    });
    app.post('/battles/invite/:code/accept', async (req) => {
        const u = requireUser(req);
        const { code: c } = req.params;
        const b = await one(`SELECT * FROM battles WHERE invite_code=$1 AND tenant_id=$2`, [c, req.tenantId]);
        if (!b)
            throw notFound('Battle');
        if (b.challenger_id === u.id)
            throw badRequest('This is your own battle');
        if (b.opponent_id && b.opponent_id !== u.id)
            throw conflict('Someone already accepted this battle');
        if (new Date(b.expires_at) < new Date())
            throw conflict('This battle has expired');
        if (await isBlockedEitherWay(u.id, b.challenger_id))
            throw notFound('Battle');
        await q(`UPDATE battles SET opponent_id=$2, status='active' WHERE id=$1 AND (opponent_id IS NULL OR opponent_id=$2)`, [b.id, u.id]);
        await notify(b.challenger_id, 'battle_accepted', { battleId: b.id, by: u.username });
        return { id: b.id, status: 'active' };
    });
    app.post('/battles/:id/decline', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const r = await q(`UPDATE battles SET status='declined' WHERE id=$1 AND opponent_id=$2 AND status IN ('pending','active') AND opponent_score IS NULL RETURNING challenger_id`, [id, u.id]);
        if (!r.length)
            throw notFound('Battle');
        await notify(r[0].challenger_id, 'battle_declined', { battleId: id, by: u.username });
        return { ok: true };
    });
    app.get('/battles', async (req) => {
        const u = requireUser(req);
        const rows = await q(`SELECT ${BATTLE_VIEW}, (b.challenger_id=$1) AS is_challenger ${BATTLE_FROM}
      WHERE (b.challenger_id=$1 OR b.opponent_id=$1) ORDER BY (b.status IN ('pending','active')) DESC, b.created_at DESC LIMIT 50`, [u.id]);
        return rows.map((r) => present(r, u.id, r.is_challenger));
    });
    app.get('/battles/:id', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const b = await one(`SELECT ${BATTLE_VIEW}, (b.challenger_id=$2) AS is_challenger, b.challenger_id, b.opponent_id ${BATTLE_FROM} WHERE b.id=$1`, [id, u.id]);
        if (!b || ![b.challenger_id, b.opponent_id].includes(u.id))
            throw notFound('Battle');
        delete b.challenger_id;
        delete b.opponent_id;
        return present(b, u.id, b.is_challenger);
    });
    app.get('/battles/head-to-head/:username', async (req) => {
        const u = requireUser(req);
        const o = await one(`SELECT id FROM users WHERE tenant_id=$1 AND username=lower($2)`, [req.tenantId, req.params.username]);
        if (!o)
            throw notFound('Player');
        const r = await one(`SELECT
        count(*) FILTER (WHERE winner_id=$1)::int AS wins,
        count(*) FILTER (WHERE winner_id=$2)::int AS losses,
        count(*) FILTER (WHERE winner_id IS NULL)::int AS draws,
        count(*)::int AS played
      FROM battles WHERE status='completed' AND ((challenger_id=$1 AND opponent_id=$2) OR (challenger_id=$2 AND opponent_id=$1))`, [u.id, o.id]);
        return r;
    });
}
//# sourceMappingURL=battles.js.map