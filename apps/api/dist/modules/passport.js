import { one, q, tx } from '../db/pool.js';
import { notFound, parse } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { levelProgress, periodKey, userStats, xpForLevel } from '../lib/progression.js';
import { z } from 'zod';
export default async function passportRoutes(app) {
    app.get('/me/passport', async (req) => {
        const u = requireUser(req);
        const me = await one('SELECT xp, level, username, display_name, avatar, is_premium FROM users WHERE id=$1', [u.id]);
        const [badges, allBadges, missions, items, stats, streak, recentXp] = await Promise.all([
            q(`SELECT b.code, b.name, b.description, b.icon, b.tier, ub.earned_at FROM user_badges ub JOIN badges b ON b.code=ub.badge_code WHERE ub.user_id=$1 ORDER BY ub.earned_at DESC`, [u.id]),
            q(`SELECT code, name, description, icon, tier, criteria, seasonal FROM badges ORDER BY tier, code`),
            q(`SELECT code, title, description, metric, target, xp_reward, period FROM missions WHERE active ORDER BY period, xp_reward`),
            q(`SELECT si.code, si.name, si.kind, si.asset, ui.equipped, ui.source FROM user_items ui JOIN store_items si ON si.code=ui.item_code WHERE ui.user_id=$1 ORDER BY si.kind, si.name`, [u.id]),
            userStats(u.id),
            one('SELECT current, longest FROM streaks WHERE user_id=$1', [u.id]),
            q(`SELECT amount, reason, created_at FROM xp_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 15`, [u.id]),
        ]);
        const progress = await q(`SELECT mission_code, period_key, progress, completed_at FROM user_missions WHERE user_id=$1`, [u.id]);
        const missionView = missions.map((m) => {
            const pk = periodKey(m.period);
            const p = progress.find((x) => x.mission_code === m.code && x.period_key === pk);
            return { ...m, periodKey: pk, progress: p?.progress ?? 0, completed: !!p?.completed_at };
        });
        const nextUnlocks = await q(`SELECT code, name, kind, unlock_level FROM store_items WHERE active AND unlock_level > $1 ORDER BY unlock_level LIMIT 5`, [me.level]);
        return {
            player: { username: me.username, displayName: me.display_name, avatar: me.avatar, isPremium: me.is_premium },
            progress: levelProgress(me.xp),
            levels: Array.from({ length: 10 }, (_, i) => ({ level: me.level + i, xpRequired: xpForLevel(me.level + i) })),
            badges, allBadges, missions: missionView, items, stats, streak: streak ?? { current: 0, longest: 0 }, recentXp, nextUnlocks,
        };
    });
    app.get('/badges', async () => q('SELECT code, name, description, icon, tier, seasonal FROM badges ORDER BY tier, code'));
    app.get('/store', async (req) => {
        const items = await q(`SELECT code, name, kind, asset, price_minor, currency, unlock_level, premium_only, seasonal_event FROM store_items WHERE active ORDER BY kind, coalesce(unlock_level, 0), price_minor NULLS FIRST`);
        if (!req.user)
            return { items };
        const owned = new Set((await q('SELECT item_code FROM user_items WHERE user_id=$1', [req.user.id])).map((r) => r.item_code));
        return { items: items.map((i) => ({ ...i, owned: owned.has(i.code) })) };
    });
    app.post('/me/items/:code/equip', async (req) => {
        const u = requireUser(req);
        const { code } = parse(z.object({ code: z.string().max(60) }), req.params);
        const item = await one(`SELECT si.kind FROM user_items ui JOIN store_items si ON si.code=ui.item_code WHERE ui.user_id=$1 AND ui.item_code=$2`, [u.id, code]);
        if (!item)
            throw notFound('Owned item');
        await tx(async (c) => {
            // One equipped item per kind
            await c.query(`UPDATE user_items ui SET equipped=false FROM store_items si WHERE si.code=ui.item_code AND ui.user_id=$1 AND si.kind=$2`, [u.id, item.kind]);
            await c.query('UPDATE user_items SET equipped=true WHERE user_id=$1 AND item_code=$2', [u.id, code]);
        });
        return { ok: true };
    });
}
//# sourceMappingURL=passport.js.map