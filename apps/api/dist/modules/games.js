import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { notFound, pagination, parse, uuid } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { screenText } from '../lib/social.js';
export const GAME_CARD = `g.id, g.slug, g.title, g.short_description, g.category, g.tags, g.difficulty, g.age_rating, g.devices,
  g.cover_url, g.developer_name, g.play_count, g.rating_avg, g.rating_count, g.featured, g.supports_multiplayer, g.supports_battles, g.published_at`;
/** WHERE fragment restricting games to what this tenant + viewer may see. Appends params. */
export function visibleGames(req, params) {
    params.push(req.tenantId);
    const t = `$${params.length}`;
    const parts = [`g.status='published'`, `EXISTS (SELECT 1 FROM tenants tn WHERE tn.id=${t} AND (tn.game_ids IS NULL OR g.id = ANY(tn.game_ids)))`];
    if (!req.user || req.user.isMinor)
        parts.push(`g.age_rating <> 'M'`);
    return parts.join(' AND ');
}
const listQuery = pagination.extend({
    q: z.string().max(80).optional(),
    category: z.string().max(40).optional(),
    tag: z.string().max(40).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    device: z.enum(['desktop', 'mobile']).optional(),
    multiplayer: z.coerce.boolean().optional(),
    sort: z.enum(['trending', 'popular', 'new', 'rating', 'az']).default('popular'),
});
export async function trendingGames(req, limit = 12) {
    const params = [];
    const where = visibleGames(req, params);
    params.push(limit);
    return q(`SELECT ${GAME_CARD}, coalesce(t.recent,0)::int AS recent_plays FROM games g
    LEFT JOIN (SELECT game_id, count(*) AS recent FROM play_sessions WHERE started_at > now() - interval '7 days' GROUP BY game_id) t ON t.game_id=g.id
    WHERE ${where} ORDER BY coalesce(t.recent,0) DESC, g.play_count DESC LIMIT $${params.length}`, params);
}
export async function recommendFor(req, userId, limit = 12) {
    // Content-based: weight categories & tags the player engages with; exclude heavily-played games; backfill by popularity.
    const params = [userId];
    const where = visibleGames(req, params);
    params.push(limit);
    return q(`
    WITH prefs AS (
      SELECT g.category, unnest(g.tags) AS tag, count(*) AS w
      FROM play_sessions s JOIN games g ON g.id=s.game_id
      WHERE s.user_id=$1 AND s.started_at > now() - interval '60 days'
      GROUP BY g.category, tag
    ), fav AS (SELECT game_id FROM favorites WHERE user_id=$1),
    played AS (SELECT game_id, count(*) AS n FROM play_sessions WHERE user_id=$1 GROUP BY game_id)
    SELECT ${GAME_CARD},
      (coalesce((SELECT sum(w) FROM prefs p WHERE p.category=g.category),0) * 2
       + coalesce((SELECT sum(w) FROM prefs p WHERE p.tag = ANY(g.tags)),0)
       + g.rating_avg * 3 + ln(1 + g.play_count)) AS score
    FROM games g
    WHERE ${where} AND g.id NOT IN (SELECT game_id FROM played WHERE n >= 5) AND g.id NOT IN (SELECT game_id FROM fav)
    ORDER BY score DESC LIMIT $${params.length}`, params);
}
export default async function gameRoutes(app) {
    app.get('/games', async (req) => {
        const f = parse(listQuery, req.query);
        const params = [];
        const conds = [visibleGames(req, params)];
        if (f.q) {
            params.push(f.q);
            conds.push(`(g.search @@ plainto_tsquery('simple', $${params.length}) OR g.title ILIKE '%' || $${params.length} || '%')`);
        }
        if (f.category) {
            params.push(f.category);
            conds.push(`g.category=$${params.length}`);
        }
        if (f.tag) {
            params.push(f.tag);
            conds.push(`$${params.length} = ANY(g.tags)`);
        }
        if (f.difficulty) {
            params.push(f.difficulty);
            conds.push(`g.difficulty=$${params.length}`);
        }
        if (f.device) {
            params.push(f.device);
            conds.push(`$${params.length} = ANY(g.devices)`);
        }
        if (f.multiplayer)
            conds.push('g.supports_multiplayer');
        const order = {
            popular: 'g.play_count DESC, g.rating_avg DESC',
            trending: `(SELECT count(*) FROM play_sessions s WHERE s.game_id=g.id AND s.started_at > now() - interval '3 days') DESC, g.play_count DESC`,
            new: 'g.published_at DESC NULLS LAST',
            rating: 'g.rating_avg DESC, g.rating_count DESC',
            az: 'g.title ASC',
        }[f.sort];
        const where = conds.join(' AND ');
        const total = await one(`SELECT count(*)::int AS n FROM games g WHERE ${where}`, params);
        params.push(f.limit, f.offset);
        const items = await q(`SELECT ${GAME_CARD} FROM games g WHERE ${where} ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
        return { items, total: total?.n ?? 0, limit: f.limit, offset: f.offset };
    });
    app.get('/games/categories', async (req) => {
        const params = [];
        return q(`SELECT g.category, count(*)::int AS games FROM games g WHERE ${visibleGames(req, params)} GROUP BY g.category ORDER BY games DESC`, params);
    });
    app.get('/games/:slug', async (req) => {
        const { slug } = req.params;
        const params = [slug];
        const g = await one(`SELECT g.*, ${'g.search'} IS NOT NULL AS _s FROM games g WHERE g.slug=$1 AND ${visibleGames(req, params)}`, params);
        if (!g)
            throw notFound('Game');
        delete g.search;
        delete g._s;
        const relParams = [g.id, g.category, g.tags];
        const related = await q(`SELECT ${GAME_CARD} FROM games g WHERE g.id <> $1 AND (g.category=$2 OR g.tags && $3) AND ${visibleGames(req, relParams)}
      ORDER BY (g.category=$2)::int DESC, g.play_count DESC LIMIT 8`, relParams);
        let viewer = null;
        if (req.user) {
            viewer = await one(`SELECT
        EXISTS(SELECT 1 FROM favorites WHERE user_id=$1 AND game_id=$2) AS favorite,
        (SELECT stars FROM game_ratings WHERE user_id=$1 AND game_id=$2) AS my_rating,
        (SELECT max(score) FROM play_sessions WHERE user_id=$1 AND game_id=$2 AND status='valid') AS best_score`, [req.user.id, g.id]);
        }
        return { game: g, related, viewer };
    });
    app.post('/games/:id/favorite', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        await q('INSERT INTO favorites (user_id, game_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, id]);
        return { favorite: true };
    });
    app.delete('/games/:id/favorite', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        await q('DELETE FROM favorites WHERE user_id=$1 AND game_id=$2', [u.id, id]);
        return { favorite: false };
    });
    app.post('/games/:id/rate', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ stars: z.number().int().min(1).max(5), review: z.string().max(1000).optional() }), req.body);
        // Only players who actually played may rate
        const played = await one('SELECT 1 FROM play_sessions WHERE user_id=$1 AND game_id=$2 LIMIT 1', [u.id, id]);
        if (!played)
            throw notFound('A play of this game');
        const screened = b.review ? screenText(b.review) : null;
        await q(`INSERT INTO game_ratings (user_id, game_id, stars, review, status) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (user_id, game_id) DO UPDATE SET stars=EXCLUDED.stars, review=EXCLUDED.review, status=EXCLUDED.status, created_at=now()`, [u.id, id, b.stars, screened?.clean ?? null, screened?.flagged ? 'hidden' : 'visible']);
        const agg = await one(`UPDATE games SET
        rating_avg = (SELECT coalesce(avg(stars),0) FROM game_ratings WHERE game_id=$1),
        rating_count = (SELECT count(*) FROM game_ratings WHERE game_id=$1)
      WHERE id=$1 RETURNING rating_avg, rating_count`, [id]);
        return { ...agg, reviewHeldForModeration: !!screened?.flagged };
    });
    app.get('/games/:id/reviews', async (req) => {
        const id = parse(uuid, req.params.id);
        return q(`SELECT r.stars, r.review, r.created_at, u.username, u.display_name, u.avatar FROM game_ratings r JOIN users u ON u.id=r.user_id
      WHERE r.game_id=$1 AND r.status='visible' AND r.review IS NOT NULL ORDER BY r.created_at DESC LIMIT 30`, [id]);
    });
    app.get('/me/favorites', async (req) => {
        const u = requireUser(req);
        const params = [u.id];
        return q(`SELECT ${GAME_CARD} FROM favorites f JOIN games g ON g.id=f.game_id WHERE f.user_id=$1 AND ${visibleGames(req, params)} ORDER BY f.created_at DESC`, params);
    });
    app.get('/me/continue', async (req) => {
        const u = requireUser(req);
        const params = [u.id];
        return q(`SELECT ${GAME_CARD}, x.last_played FROM (SELECT game_id, max(started_at) AS last_played FROM play_sessions WHERE user_id=$1 GROUP BY game_id) x
      JOIN games g ON g.id=x.game_id WHERE ${visibleGames(req, params)} ORDER BY x.last_played DESC LIMIT 12`, params);
    });
    app.get('/me/recommendations', async (req) => {
        const u = requireUser(req);
        return recommendFor(req, u.id, 12);
    });
}
//# sourceMappingURL=games.js.map