import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { notFound, parse, uuid } from '../lib/http.js';
import { friendIds } from '../lib/social.js';

const PERIOD_SQL: Record<string, string> = {
  daily: `s.ended_at >= date_trunc('day', now())`,
  weekly: `s.ended_at >= date_trunc('week', now())`,
  monthly: `s.ended_at >= date_trunc('month', now())`,
  all: 'true',
};

export async function gameLeaderboard(opts: { tenantId: string; gameId: string; period: string; scope: string; country?: string; viewerId?: string; limit: number }) {
  const g = await one<{ score_direction: 'asc' | 'desc' }>('SELECT score_direction FROM games WHERE id=$1', [opts.gameId]);
  if (!g) throw notFound('Game');
  const agg = g.score_direction === 'asc' ? 'min' : 'max';
  const dir = g.score_direction === 'asc' ? 'ASC' : 'DESC';
  const params: unknown[] = [opts.gameId, opts.tenantId];
  const conds = [`s.game_id=$1`, `s.tenant_id=$2`, `s.status='valid'`, `s.user_id IS NOT NULL`, PERIOD_SQL[opts.period] ?? 'true', `u.status='active'`];
  if (opts.scope === 'country' && opts.country) { params.push(opts.country); conds.push(`u.country=$${params.length}`); }
  if (opts.scope === 'friends' && opts.viewerId) {
    const ids = [opts.viewerId, ...(await friendIds(opts.viewerId))];
    params.push(ids); conds.push(`s.user_id = ANY($${params.length}::uuid[])`);
  }
  const base = `SELECT s.user_id, ${agg}(s.score) AS score, min(s.ended_at) AS at FROM play_sessions s JOIN users u ON u.id=s.user_id WHERE ${conds.join(' AND ')} GROUP BY s.user_id`;
  params.push(opts.limit);
  const rows = await q(`SELECT rank() OVER (ORDER BY b.score ${dir}, b.at ASC)::int AS rank, b.score, u.username, u.display_name, u.avatar, u.level,
      CASE WHEN u.is_minor THEN NULL ELSE u.country END AS country
    FROM (${base}) b JOIN users u ON u.id=b.user_id ORDER BY rank LIMIT $${params.length}`, params);
  let me = null;
  if (opts.viewerId) {
    const p2 = params.slice(0, -1);
    p2.push(opts.viewerId);
    me = await one(`SELECT * FROM (SELECT b.user_id, rank() OVER (ORDER BY b.score ${dir}, b.at ASC)::int AS rank, b.score FROM (${base}) b) r WHERE r.user_id=$${p2.length}`, p2);
  }
  return { period: opts.period, scope: opts.scope, entries: rows, me };
}

export default async function leaderboardRoutes(app: FastifyInstance) {
  app.get('/leaderboards/games/:gameId', async (req) => {
    const gameId = parse(uuid, (req.params as any).gameId);
    const f = parse(z.object({
      period: z.enum(['daily', 'weekly', 'monthly', 'all']).default('weekly'),
      scope: z.enum(['global', 'country', 'friends']).default('global'),
      country: z.string().length(2).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }), req.query);
    let country = f.country;
    if (f.scope === 'country' && !country && req.user) country = (await one<any>('SELECT country FROM users WHERE id=$1', [req.user.id]))?.country;
    return gameLeaderboard({ tenantId: req.tenantId, gameId, period: f.period, scope: f.scope, country, viewerId: req.user?.id, limit: f.limit });
  });

  /** Gaming Passport XP ranking */
  app.get('/leaderboards/players', async (req) => {
    const f = parse(z.object({ period: z.enum(['weekly', 'all']).default('all'), limit: z.coerce.number().int().min(1).max(100).default(50) }), req.query);
    if (f.period === 'all') {
      return q(`SELECT rank() OVER (ORDER BY xp DESC)::int AS rank, username, display_name, avatar, level, xp AS score
        FROM users WHERE tenant_id=$1 AND status='active' ORDER BY xp DESC LIMIT $2`, [req.tenantId, f.limit]);
    }
    return q(`SELECT rank() OVER (ORDER BY sum(l.amount) DESC)::int AS rank, u.username, u.display_name, u.avatar, u.level, sum(l.amount)::int AS score
      FROM xp_ledger l JOIN users u ON u.id=l.user_id WHERE u.tenant_id=$1 AND u.status='active' AND l.created_at >= date_trunc('week', now())
      GROUP BY u.id ORDER BY score DESC LIMIT $2`, [req.tenantId, f.limit]);
  });

  /** Global Entertainment Arena: country ranking by XP earned this week (adults' countries only) */
  app.get('/leaderboards/countries', async (req) => {
    return q(`SELECT rank() OVER (ORDER BY sum(l.amount) DESC)::int AS rank, u.country, sum(l.amount)::int AS score, count(DISTINCT u.id)::int AS players
      FROM xp_ledger l JOIN users u ON u.id=l.user_id
      WHERE u.tenant_id=$1 AND u.country IS NOT NULL AND NOT u.is_minor AND l.created_at >= date_trunc('week', now())
      GROUP BY u.country ORDER BY score DESC LIMIT 50`, [req.tenantId]);
  });

  app.get('/leaderboards/teams', async (req) => {
    return q(`SELECT rank() OVER (ORDER BY t.points DESC)::int AS rank, t.id, t.name, t.tag, t.points AS score,
        (SELECT count(*) FROM team_members m WHERE m.team_id=t.id AND m.role <> 'invited')::int AS members
      FROM teams t WHERE t.tenant_id=$1 ORDER BY t.points DESC LIMIT 50`, [req.tenantId]);
  });
}
