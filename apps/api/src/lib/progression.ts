import { one, q, type Queryable, pool } from '../db/pool.js';
import { activity, notify } from './audit.js';

/** Cumulative XP required to reach a level. Gentle curve: L2=100, L5=800, L10=2700, L25=12000, L50=34300. */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round(100 * Math.pow(level - 1, 1.5));
}
export function levelForXp(xp: number): number {
  let l = 1;
  while (xpForLevel(l + 1) <= xp && l < 500) l++;
  return l;
}
export function levelProgress(xp: number) {
  const level = levelForXp(xp);
  const cur = xpForLevel(level), next = xpForLevel(level + 1);
  return { level, xp, levelFloor: cur, nextLevelAt: next, pct: Math.min(1, (xp - cur) / (next - cur)) };
}

/**
 * Awards XP exactly once per (user, reason, ref). XP is a non-cash, non-transferable progression currency.
 * Returns the amount actually granted (0 if this award was already given).
 */
export async function awardXp(userId: string, amount: number, reason: string, refId: string, db: Queryable = pool): Promise<number> {
  if (amount <= 0) return 0;
  const ins = await q('INSERT INTO xp_ledger (user_id, amount, reason, ref_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [userId, amount, reason, refId], db);
  if (!ins.length) return 0;
  const u = await one<{ xp: number; level: number }>('UPDATE users SET xp = xp + $2 WHERE id=$1 RETURNING xp, level', [userId, amount], db);
  if (!u) return 0;
  const newLevel = levelForXp(u.xp);
  if (newLevel > u.level) {
    await q('UPDATE users SET level=$2 WHERE id=$1', [userId, newLevel], db);
    // Unlock cosmetic items tied to levels
    await q(`INSERT INTO user_items (user_id, item_code, source)
             SELECT $1, code, 'level' FROM store_items WHERE active AND unlock_level IS NOT NULL AND unlock_level <= $2
             ON CONFLICT DO NOTHING`, [userId, newLevel], db);
    await notify(userId, 'level_up', { level: newLevel }, db);
    await activity(userId, 'level_up', { level: newLevel }, 'friends', db);
  }
  return amount;
}

export function periodKey(period: 'daily' | 'weekly' | 'once', d = new Date()): string {
  if (period === 'once') return 'once';
  const iso = d.toISOString().slice(0, 10);
  if (period === 'daily') return iso;
  // ISO week key
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Advances every active mission that tracks `metric`; completes and rewards those that reach their target. */
export async function bumpMissions(userId: string, metric: string, by = 1, db: Queryable = pool) {
  const missions = await q<{ code: string; target: number; xp_reward: number; period: 'daily' | 'weekly' | 'once'; title: string }>(
    'SELECT code, target, xp_reward, period, title FROM missions WHERE active AND metric=$1', [metric], db);
  for (const m of missions) {
    const pk = periodKey(m.period);
    const row = await one<{ progress: number; completed_at: Date | null }>(
      `INSERT INTO user_missions (user_id, mission_code, period_key, progress) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, mission_code, period_key) DO UPDATE SET progress = LEAST(user_missions.progress + $4, $5)
       WHERE user_missions.completed_at IS NULL
       RETURNING progress, completed_at`, [userId, m.code, pk, by, m.target], db);
    if (row && !row.completed_at && row.progress >= m.target) {
      await q('UPDATE user_missions SET completed_at=now() WHERE user_id=$1 AND mission_code=$2 AND period_key=$3', [userId, m.code, pk], db);
      await awardXp(userId, m.xp_reward, 'mission', `${m.code}:${pk}`, db);
      await notify(userId, 'mission_complete', { code: m.code, title: m.title, xp: m.xp_reward }, db);
    }
  }
}

export async function userStats(userId: string, db: Queryable = pool) {
  const s = await one<any>(`
    SELECT
      (SELECT count(*) FROM play_sessions WHERE user_id=$1 AND status='valid')::int AS plays,
      (SELECT count(DISTINCT game_id) FROM play_sessions WHERE user_id=$1 AND status='valid')::int AS distinct_games,
      (SELECT count(*) FROM battles WHERE winner_id=$1)::int AS battles_won,
      (SELECT count(*) FROM daily_results WHERE user_id=$1 AND completed)::int AS daily_completed,
      (SELECT coalesce(longest,0) FROM streaks WHERE user_id=$1) AS longest_streak,
      (SELECT level FROM users WHERE id=$1) AS level,
      (SELECT count(*) FROM friendships WHERE status='accepted' AND (requester_id=$1 OR addressee_id=$1))::int AS friends,
      (SELECT count(*) FROM quizzes WHERE creator_id=$1 AND status='approved')::int AS quizzes_published,
      (SELECT count(*) FROM tournament_entries WHERE user_id=$1)::int AS tournaments_joined,
      (SELECT count(*) FROM team_members WHERE user_id=$1 AND role <> 'invited')::int AS teams
  `, [userId], db);
  return { ...s, longest_streak: s?.longest_streak ?? 0 };
}

/** Badge criteria format: {"metric":"plays","gte":10} */
export async function checkBadges(userId: string, db: Queryable = pool): Promise<string[]> {
  const stats = await userStats(userId, db);
  const badges = await q<{ code: string; name: string; criteria: any }>(
    `SELECT b.code, b.name, b.criteria FROM badges b
     WHERE NOT b.seasonal AND NOT EXISTS (SELECT 1 FROM user_badges ub WHERE ub.user_id=$1 AND ub.badge_code=b.code)`, [userId], db);
  const earned: string[] = [];
  for (const b of badges) {
    const { metric, gte } = b.criteria ?? {};
    if (metric && typeof gte === 'number' && (stats as any)[metric] >= gte) {
      const r = await q('INSERT INTO user_badges (user_id, badge_code) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING badge_code', [userId, b.code], db);
      if (r.length) {
        earned.push(b.code);
        await notify(userId, 'badge', { code: b.code, name: b.name }, db);
        await activity(userId, 'badge', { code: b.code, name: b.name }, 'friends', db);
      }
    }
  }
  return earned;
}

export async function grantBadge(userId: string, code: string, db: Queryable = pool) {
  const r = await q('INSERT INTO user_badges (user_id, badge_code) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING badge_code', [userId, code], db);
  if (r.length) await notify(userId, 'badge', { code }, db);
}

/** Updates the daily play streak (UTC days). */
export async function touchStreak(userId: string, db: Queryable = pool) {
  const today = new Date().toISOString().slice(0, 10);
  const s = await one<{ current: number; longest: number; last_date: string | null }>(
    `SELECT current, longest, to_char(last_date,'YYYY-MM-DD') AS last_date FROM streaks WHERE user_id=$1`, [userId], db);
  if (!s) {
    await q('INSERT INTO streaks (user_id, current, longest, last_date) VALUES ($1,1,1,$2) ON CONFLICT DO NOTHING', [userId, today], db);
    return 1;
  }
  if (s.last_date === today) return s.current;
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const current = s.last_date === yesterday ? s.current + 1 : 1;
  await q('UPDATE streaks SET current=$2, longest=GREATEST(longest,$2), last_date=$3 WHERE user_id=$1', [userId, current, today], db);
  if ([3, 7, 30, 100].includes(current)) await awardXp(userId, current * 10, 'streak', `${current}:${today}`, db);
  return current;
}
