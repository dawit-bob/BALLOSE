import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { randomToken, requireUser } from '../lib/auth.js';
import { judgeSession } from '../lib/anticheat.js';
import { awardXp, bumpMissions, checkBadges, touchStreak } from '../lib/progression.js';
import { track } from '../lib/audit.js';
import { onDailyScore } from './daily.js';
import { onBattleScore } from './battles.js';
import { onTournamentScore, assertTournamentPlayable } from './tournaments.js';
const PLAY_XP = 10;
const PLAY_XP_DAILY_CAP = 20; // sessions per day that earn base XP — discourages grinding
export default async function sessionRoutes(app) {
    app.post('/sessions', async (req, reply) => {
        const b = parse(z.object({
            gameId: uuid,
            context: z.enum(['free', 'daily', 'battle', 'tournament', 'team', 'campaign']).default('free'),
            contextId: uuid.optional(),
            device: z.enum(['desktop', 'mobile', 'tablet']).optional(),
        }), req.body);
        const game = await one(`SELECT id, status, age_rating FROM games WHERE id=$1`, [b.gameId]);
        if (!game || game.status !== 'published')
            throw notFound('Game');
        if (game.age_rating === 'M' && (!req.user || req.user.isMinor))
            throw forbidden('This game is not available for your account');
        if (b.context !== 'free' && b.context !== 'campaign')
            requireUser(req);
        if (b.context !== 'free' && !b.contextId)
            throw badRequest('contextId required for this context');
        if (b.context === 'tournament')
            await assertTournamentPlayable(b.contextId, req.user.id, b.gameId);
        if (b.context === 'battle') {
            const bt = await one(`SELECT * FROM battles WHERE id=$1`, [b.contextId]);
            if (!bt || bt.game_id !== b.gameId)
                throw notFound('Battle');
            if (![bt.challenger_id, bt.opponent_id].includes(req.user.id))
                throw forbidden('Not part of this battle');
            if (!['pending', 'active'].includes(bt.status))
                throw conflict('Battle is closed');
            const mine = bt.challenger_id === req.user.id ? bt.challenger_score : bt.opponent_score;
            if (mine !== null)
                throw conflict('You already played this battle');
        }
        if (b.context === 'daily') {
            const ch = await one(`SELECT game_id, day FROM daily_challenges WHERE id=$1`, [b.contextId]);
            if (!ch || ch.game_id !== b.gameId)
                throw notFound('Daily challenge');
        }
        const nonce = randomToken(16);
        const s = await one(`INSERT INTO play_sessions (tenant_id, user_id, game_id, context, context_id, nonce, device) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, started_at`, [req.tenantId, req.user?.id ?? null, b.gameId, b.context, b.contextId ?? null, nonce, b.device ?? null]);
        await track('game_start', { tenantId: req.tenantId, userId: req.user?.id, gameId: b.gameId, props: { context: b.context }, device: b.device });
        reply.status(201);
        return { sessionId: s.id, nonce, startedAt: s.started_at };
    });
    app.post('/sessions/:id/finish', async (req) => {
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ nonce: z.string().min(8), score: z.number(), clientMs: z.number().int().min(0) }), req.body);
        const s = await one(`SELECT s.*, g.min_session_ms, g.max_score_per_second, g.max_score, g.score_time_unit_ms, g.title AS game_title
      FROM play_sessions s JOIN games g ON g.id=s.game_id WHERE s.id=$1`, [id]);
        if (!s || s.nonce !== b.nonce)
            throw notFound('Session');
        if (s.user_id && s.user_id !== req.user?.id)
            throw forbidden('Session belongs to another player');
        if (s.status !== 'open')
            throw conflict('Session already finished');
        const recent = await one(`SELECT count(*)::int AS n FROM play_sessions WHERE user_id IS NOT DISTINCT FROM $1 AND game_id=$2 AND started_at > now() - interval '1 minute'`, [s.user_id, s.game_id]);
        const p99 = await one(`SELECT percentile_cont(0.99) WITHIN GROUP (ORDER BY score) AS p FROM
      (SELECT score FROM play_sessions WHERE game_id=$1 AND status='valid' ORDER BY ended_at DESC LIMIT 2000) x HAVING count(*) >= 50`, [s.game_id]);
        const now = new Date();
        const verdict = judgeSession({
            startedAt: new Date(s.started_at), now, score: b.score, clientMs: b.clientMs,
            game: { min_session_ms: s.min_session_ms, max_score_per_second: Number(s.max_score_per_second), max_score: s.max_score, score_time_unit_ms: s.score_time_unit_ms },
            recentSessionsLastMinute: recent?.n ?? 0, p99: p99?.p ?? null,
        });
        // Conditional update guards against double-submits racing each other
        const upd = await q(`UPDATE play_sessions SET ended_at=$2, score=$3, client_ms=$4, status=$5, flag_reason=$6 WHERE id=$1 AND status='open' RETURNING id`, [id, now, Number.isFinite(b.score) ? Math.max(0, Math.trunc(b.score)) : 0, b.clientMs, verdict.status, verdict.reason ?? null]);
        if (!upd.length)
            throw conflict('Session already finished');
        await q('UPDATE games SET play_count = play_count + 1 WHERE id=$1', [s.game_id]);
        await track('game_end', { tenantId: s.tenant_id, userId: s.user_id, gameId: s.game_id, props: { score: b.score, ms: b.clientMs, verdict: verdict.status, context: s.context } });
        const result = { status: verdict.status, reason: verdict.reason, score: Math.trunc(b.score), xpGained: 0, newBadges: [] };
        if (verdict.status !== 'valid' || !s.user_id)
            return result;
        const uid = s.user_id;
        const best = await one(`SELECT max(score) AS best FROM play_sessions WHERE user_id=$1 AND game_id=$2 AND status='valid' AND id <> $3`, [uid, s.game_id, id]);
        result.personalBest = best?.best == null || b.score > best.best;
        const todayCount = await one(`SELECT count(*)::int AS n FROM xp_ledger WHERE user_id=$1 AND reason='play' AND created_at::date = now()::date`, [uid]);
        if ((todayCount?.n ?? 0) < PLAY_XP_DAILY_CAP)
            result.xpGained += await awardXp(uid, PLAY_XP + (result.personalBest ? 5 : 0), 'play', id);
        result.streak = await touchStreak(uid);
        await bumpMissions(uid, 'plays');
        const firstPlay = await one(`SELECT count(*)::int AS n FROM play_sessions WHERE user_id=$1 AND game_id=$2 AND status='valid'`, [uid, s.game_id]);
        if (firstPlay?.n === 1)
            await bumpMissions(uid, 'distinct_games');
        if (s.context === 'daily')
            Object.assign(result, await onDailyScore(s.context_id, uid, Math.trunc(b.score)));
        if (s.context === 'battle')
            Object.assign(result, { battle: await onBattleScore(s.context_id, uid, Math.trunc(b.score)) });
        if (s.context === 'tournament')
            Object.assign(result, { tournament: await onTournamentScore(s.context_id, uid, Math.trunc(b.score)) });
        if (s.context === 'campaign')
            await track('campaign_play', { tenantId: s.tenant_id, userId: uid, gameId: s.game_id, campaignId: s.context_id });
        result.newBadges = await checkBadges(uid);
        const xp = await one('SELECT xp, level FROM users WHERE id=$1', [uid]);
        result.player = xp;
        return result;
    });
    // ── Cloud saves (SDK) ──
    app.get('/saves/:gameId', async (req) => {
        const u = requireUser(req);
        const gameId = parse(uuid, req.params.gameId);
        const s = await one('SELECT data, updated_at FROM cloud_saves WHERE user_id=$1 AND game_id=$2', [u.id, gameId]);
        return s ?? { data: null };
    });
    app.put('/saves/:gameId', async (req) => {
        const u = requireUser(req);
        const gameId = parse(uuid, req.params.gameId);
        const b = parse(z.object({ data: z.record(z.string(), z.unknown()) }), req.body);
        if (JSON.stringify(b.data).length > 64_000)
            throw badRequest('Save data exceeds 64KB');
        await q(`INSERT INTO cloud_saves (user_id, game_id, data) VALUES ($1,$2,$3)
      ON CONFLICT (user_id, game_id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`, [u.id, gameId, JSON.stringify(b.data)]);
        return { ok: true };
    });
}
//# sourceMappingURL=sessions.js.map