import { one, q } from '../db/pool.js';
import { notFound, parse, uuid } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { awardXp, bumpMissions } from '../lib/progression.js';
import { activity } from '../lib/audit.js';
function seeded(seed) {
    let h = 2166136261;
    for (const c of seed) {
        h ^= c.charCodeAt(0);
        h = Math.imul(h, 16777619);
    }
    return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1_000_000) / 1_000_000; };
}
const SLOTS = [
    { slot: 1, kind: 'skill', categories: ['arcade', 'action', 'sports', 'racing'], title: 'Skill Sprint', xp: 60 },
    { slot: 2, kind: 'puzzle', categories: ['puzzle', 'brain', 'word', 'memory', 'board'], title: 'Brain Bender', xp: 60 },
    { slot: 3, kind: 'trivia', categories: [], title: 'Trivia Battle', xp: 50 },
    { slot: 4, kind: 'timed', categories: [], title: 'Beat the Clock', xp: 80 },
    { slot: 5, kind: 'surprise', categories: [], title: 'Surprise Challenge', xp: 100 },
];
/** Creates today's challenges for the tenant if they do not exist yet. Deterministic per (tenant, day). */
export async function ensureDaily(tenantId, dayArg) {
    const day = dayArg ?? (await one('SELECT current_date::text AS d')).d;
    const existing = await q('SELECT id FROM daily_challenges WHERE tenant_id=$1 AND day=$2', [tenantId, day]);
    if (existing.length)
        return;
    const rnd = seeded(`${tenantId}:${day}`);
    const games = await q(`SELECT g.id, g.title, g.category, g.score_direction FROM games g
    WHERE g.status='published' AND g.age_rating IN ('E','E10') AND g.supports_battles
    AND EXISTS (SELECT 1 FROM tenants tn WHERE tn.id=$1 AND (tn.game_ids IS NULL OR g.id = ANY(tn.game_ids))) ORDER BY g.slug`, [tenantId]);
    if (!games.length)
        return;
    const used = new Set();
    const pick = (cats) => {
        const pool = games.filter((g) => !used.has(g.id) && (!cats.length || cats.includes(g.category)));
        const list = pool.length ? pool : games.filter((g) => !used.has(g.id));
        const g = (list.length ? list : games)[Math.floor(rnd() * (list.length || games.length))];
        used.add(g.id);
        return g;
    };
    for (const s of SLOTS) {
        let gameId = null, quizId = null, title = s.title, description = '', target = null;
        let opensAt = null, closesAt = null;
        if (s.kind === 'trivia') {
            const quizzes = await q(`SELECT id, title FROM quizzes WHERE tenant_id=$1 AND status='approved' AND kind='quiz' AND age_rating IN ('E','E10') ORDER BY id`, [tenantId]);
            if (!quizzes.length)
                continue;
            const qz = quizzes[Math.floor(rnd() * quizzes.length)];
            quizId = qz.id;
            description = `Answer today's quiz: ${qz.title}. Get 70% or better to complete it.`;
            target = 70;
        }
        else {
            const g = pick(s.categories);
            gameId = g.id;
            const stat = await one(`SELECT percentile_cont($2) WITHIN GROUP (ORDER BY score) AS p, count(*)::int AS n FROM
        (SELECT score FROM play_sessions WHERE game_id=$1 AND status='valid' ORDER BY ended_at DESC LIMIT 500) x`, [g.id, g.score_direction === 'asc' ? 0.4 : 0.6]);
            target = stat && stat.n >= 20 && stat.p ? Math.round(stat.p) : null;
            description = target ? `Play ${g.title} and ${g.score_direction === 'asc' ? 'finish in' : 'score'} ${g.score_direction === 'asc' ? 'under' : 'at least'} ${target}.` : `Play ${g.title} and set a score on today's board.`;
            if (s.kind === 'surprise') {
                const hour = 10 + Math.floor(rnd() * 10); // appears between 10:00 and 19:59 UTC, open for 3 hours
                opensAt = `${day}T${String(hour).padStart(2, '0')}:00:00Z`;
                closesAt = `${day}T${String(hour + 3).padStart(2, '0')}:00:00Z`;
                description = `Surprise! ${description} Only open for 3 hours.`;
            }
            if (s.kind === 'timed')
                description = `${description} Today only.`;
            title = `${s.title}: ${g.title}`;
        }
        await q(`INSERT INTO daily_challenges (tenant_id, day, slot, kind, game_id, quiz_id, title, description, target_score, xp_reward, opens_at, closes_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`, [tenantId, day, s.slot, s.kind, gameId, quizId, title, description, target, s.xp, opensAt, closesAt]);
    }
}
function meetsTarget(score, target, direction) {
    if (target === null)
        return true;
    return direction === 'asc' ? score <= target : score >= target;
}
/** Called by sessions when a daily-context session is validated. */
export async function onDailyScore(challengeId, userId, score) {
    // Compare dates and windows in SQL so app and database time zones can never disagree
    const ch = await one(`SELECT c.*, g.score_direction, (c.day = current_date) AS is_today,
      ((c.opens_at IS NULL OR c.opens_at <= now()) AND (c.closes_at IS NULL OR c.closes_at > now())) AS in_window
    FROM daily_challenges c LEFT JOIN games g ON g.id=c.game_id WHERE c.id=$1`, [challengeId]);
    if (!ch)
        return {};
    if (!ch.is_today)
        return { daily: { counted: false, completed: false, reason: 'challenge_closed' } };
    if (!ch.in_window)
        return { daily: { counted: false, completed: false, reason: 'outside_window' } };
    const better = ch.score_direction === 'asc' ? 'LEAST' : 'GREATEST';
    const completed = meetsTarget(score, ch.target_score, ch.score_direction ?? 'desc');
    const prev = await one('SELECT completed FROM daily_results WHERE challenge_id=$1 AND user_id=$2', [challengeId, userId]);
    await q(`INSERT INTO daily_results (challenge_id, user_id, best_score, completed) VALUES ($1,$2,$3,$4)
    ON CONFLICT (challenge_id, user_id) DO UPDATE SET best_score=${better}(daily_results.best_score, EXCLUDED.best_score),
      completed = daily_results.completed OR EXCLUDED.completed, updated_at=now()`, [challengeId, userId, score, completed]);
    let xp = 0;
    if (completed && !prev?.completed) {
        xp = await awardXp(userId, ch.xp_reward, 'daily', challengeId);
        await bumpMissions(userId, 'daily_completed');
        await activity(userId, 'daily_complete', { title: ch.title }, 'friends');
    }
    return { daily: { counted: true, completed, xpGained: xp } };
}
export default async function dailyRoutes(app) {
    app.get('/daily', async (req) => {
        await ensureDaily(req.tenantId);
        const now = new Date();
        const rows = await q(`SELECT c.id, c.day, c.slot, c.kind, c.title, c.description, c.target_score, c.xp_reward, c.opens_at, c.closes_at,
        g.id AS game_id, g.slug AS game_slug, g.title AS game_title, g.cover_url, g.score_direction, c.quiz_id,
        (SELECT count(*) FROM daily_results r WHERE r.challenge_id=c.id)::int AS players
      FROM daily_challenges c LEFT JOIN games g ON g.id=c.game_id
      WHERE c.tenant_id=$1 AND c.day=current_date ORDER BY c.slot`, [req.tenantId]);
        let mine = {};
        if (req.user) {
            const r = await q(`SELECT challenge_id, best_score, completed FROM daily_results WHERE user_id=$1 AND challenge_id = ANY($2::uuid[])`, [req.user.id, rows.map((x) => x.id)]);
            mine = Object.fromEntries(r.map((x) => [x.challenge_id, x]));
        }
        const streak = req.user ? await one('SELECT current, longest FROM streaks WHERE user_id=$1', [req.user.id]) : null;
        const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
        return {
            day: now.toISOString().slice(0, 10),
            refreshesAt: tomorrow.toISOString(),
            streak: streak ?? { current: 0, longest: 0 },
            challenges: rows.map((c) => {
                const locked = c.opens_at && now < new Date(c.opens_at);
                const closed = c.closes_at && now > new Date(c.closes_at);
                // Surprise challenges stay hidden until they open
                if (locked)
                    return { id: c.id, slot: c.slot, kind: c.kind, title: 'Surprise challenge', description: 'Something is coming later today. Check back!', locked: true, opensAt: c.opens_at, xpReward: c.xp_reward };
                return { ...c, locked: false, closed: !!closed, me: mine[c.id] ?? null };
            }),
        };
    });
    app.get('/daily/:id/leaderboard', async (req) => {
        const id = parse(uuid, req.params.id);
        const ch = await one(`SELECT c.id, g.score_direction FROM daily_challenges c LEFT JOIN games g ON g.id=c.game_id WHERE c.id=$1 AND c.tenant_id=$2`, [id, req.tenantId]);
        if (!ch)
            throw notFound('Challenge');
        const dir = ch.score_direction === 'asc' ? 'ASC' : 'DESC';
        return q(`SELECT rank() OVER (ORDER BY r.best_score ${dir}, r.updated_at)::int AS rank, r.best_score AS score, r.completed, u.username, u.display_name, u.avatar, u.level
      FROM daily_results r JOIN users u ON u.id=r.user_id WHERE r.challenge_id=$1 AND u.status='active' ORDER BY rank LIMIT 100`, [id]);
    });
    app.get('/me/streak', async (req) => {
        const u = requireUser(req);
        return (await one('SELECT current, longest, last_date FROM streaks WHERE user_id=$1', [u.id])) ?? { current: 0, longest: 0, last_date: null };
    });
}
//# sourceMappingURL=daily.js.map