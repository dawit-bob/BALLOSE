import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { parse } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
// Client events we accept. Everything else is dropped so the endpoint can't be used to store arbitrary data.
const CLIENT_EVENTS = ['page_view', 'game_view', 'share_click', 'ad_impression', 'ad_click', 'ad_rewarded_complete', 'search', 'pwa_install', 'signup_start', 'paywall_view'];
export default async function analyticsRoutes(app) {
    app.post('/events', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req) => {
        const b = parse(z.object({
            anonId: z.string().max(64).optional(),
            events: z.array(z.object({ name: z.enum(CLIENT_EVENTS), gameId: z.string().uuid().optional(), campaignId: z.string().uuid().optional(), props: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean()])).optional() })).max(50),
            device: z.enum(['desktop', 'mobile', 'tablet']).optional(),
        }), req.body);
        const country = req.headers['cf-ipcountry']?.slice(0, 2) ?? null;
        for (const e of b.events) {
            await q(`INSERT INTO analytics_events (tenant_id, user_id, anon_id, name, game_id, campaign_id, props, country, device) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [req.tenantId, req.user?.id ?? null, b.anonId ?? null, e.name, e.gameId ?? null, e.campaignId ?? null, JSON.stringify(e.props ?? {}), country, b.device ?? null]);
        }
        return { accepted: b.events.length };
    });
    app.get('/admin/analytics', async (req) => {
        requireRole(req, 'admin');
        const { days } = parse(z.object({ days: z.coerce.number().int().min(7).max(365).default(30) }), req.query);
        const t = req.tenantId;
        const [activity, retention, revenue, topGames, geo, engagement, ads, funnel] = await Promise.all([
            q(`SELECT d::date AS day,
          (SELECT count(DISTINCT user_id) FROM play_sessions s WHERE s.tenant_id=$1 AND s.started_at >= d AND s.started_at < d + interval '1 day')::int AS dau,
          (SELECT count(*) FROM play_sessions s WHERE s.tenant_id=$1 AND s.started_at >= d AND s.started_at < d + interval '1 day')::int AS sessions,
          (SELECT count(*) FROM users u WHERE u.tenant_id=$1 AND u.created_at >= d AND u.created_at < d + interval '1 day')::int AS signups,
          (SELECT round(avg(extract(epoch FROM ended_at - started_at))) FROM play_sessions s WHERE s.tenant_id=$1 AND s.ended_at IS NOT NULL AND s.started_at >= d AND s.started_at < d + interval '1 day')::int AS avg_session_s
        FROM generate_series(date_trunc('day', now()) - make_interval(days => $2 - 1), date_trunc('day', now()), interval '1 day') d ORDER BY d`, [t, days]),
            // D1 / D7 / D30 retention for signup cohorts in the window
            one(`WITH cohort AS (SELECT id, created_at::date AS d0 FROM users WHERE tenant_id=$1 AND created_at > now() - make_interval(days => $2))
        SELECT count(*)::int AS cohort_size,
          round(100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM play_sessions s WHERE s.user_id=c.id AND s.started_at::date = c.d0 + 1)) / greatest(count(*) FILTER (WHERE c.d0 + 1 <= current_date),1), 1) AS d1,
          round(100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM play_sessions s WHERE s.user_id=c.id AND s.started_at::date BETWEEN c.d0 + 7 AND c.d0 + 13)) / greatest(count(*) FILTER (WHERE c.d0 + 7 <= current_date),1), 1) AS d7,
          round(100.0 * count(*) FILTER (WHERE EXISTS (SELECT 1 FROM play_sessions s WHERE s.user_id=c.id AND s.started_at::date BETWEEN c.d0 + 30 AND c.d0 + 36)) / greatest(count(*) FILTER (WHERE c.d0 + 30 <= current_date),1), 1) AS d30
        FROM cohort c`, [t, days]),
            q(`SELECT purpose AS source, currency, sum(amount_minor - refunded_minor)::bigint AS net_minor, count(*)::int AS payments
        FROM payments WHERE status IN ('succeeded','partially_refunded') AND created_at > now() - make_interval(days => $1) GROUP BY purpose, currency ORDER BY net_minor DESC`, [days]),
            q(`SELECT g.title, g.slug, count(*)::int AS sessions, count(DISTINCT s.user_id)::int AS players, round(avg(extract(epoch FROM s.ended_at - s.started_at)))::int AS avg_s,
          (count(*) FILTER (WHERE s.ended_at IS NOT NULL)::float / count(*))::numeric(4,3) AS completion
        FROM play_sessions s JOIN games g ON g.id=s.game_id WHERE s.tenant_id=$1 AND s.started_at > now() - make_interval(days => $2) GROUP BY g.id ORDER BY sessions DESC LIMIT 15`, [t, days]),
            q(`SELECT coalesce(u.country,'??') AS country, count(DISTINCT u.id)::int AS players FROM play_sessions s JOIN users u ON u.id=s.user_id
        WHERE s.tenant_id=$1 AND s.started_at > now() - make_interval(days => $2) GROUP BY 1 ORDER BY players DESC LIMIT 20`, [t, days]),
            one(`SELECT
          (SELECT count(*) FROM battles WHERE tenant_id=$1 AND created_at > now() - make_interval(days => $2))::int AS battles,
          (SELECT count(*) FROM tournament_entries e JOIN tournaments x ON x.id=e.tournament_id WHERE x.tenant_id=$1 AND e.joined_at > now() - make_interval(days => $2))::int AS tournament_entries,
          (SELECT count(*) FROM friendships WHERE status='accepted' AND created_at > now() - make_interval(days => $2))::int AS new_friendships,
          (SELECT count(*) FROM live_show_answers a JOIN live_shows s ON s.id=a.show_id WHERE s.tenant_id=$1 AND s.scheduled_at > now() - make_interval(days => $2))::int AS live_show_answers,
          (SELECT count(*) FROM quiz_attempts a JOIN quizzes z ON z.id=a.quiz_id WHERE z.tenant_id=$1 AND a.created_at > now() - make_interval(days => $2))::int AS quiz_attempts,
          (SELECT count(*) FROM daily_results r JOIN daily_challenges c ON c.id=r.challenge_id WHERE c.tenant_id=$1 AND c.day > current_date - $2)::int AS daily_participations`, [t, days]),
            one(`SELECT count(*) FILTER (WHERE name='ad_impression')::int AS impressions, count(*) FILTER (WHERE name='ad_click')::int AS clicks,
          count(*) FILTER (WHERE name='ad_rewarded_complete')::int AS rewarded_completions FROM analytics_events WHERE tenant_id=$1 AND ts > now() - make_interval(days => $2)`, [t, days]),
            one(`SELECT (SELECT count(*) FROM users WHERE tenant_id=$1 AND created_at > now() - make_interval(days => $2))::int AS signups,
          (SELECT count(DISTINCT user_id) FROM analytics_events WHERE tenant_id=$1 AND name='paywall_view' AND ts > now() - make_interval(days => $2))::int AS paywall_viewers,
          (SELECT count(DISTINCT user_id) FROM subscriptions s JOIN users u ON u.id=s.user_id WHERE u.tenant_id=$1 AND s.status='active' AND s.created_at > now() - make_interval(days => $2))::int AS new_subscribers`, [t, days]),
        ]);
        const mau = await one(`SELECT count(DISTINCT user_id)::int AS n FROM play_sessions WHERE tenant_id=$1 AND started_at > now() - interval '30 days'`, [t]);
        return { days, mau: mau?.n ?? 0, activity, retention, revenue, topGames, geo, engagement, ads, funnel };
    });
}
//# sourceMappingURL=analytics.js.map