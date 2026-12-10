import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { hasRole, requireUser, verifyAccessToken } from '../lib/auth.js';
import { awardXp, bumpMissions } from '../lib/progression.js';
import { notify } from '../lib/audit.js';
import { hostLine } from '../lib/ai.js';
const rooms = new Map();
function broadcast(showId, msg) {
    const data = JSON.stringify(msg);
    for (const c of rooms.get(showId) ?? [])
        if (c.ws.readyState === 1)
            c.ws.send(data);
}
function audience(showId) { return rooms.get(showId)?.size ?? 0; }
async function loadShow(id) {
    return one(`SELECT s.*, qz.title AS quiz_title, qz.kind AS quiz_kind, (SELECT count(*) FROM quiz_questions qq WHERE qq.quiz_id=s.quiz_id)::int AS total_questions
    FROM live_shows s JOIN quizzes qz ON qz.id=s.quiz_id WHERE s.id=$1`, [id]);
}
async function showLeaderboard(id, limit = 20) {
    return q(`SELECT rank() OVER (ORDER BY sum(a.points) DESC)::int AS rank, u.username, u.display_name, u.avatar, sum(a.points)::int AS points,
      count(*) FILTER (WHERE a.correct)::int AS correct
    FROM live_show_answers a JOIN users u ON u.id=a.user_id WHERE a.show_id=$1 GROUP BY u.id ORDER BY points DESC LIMIT $2`, [id, limit]);
}
async function currentQuestion(show) {
    if (!show.current_position)
        return null;
    return one('SELECT id, position, prompt, choices, correct_index, explanation, time_limit_s FROM quiz_questions WHERE quiz_id=$1 AND position=$2', [show.quiz_id, show.current_position]);
}
async function publicState(id) {
    const s = await loadShow(id);
    if (!s)
        return null;
    const qq = await currentQuestion(s);
    return {
        type: 'state', showId: id, title: s.title, status: s.status, position: s.current_position, total: s.total_questions, audience: audience(id),
        question: qq && s.status === 'live' ? { id: qq.id, position: qq.position, prompt: qq.prompt, choices: qq.choices, timeLimitS: qq.time_limit_s, openedAt: s.question_opened_at } : null,
    };
}
export async function control(showId, actor, action) {
    const s = await loadShow(showId);
    if (!s)
        throw notFound('Show');
    if (s.host_id !== actor.id && !hasRole(actor, ['moderator']))
        throw forbidden('Only the host can control this show');
    if (action === 'start') {
        if (s.status !== 'scheduled')
            throw conflict('Show already started');
        await q(`UPDATE live_shows SET status='live', current_position=NULL WHERE id=$1`, [showId]);
        broadcast(showId, { type: 'host', text: await hostLine('welcome', { title: s.title, audience: audience(showId) }) });
        const regs = await q('SELECT user_id FROM live_show_registrations WHERE show_id=$1', [showId]);
        for (const r of regs)
            await notify(r.user_id, 'show_live', { showId, title: s.title });
    }
    else if (action === 'next') {
        if (s.status !== 'live')
            throw conflict('Show is not live');
        const next = (s.current_position ?? 0) + 1;
        if (next > s.total_questions)
            return control(showId, actor, 'end');
        await q(`UPDATE live_shows SET current_position=$2, question_opened_at=now() WHERE id=$1`, [showId, next]);
        const qq = await one('SELECT prompt FROM quiz_questions WHERE quiz_id=$1 AND position=$2', [s.quiz_id, next]);
        broadcast(showId, { type: 'host', text: await hostLine('question', { n: next, total: s.total_questions, prompt: qq?.prompt }) });
    }
    else if (action === 'reveal') {
        const qq = await currentQuestion(s);
        if (!qq)
            throw conflict('No open question');
        const dist = await q('SELECT choice, count(*)::int AS n FROM live_show_answers WHERE show_id=$1 AND question_id=$2 GROUP BY choice', [showId, qq.id]);
        const leaderboard = await showLeaderboard(showId, 10);
        broadcast(showId, { type: 'reveal', questionId: qq.id, correctIndex: qq.correct_index, explanation: qq.explanation, distribution: dist, leaderboard });
        broadcast(showId, { type: 'host', text: await hostLine('reveal', { leader: leaderboard[0]?.display_name }) });
        return { ok: true };
    }
    else if (action === 'end') {
        await q(`UPDATE live_shows SET status='ended' WHERE id=$1`, [showId]);
        const lb = await showLeaderboard(showId, 50);
        const top = [150, 100, 75, 50, 50, 30, 30, 30, 30, 30];
        for (const [i, row] of lb.entries()) {
            const u = await one('SELECT id FROM users WHERE username=lower($1) AND tenant_id=$2', [row.username, s.tenant_id]);
            if (u)
                await awardXp(u.id, (top[i] ?? 10), 'live_show', showId);
        }
        broadcast(showId, { type: 'ended', leaderboard: lb.slice(0, 20) });
        broadcast(showId, { type: 'host', text: await hostLine('ended', { winner: lb[0]?.display_name }) });
        return { ok: true };
    }
    const st = await publicState(showId);
    broadcast(showId, st);
    return { ok: true, state: st };
}
export async function answer(showId, user, choice) {
    const s = await loadShow(showId);
    if (!s || s.status !== 'live')
        throw conflict('Show is not live');
    const qq = await currentQuestion(s);
    if (!qq)
        throw conflict('No open question');
    const elapsed = Date.now() - new Date(s.question_opened_at).getTime();
    if (elapsed > qq.time_limit_s * 1000 + 1500)
        throw conflict('Time is up');
    if (choice < 0 || choice >= qq.choices.length)
        throw badRequest('Invalid choice');
    const correct = qq.correct_index === null ? null : choice === qq.correct_index;
    const points = correct ? 500 + Math.round(500 * Math.max(0, 1 - elapsed / (qq.time_limit_s * 1000))) : 0;
    const r = await q(`INSERT INTO live_show_answers (show_id, question_id, user_id, choice, correct, points, answered_ms) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT DO NOTHING RETURNING points`, [showId, qq.id, user.id, choice, correct, points, elapsed]);
    if (!r.length)
        throw conflict('Already answered');
    if (correct)
        await bumpMissions(user.id, 'quiz_correct');
    const answered = await one('SELECT count(*)::int AS n FROM live_show_answers WHERE show_id=$1 AND question_id=$2', [showId, qq.id]);
    broadcast(showId, { type: 'answers', questionId: qq.id, count: answered?.n ?? 0 });
    return { accepted: true, points };
}
export default async function liveShowRoutes(app) {
    app.get('/shows', async (req) => {
        return q(`SELECT s.id, s.title, s.description, s.scheduled_at, s.status, s.ai_host, u.username AS host, u.display_name AS host_name, qz.title AS quiz_title,
        c.name AS sponsor_name, (SELECT count(*) FROM live_show_registrations r WHERE r.show_id=s.id)::int AS registered,
        EXISTS(SELECT 1 FROM live_show_registrations r WHERE r.show_id=s.id AND r.user_id=$2) AS registered_me
      FROM live_shows s JOIN users u ON u.id=s.host_id JOIN quizzes qz ON qz.id=s.quiz_id LEFT JOIN campaigns c ON c.id=s.sponsor_campaign_id
      WHERE s.tenant_id=$1 AND (s.status IN ('scheduled','live') OR s.scheduled_at > now() - interval '7 days')
      ORDER BY (s.status='live') DESC, s.scheduled_at LIMIT 50`, [req.tenantId, req.user?.id ?? null]);
    });
    app.post('/shows', async (req, reply) => {
        const u = requireUser(req);
        if (!hasRole(u, ['creator', 'business', 'moderator']))
            throw forbidden('Hosting live shows requires a creator or business account');
        const b = parse(z.object({ title: z.string().min(3).max(80), description: z.string().max(1000).default(''), quizId: uuid, scheduledAt: z.coerce.date(), aiHost: z.boolean().default(false), sponsorCampaignId: uuid.optional() }), req.body);
        const qz = await one('SELECT creator_id, status FROM quizzes WHERE id=$1 AND tenant_id=$2', [b.quizId, req.tenantId]);
        if (!qz || (qz.status !== 'approved' && !hasRole(u, ['moderator'])))
            throw badRequest('Live shows must use an approved quiz');
        const s = await one(`INSERT INTO live_shows (tenant_id, title, description, host_id, quiz_id, scheduled_at, ai_host, sponsor_campaign_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [req.tenantId, b.title, b.description, u.id, b.quizId, b.scheduledAt, b.aiHost, b.sponsorCampaignId ?? null]);
        reply.status(201);
        return s;
    });
    app.get('/shows/:id', async (req) => {
        const id = parse(uuid, req.params.id);
        const s = await one(`SELECT s.id, s.title, s.description, s.scheduled_at, s.status, s.ai_host, s.host_id, u.username AS host, u.display_name AS host_name
      FROM live_shows s JOIN users u ON u.id=s.host_id WHERE s.id=$1 AND s.tenant_id=$2`, [id, req.tenantId]);
        if (!s)
            throw notFound('Show');
        const isHost = req.user && (req.user.id === s.host_id || hasRole(req.user, ['moderator']));
        delete s.host_id;
        return { ...s, isHost, state: await publicState(id), leaderboard: await showLeaderboard(id) };
    });
    app.post('/shows/:id/register', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        await q('INSERT INTO live_show_registrations (show_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, u.id]);
        return { registered: true };
    });
    app.post('/shows/:id/control', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const { action } = parse(z.object({ action: z.enum(['start', 'next', 'reveal', 'end']) }), req.body);
        return control(id, u, action);
    });
    app.post('/shows/:id/answer', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const { choice } = parse(z.object({ choice: z.number().int() }), req.body);
        return answer(id, u, choice);
    });
    // Real-time channel. Spectators may connect without a token; answering requires one.
    app.get('/shows/:id/ws', { websocket: true }, async (socket, req) => {
        const id = req.params.id;
        const token = req.query.token;
        let user;
        try {
            if (token)
                user = verifyAccessToken(token);
        }
        catch { /* spectator */ }
        const client = { ws: socket, user };
        if (!rooms.has(id))
            rooms.set(id, new Set());
        rooms.get(id).add(client);
        const st = await publicState(id).catch(() => null);
        if (!st) {
            socket.send(JSON.stringify({ type: 'error', message: 'Show not found' }));
            socket.close();
            return;
        }
        socket.send(JSON.stringify({ ...st, you: user ? { username: user.username, canAnswer: true } : { spectator: true } }));
        broadcast(id, { type: 'audience', count: audience(id) });
        socket.on('message', async (raw) => {
            try {
                const msg = JSON.parse(raw.toString());
                if (msg.type === 'answer') {
                    if (!user)
                        throw forbidden('Sign in to answer');
                    socket.send(JSON.stringify({ type: 'answer_ack', ...(await answer(id, user, Number(msg.choice))) }));
                }
                else if (msg.type === 'control') {
                    if (!user)
                        throw forbidden();
                    await control(id, user, msg.action);
                }
                else if (msg.type === 'react' && typeof msg.emoji === 'string' && ['👏', '🔥', '😮', '😂', '🎉'].includes(msg.emoji)) {
                    broadcast(id, { type: 'react', emoji: msg.emoji });
                }
            }
            catch (e) {
                socket.send(JSON.stringify({ type: 'error', message: e.message ?? 'Error' }));
            }
        });
        socket.on('close', () => {
            rooms.get(id)?.delete(client);
            broadcast(id, { type: 'audience', count: audience(id) });
        });
    });
}
//# sourceMappingURL=liveshows.js.map