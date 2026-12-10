import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { activity, notify } from '../lib/audit.js';
import { areFriends, friendIds, isBlockedEitherWay, screenText } from '../lib/social.js';
import { bumpMissions, checkBadges } from '../lib/progression.js';
async function userByName(tenantId, username) {
    const u = await one(`SELECT id, username, is_minor, privacy FROM users WHERE tenant_id=$1 AND username=lower($2) AND status='active'`, [tenantId, username]);
    if (!u)
        throw notFound('Player');
    return u;
}
export default async function socialRoutes(app) {
    // ── Friends ──
    app.get('/friends', async (req) => {
        const u = requireUser(req);
        const friends = await q(`SELECT u.username, u.display_name, u.avatar, u.level, u.last_seen_at,
        (u.last_seen_at > now() - interval '5 minutes') AS online
      FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id=$1 THEN f.addressee_id ELSE f.requester_id END
      WHERE f.status='accepted' AND (f.requester_id=$1 OR f.addressee_id=$1) AND u.status='active' ORDER BY online DESC, u.username`, [u.id]);
        const incoming = await q(`SELECT u.username, u.display_name, u.avatar, u.level, f.created_at FROM friendships f JOIN users u ON u.id=f.requester_id
      WHERE f.addressee_id=$1 AND f.status='pending'`, [u.id]);
        const outgoing = await q(`SELECT u.username, u.display_name, u.avatar, f.created_at FROM friendships f JOIN users u ON u.id=f.addressee_id
      WHERE f.requester_id=$1 AND f.status='pending'`, [u.id]);
        return { friends, incoming, outgoing };
    });
    app.post('/friends/request', async (req) => {
        const u = requireUser(req);
        const { username } = parse(z.object({ username: z.string() }), req.body);
        const t = await userByName(req.tenantId, username);
        if (t.id === u.id)
            throw badRequest('You cannot add yourself');
        if (await isBlockedEitherWay(u.id, t.id))
            throw notFound('Player');
        // Safeguard: adults cannot send friend requests to minors (minors may still add each other / accept invite links from battles).
        if (!u.isMinor && t.is_minor)
            throw forbidden('This player cannot receive friend requests');
        const reverse = await one('SELECT status FROM friendships WHERE requester_id=$1 AND addressee_id=$2', [t.id, u.id]);
        if (reverse) {
            await q(`UPDATE friendships SET status='accepted' WHERE requester_id=$1 AND addressee_id=$2`, [t.id, u.id]);
            await notify(t.id, 'friend_accepted', { username: u.username });
            await Promise.all([bumpMissions(u.id, 'friends'), bumpMissions(t.id, 'friends')]);
            return { status: 'accepted' };
        }
        await q(`INSERT INTO friendships (requester_id, addressee_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [u.id, t.id]);
        await notify(t.id, 'friend_request', { username: u.username });
        return { status: 'pending' };
    });
    app.post('/friends/accept', async (req) => {
        const u = requireUser(req);
        const { username } = parse(z.object({ username: z.string() }), req.body);
        const t = await userByName(req.tenantId, username);
        const r = await q(`UPDATE friendships SET status='accepted' WHERE requester_id=$1 AND addressee_id=$2 AND status='pending' RETURNING 1`, [t.id, u.id]);
        if (!r.length)
            throw notFound('Friend request');
        await notify(t.id, 'friend_accepted', { username: u.username });
        await Promise.all([bumpMissions(u.id, 'friends'), bumpMissions(t.id, 'friends')]);
        await Promise.all([checkBadges(u.id), checkBadges(t.id)]);
        return { status: 'accepted' };
    });
    app.delete('/friends/:username', async (req) => {
        const u = requireUser(req);
        const t = await userByName(req.tenantId, req.params.username);
        await q(`DELETE FROM friendships WHERE (requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1)`, [u.id, t.id]);
        return { ok: true };
    });
    app.post('/blocks', async (req) => {
        const u = requireUser(req);
        const { username } = parse(z.object({ username: z.string() }), req.body);
        const t = await userByName(req.tenantId, username);
        await q('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, t.id]);
        await q(`DELETE FROM friendships WHERE (requester_id=$1 AND addressee_id=$2) OR (requester_id=$2 AND addressee_id=$1)`, [u.id, t.id]);
        return { ok: true };
    });
    app.delete('/blocks/:username', async (req) => {
        const u = requireUser(req);
        const t = await userByName(req.tenantId, req.params.username);
        await q('DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2', [u.id, t.id]);
        return { ok: true };
    });
    // ── Activity feed ──
    app.get('/feed', async (req) => {
        const u = requireUser(req);
        const ids = await friendIds(u.id);
        return q(`SELECT a.kind, a.payload, a.created_at, u.username, u.display_name, u.avatar FROM activity a JOIN users u ON u.id=a.user_id
      WHERE (a.user_id = ANY($1::uuid[]) AND a.visibility IN ('public','friends')) OR a.user_id=$2
      ORDER BY a.created_at DESC LIMIT 50`, [ids, u.id]);
    });
    app.post('/share', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({ kind: z.enum(['score', 'badge', 'level', 'challenge']), payload: z.record(z.string(), z.union([z.string(), z.number()])) }), req.body);
        await activity(u.id, `shared_${b.kind}`, b.payload, u.isMinor ? 'friends' : 'public');
        return { ok: true, shareUrl: `/u/${u.username}` };
    });
    // ── Messaging (friends only; disabled for minors) ──
    app.get('/messages/:username', async (req) => {
        const u = requireUser(req);
        const t = await userByName(req.tenantId, req.params.username);
        await q('UPDATE messages SET read_at=now() WHERE recipient_id=$1 AND sender_id=$2 AND read_at IS NULL', [u.id, t.id]);
        return q(`SELECT m.id, m.body, m.created_at, (m.sender_id=$1) AS mine FROM messages m
      WHERE (m.sender_id=$1 AND m.recipient_id=$2) OR (m.sender_id=$2 AND m.recipient_id=$1) ORDER BY m.created_at DESC LIMIT 100`, [u.id, t.id]);
    });
    app.post('/messages/:username', async (req) => {
        const u = requireUser(req);
        const t = await userByName(req.tenantId, req.params.username);
        const { body } = parse(z.object({ body: z.string().min(1).max(1000) }), req.body);
        if (u.isMinor || t.is_minor)
            throw forbidden('Direct messages are not available for players under 18');
        if (t.privacy?.messages === 'none')
            throw forbidden('This player does not accept messages');
        if (!(await areFriends(u.id, t.id)))
            throw forbidden('You can only message friends');
        if (await isBlockedEitherWay(u.id, t.id))
            throw forbidden('Unable to message this player');
        const s = screenText(body);
        const rate = await one(`SELECT count(*)::int AS n FROM messages WHERE sender_id=$1 AND created_at > now() - interval '1 minute'`, [u.id]);
        if ((rate?.n ?? 0) > 20)
            throw conflict('Slow down a little');
        const m = await one(`INSERT INTO messages (sender_id, recipient_id, body, flagged) VALUES ($1,$2,$3,$4) RETURNING id, body, created_at`, [u.id, t.id, s.clean, s.flagged]);
        await notify(t.id, 'message', { from: u.username });
        return m;
    });
    // ── Reports ──
    app.post('/reports', async (req, reply) => {
        const u = requireUser(req);
        const b = parse(z.object({
            targetType: z.enum(['user', 'game', 'review', 'quiz', 'message', 'team']),
            targetId: z.string().min(1).max(100),
            reason: z.enum(['harassment', 'inappropriate', 'cheating', 'spam', 'child_safety', 'copyright', 'other']),
            details: z.string().max(2000).optional(),
        }), req.body);
        let targetId = b.targetId;
        if (b.targetType === 'user' && !/^[0-9a-f-]{36}$/i.test(targetId))
            targetId = (await userByName(req.tenantId, targetId)).id; // accept usernames
        const r = await one(`INSERT INTO reports (reporter_id, target_type, target_id, reason, details) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [u.id, b.targetType, targetId, b.reason, b.details ?? null]);
        reply.status(201);
        return { id: r.id, message: 'Thanks. Our moderators will review this report.' };
    });
}
//# sourceMappingURL=social.js.map