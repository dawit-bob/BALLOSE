import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { notFound, parse } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { awardXp } from '../lib/progression.js';
import { track } from '../lib/audit.js';
import { GAME_CARD, recommendFor, trendingGames, visibleGames } from './games.js';
import { ensureDaily } from './daily.js';
export default async function platformRoutes(app) {
    app.get('/tenant', async (req) => {
        const t = await one('SELECT slug, name, branding, features FROM tenants WHERE id=$1', [req.tenantId]);
        if (!t)
            throw notFound('Tenant');
        const defaults = { battles: true, tournaments: true, liveShows: true, creatorArena: true, ads: true, store: true };
        return { ...t, features: { ...defaults, ...t.features } };
    });
    /** Home page: everything the landing screen needs in one round trip. */
    app.get('/home', async (req) => {
        await ensureDaily(req.tenantId);
        const p1 = [];
        const featuredWhere = visibleGames(req, p1);
        const p2 = [];
        const newWhere = visibleGames(req, p2);
        const p3 = [];
        const mpWhere = visibleGames(req, p3);
        const p4 = [];
        const catWhere = visibleGames(req, p4);
        const [featured, trending, fresh, multiplayer, categories, daily, shows, tournaments, events] = await Promise.all([
            q(`SELECT ${GAME_CARD}, g.description FROM games g WHERE ${featuredWhere} AND g.featured ORDER BY g.play_count DESC LIMIT 6`, p1),
            trendingGames(req, 12),
            q(`SELECT ${GAME_CARD} FROM games g WHERE ${newWhere} ORDER BY g.published_at DESC NULLS LAST LIMIT 12`, p2),
            q(`SELECT ${GAME_CARD} FROM games g WHERE ${mpWhere} AND (g.supports_multiplayer OR g.supports_battles) ORDER BY g.play_count DESC LIMIT 12`, p3),
            q(`SELECT g.category, count(*)::int AS games FROM games g WHERE ${catWhere} GROUP BY g.category ORDER BY games DESC`, p4),
            q(`SELECT c.id, c.kind, c.title, c.xp_reward, c.opens_at, g.slug AS game_slug, g.cover_url FROM daily_challenges c LEFT JOIN games g ON g.id=c.game_id
        WHERE c.tenant_id=$1 AND c.day=current_date AND (c.opens_at IS NULL OR c.opens_at <= now()) ORDER BY c.slot`, [req.tenantId]),
            q(`SELECT s.id, s.title, s.scheduled_at, s.status, u.display_name AS host FROM live_shows s JOIN users u ON u.id=s.host_id
        WHERE s.tenant_id=$1 AND s.status IN ('scheduled','live') ORDER BY (s.status='live') DESC, s.scheduled_at LIMIT 4`, [req.tenantId]),
            q(`SELECT t.id, t.title, t.status, t.ends_at, t.starts_at, t.prize_type, g.title AS game_title, g.cover_url,
          (SELECT count(*) FROM tournament_entries e WHERE e.tournament_id=t.id)::int AS participants
        FROM tournaments t JOIN games g ON g.id=t.game_id WHERE t.tenant_id=$1 AND t.visibility='public' AND t.status IN ('live','scheduled') ORDER BY (t.status='live') DESC, participants DESC LIMIT 4`, [req.tenantId]),
            q(`SELECT slug, title, description, theme, starts_at, ends_at FROM seasonal_events WHERE tenant_id=$1 AND now() BETWEEN starts_at AND ends_at ORDER BY starts_at LIMIT 3`, [req.tenantId]),
        ]);
        let personal = null;
        if (req.user) {
            const pc = [req.user.id];
            personal = {
                continuePlaying: await q(`SELECT ${GAME_CARD} FROM (SELECT game_id, max(started_at) AS last FROM play_sessions WHERE user_id=$1 GROUP BY game_id) x JOIN games g ON g.id=x.game_id
          WHERE ${visibleGames(req, pc)} ORDER BY x.last DESC LIMIT 8`, pc),
                recommended: await recommendFor(req, req.user.id, 12),
                pendingBattles: (await one(`SELECT count(*)::int AS n FROM battles WHERE status IN ('pending','active') AND
          ((challenger_id=$1 AND challenger_score IS NULL) OR (opponent_id=$1 AND opponent_score IS NULL))`, [req.user.id]))?.n ?? 0,
            };
        }
        return { featured, trending, newReleases: fresh, multiplayer, categories, daily, liveShows: shows, tournaments, seasonalEvents: events, personal };
    });
    app.get('/events/seasonal', async (req) => {
        return q(`SELECT e.slug, e.title, e.description, e.theme, e.starts_at, e.ends_at, e.badge_code,
        (SELECT json_agg(json_build_object('slug', g.slug, 'title', g.title, 'cover_url', g.cover_url)) FROM games g WHERE g.id = ANY(e.game_ids) AND g.status='published') AS games
      FROM seasonal_events e WHERE e.tenant_id=$1 AND e.ends_at > now() ORDER BY e.starts_at`, [req.tenantId]);
    });
    /**
     * Ad decisioning. Premium members see no ads. Minors only get contextual (non-personalised) house/sponsor ads,
     * and never rewarded-video or third-party network ads.
     */
    app.get('/ads/:slot', async (req) => {
        const slot = req.params.slot;
        const t = await one('SELECT features FROM tenants WHERE id=$1', [req.tenantId]);
        if (t?.features?.ads === false)
            return { ad: null };
        if (req.user?.isPremium)
            return { ad: null, reason: 'premium' };
        const p = await one(`SELECT a.slot, a.kind, a.provider, a.config, a.frequency_cap_per_hour, c.id AS campaign_id, c.branding, c.landing_url, c.name AS campaign_name
      FROM ad_placements a LEFT JOIN campaigns c ON c.id=a.campaign_id AND c.status='active' WHERE a.tenant_id=$1 AND a.slot=$2 AND a.enabled`, [req.tenantId, slot]);
        if (!p)
            return { ad: null };
        if (req.user?.isMinor && (p.kind === 'rewarded' || p.provider !== 'house'))
            return { ad: null, reason: 'minor_protection' };
        if (req.user && p.frequency_cap_per_hour) {
            const seen = await one(`SELECT count(*)::int AS n FROM analytics_events WHERE user_id=$1 AND name='ad_impression' AND props->>'slot'=$2 AND ts > now() - interval '1 hour'`, [req.user.id, slot]);
            if ((seen?.n ?? 0) >= p.frequency_cap_per_hour)
                return { ad: null, reason: 'frequency_cap' };
        }
        return { ad: { slot: p.slot, kind: p.kind, provider: p.provider, config: p.config, campaign: p.campaign_id ? { id: p.campaign_id, name: p.campaign_name, branding: p.branding, landingUrl: p.landing_url } : null, personalised: !req.user?.isMinor } };
    });
    /** Optional rewarded ad: small cosmetic-progression bonus, capped per day. Never affects competitive scores. */
    app.post('/ads/rewarded/complete', async (req) => {
        const u = requireUser(req);
        if (u.isMinor)
            return { xpGained: 0 };
        const today = new Date().toISOString().slice(0, 10);
        const n = await one(`SELECT count(*)::int AS n FROM xp_ledger WHERE user_id=$1 AND reason='rewarded_ad' AND created_at::date = current_date`, [u.id]);
        if ((n?.n ?? 0) >= 3)
            return { xpGained: 0, reason: 'daily_cap' };
        const xp = await awardXp(u.id, 15, 'rewarded_ad', `${today}:${(n?.n ?? 0) + 1}`);
        await track('ad_rewarded_complete', { tenantId: req.tenantId, userId: u.id });
        return { xpGained: xp };
    });
    app.post('/support', async (req, reply) => {
        const b = parse(z.object({ email: z.string().email().optional(), subject: z.string().min(3).max(120), body: z.string().min(10).max(5000) }), req.body);
        const t = await one(`INSERT INTO support_tickets (user_id, email, subject, body) VALUES ($1,$2,$3,$4) RETURNING id`, [req.user?.id ?? null, b.email ?? null, b.subject, b.body]);
        reply.status(201);
        return { id: t.id, message: 'Thanks — our support team will get back to you.' };
    });
}
//# sourceMappingURL=platform.js.map