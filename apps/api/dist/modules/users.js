import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { notFound, parse } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { areFriends, isBlockedEitherWay, screenText } from '../lib/social.js';
import { levelProgress } from '../lib/progression.js';
import { meView } from './auth.js';
export default async function userRoutes(app) {
    app.get('/users/:username', async (req) => {
        const { username } = req.params;
        const u = await one(`SELECT id, username, display_name, bio, avatar, xp, level, country, is_premium, is_minor, privacy, created_at
       FROM users WHERE tenant_id=$1 AND username=lower($2) AND status='active'`, [req.tenantId, username]);
        if (!u)
            throw notFound('Player');
        const viewer = req.user?.id;
        const self = viewer === u.id;
        const friend = viewer && !self ? await areFriends(viewer, u.id) : false;
        if (viewer && !self && (await isBlockedEitherWay(viewer, u.id)))
            throw notFound('Player');
        const visible = self || u.privacy?.profile === 'public' || (u.privacy?.profile === 'friends' && friend);
        const base = { username: u.username, displayName: u.display_name, avatar: u.avatar, level: u.level, isFriend: friend, isSelf: self };
        if (!visible)
            return { ...base, private: true };
        const [badges, recent, equipped, streak] = await Promise.all([
            q(`SELECT b.code, b.name, b.icon, b.tier, ub.earned_at FROM user_badges ub JOIN badges b ON b.code=ub.badge_code WHERE ub.user_id=$1 ORDER BY ub.earned_at DESC LIMIT 24`, [u.id]),
            q(`SELECT g.slug, g.title, g.cover_url, max(s.score) AS best, max(s.ended_at) AS last_played
         FROM play_sessions s JOIN games g ON g.id=s.game_id WHERE s.user_id=$1 AND s.status='valid'
         GROUP BY g.slug, g.title, g.cover_url ORDER BY last_played DESC LIMIT 8`, [u.id]),
            q(`SELECT si.code, si.name, si.kind, si.asset FROM user_items ui JOIN store_items si ON si.code=ui.item_code WHERE ui.user_id=$1 AND ui.equipped`, [u.id]),
            one(`SELECT current, longest FROM streaks WHERE user_id=$1`, [u.id]),
        ]);
        return {
            ...base, bio: u.bio, country: u.is_minor ? null : u.country, isPremium: u.is_premium, memberSince: u.created_at,
            progress: levelProgress(u.xp), badges, recentGames: recent, equipped, streak: streak ?? { current: 0, longest: 0 },
        };
    });
    app.patch('/me', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({
            displayName: z.string().min(1).max(40).optional(),
            bio: z.string().max(280).optional(),
            locale: z.string().max(10).optional(),
            country: z.string().length(2).optional(),
            avatar: z.object({ seed: z.string().max(40).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), emoji: z.string().max(8).optional() }).optional(),
            privacy: z.object({
                profile: z.enum(['public', 'friends', 'private']),
                activity: z.enum(['public', 'friends', 'private']),
                messages: z.enum(['friends', 'none']),
            }).optional(),
            marketingConsent: z.boolean().optional(),
        }), req.body);
        const sets = [];
        const vals = [u.id];
        const add = (col, v) => { vals.push(v); sets.push(`${col}=$${vals.length}`); };
        if (b.displayName !== undefined)
            add('display_name', screenText(b.displayName).clean);
        if (b.bio !== undefined)
            add('bio', screenText(b.bio).clean);
        if (b.locale)
            add('locale', b.locale);
        if (b.country)
            add('country', b.country.toUpperCase());
        if (b.avatar)
            add('avatar', JSON.stringify(b.avatar));
        if (b.privacy) {
            // Minors cannot open their profile to the public or enable DMs.
            const p = u.isMinor ? { ...b.privacy, profile: b.privacy.profile === 'public' ? 'friends' : b.privacy.profile, messages: 'none' } : b.privacy;
            add('privacy', JSON.stringify(p));
        }
        if (b.marketingConsent !== undefined)
            add('marketing_consent', u.isMinor ? false : b.marketingConsent);
        if (sets.length)
            await q(`UPDATE users SET ${sets.join(', ')} WHERE id=$1`, vals);
        return meView(u.id);
    });
    app.get('/me/notifications', async (req) => {
        const u = requireUser(req);
        const items = await q('SELECT id, kind, payload, read_at, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [u.id]);
        const unread = await one('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL', [u.id]);
        return { items, unread: unread?.n ?? 0 };
    });
    app.post('/me/notifications/read', async (req) => {
        const u = requireUser(req);
        await q('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [u.id]);
        return { ok: true };
    });
    app.get('/users', async (req) => {
        const { q: term } = parse(z.object({ q: z.string().min(2).max(24) }), req.query);
        // Minors are not discoverable by search.
        return q(`SELECT username, display_name, avatar, level FROM users
              WHERE tenant_id=$1 AND status='active' AND NOT is_minor AND username ILIKE $2 ORDER BY level DESC LIMIT 10`, [req.tenantId, `${term.replace(/[%_]/g, '')}%`]);
    });
}
//# sourceMappingURL=users.js.map