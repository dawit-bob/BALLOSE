/**
 * Seeds reference data (idempotent). Run after migrations.
 *   ADMIN_EMAIL / ADMIN_PASSWORD  → creates the first superadmin (a random password is printed if omitted outside production)
 *   SEED_DEMO=true                → adds clearly-labelled demo players, sessions and content for demo/staging environments only
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { pool, q, one } from './pool.js';
import { migrate } from './migrate.js';
import { hashPassword } from '../lib/auth.js';
import { QUESTION_BANK } from './questionBank.js';
import { config } from '../config.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(path.resolve(here, '../../../../packages/games/catalog.json'), 'utf8'));
const BADGES = [
    ['first_play', 'First Steps', 'Play your first game', '🎮', 'bronze', { metric: 'plays', gte: 1 }],
    ['plays_50', 'Regular', 'Play 50 games', '🕹️', 'silver', { metric: 'plays', gte: 50 }],
    ['plays_500', 'Arcade Legend', 'Play 500 games', '👑', 'gold', { metric: 'plays', gte: 500 }],
    ['explorer_10', 'Explorer', 'Try 10 different games', '🧭', 'silver', { metric: 'distinct_games', gte: 10 }],
    ['explorer_all', 'Completionist', 'Try 20 different games', '🗺️', 'gold', { metric: 'distinct_games', gte: 20 }],
    ['battle_win', 'Duelist', 'Win your first battle', '⚔️', 'bronze', { metric: 'battles_won', gte: 1 }],
    ['battle_25', 'Gladiator', 'Win 25 battles', '🛡️', 'gold', { metric: 'battles_won', gte: 25 }],
    ['daily_1', 'Daily Player', 'Complete a Daily Arena challenge', '📅', 'bronze', { metric: 'daily_completed', gte: 1 }],
    ['daily_30', 'Arena Devotee', 'Complete 30 Daily Arena challenges', '🏟️', 'gold', { metric: 'daily_completed', gte: 30 }],
    ['streak_7', 'On Fire', 'Play 7 days in a row', '🔥', 'silver', { metric: 'longest_streak', gte: 7 }],
    ['streak_30', 'Unstoppable', 'Play 30 days in a row', '☄️', 'platinum', { metric: 'longest_streak', gte: 30 }],
    ['level_10', 'Rising Star', 'Reach level 10', '⭐', 'silver', { metric: 'level', gte: 10 }],
    ['level_25', 'Superstar', 'Reach level 25', '🌟', 'gold', { metric: 'level', gte: 25 }],
    ['social_5', 'Squad Up', 'Make 5 friends', '🤝', 'bronze', { metric: 'friends', gte: 5 }],
    ['creator_1', 'Creator', 'Publish a quiz in Creator Arena', '✍️', 'silver', { metric: 'quizzes_published', gte: 1 }],
    ['team_player', 'Team Player', 'Join a team', '🧑‍🤝‍🧑', 'bronze', { metric: 'teams', gte: 1 }],
    ['tourney_1', 'Contender', 'Enter a tournament', '🎟️', 'bronze', { metric: 'tournaments_joined', gte: 1 }],
    ['tournament_champion', 'Champion', 'Win a tournament', '🏆', 'platinum', {}],
];
const MISSIONS = [
    ['daily_play_3', 'Warm-up', 'Play 3 games today', 'plays', 3, 30, 'daily'],
    ['daily_arena', 'Arena Regular', 'Complete 1 Daily Arena challenge', 'daily_completed', 1, 40, 'daily'],
    ['daily_quiz_5', 'Quiz Whiz', 'Answer 5 trivia questions correctly', 'quiz_correct', 5, 30, 'daily'],
    ['weekly_play_25', 'Weekly Grinder', 'Play 25 games this week', 'plays', 25, 150, 'weekly'],
    ['weekly_variety', 'Variety Pack', 'Try 3 new games this week', 'distinct_games', 3, 120, 'weekly'],
    ['weekly_battles', 'Battle Ready', 'Win 3 battles this week', 'battles_won', 3, 150, 'weekly'],
    ['weekly_arena_5', 'Arena Week', 'Complete 5 Daily Arena challenges this week', 'daily_completed', 5, 200, 'weekly'],
    ['once_friend', 'Better Together', 'Add your first friend', 'friends', 1, 50, 'once'],
];
const ITEMS = [
    ['avatar_classic', 'Classic Avatar', 'avatar', { color: '#7c5cff', emoji: '🙂' }, null, null, 1, false],
    ['frame_bronze', 'Bronze Frame', 'frame', { color: '#cd7f32' }, null, null, 5, false],
    ['frame_silver', 'Silver Frame', 'frame', { color: '#c0c0c0' }, null, null, 15, false],
    ['frame_gold', 'Gold Frame', 'frame', { color: '#ffd700' }, null, null, 30, false],
    ['title_rookie', 'Title: Rookie', 'title', { text: 'Rookie' }, null, null, 1, false],
    ['title_veteran', 'Title: Veteran', 'title', { text: 'Veteran' }, null, null, 20, false],
    ['theme_midnight', 'Midnight Theme', 'theme', { bg: '#0b1020', accent: '#60a5fa' }, null, null, 10, false],
    ['avatar_astronaut', 'Astronaut Avatar', 'avatar', { color: '#0ea5e9', emoji: '🧑‍🚀' }, 199, 'USD', null, false],
    ['avatar_lion', 'Lion Avatar', 'avatar', { color: '#f59e0b', emoji: '🦁' }, 199, 'USD', null, false],
    ['theme_sunset', 'Sunset Theme', 'theme', { bg: '#2a0b2e', accent: '#fb7185' }, 149, 'USD', null, false],
    ['frame_neon', 'Neon Frame', 'frame', { color: '#22d3ee', glow: true }, 99, 'USD', null, false],
    ['frame_premium', 'Premium Crown Frame', 'frame', { color: '#a78bfa', crown: true }, null, null, null, true],
    ['theme_premium_aurora', 'Aurora Theme (Premium)', 'theme', { bg: '#04201d', accent: '#34d399' }, null, null, null, true],
];
// Pricing hypotheses — validate with customer research and pilots before launch (see docs/business-model.md)
const PLANS = [
    ['free', 'Free Player', 'player', 'none', ['All games', 'Daily Arena', 'Battles & tournaments', 'Ads supported'], [['USD', 0], ['ETB', 0], ['KES', 0], ['EUR', 0]]],
    ['premium_month', 'Premium Player', 'player', 'month', ['Ad-free', 'Exclusive cosmetics', 'Premium-only events', 'Extra cloud saves', 'Profile customisation'], [['USD', 299], ['EUR', 299], ['ETB', 9900], ['KES', 14900]]],
    ['premium_year', 'Premium Annual', 'player', 'year', ['Everything in Premium', '2 months free'], [['USD', 2499], ['EUR', 2499], ['ETB', 79900], ['KES', 119900]]],
    ['business_starter', 'Business Starter', 'business', 'month', ['1 active campaign', 'Branded quiz or reskinned game', 'Campaign analytics', 'Consent-based lead capture'], [['USD', 9900], ['EUR', 9900], ['ETB', 990000], ['KES', 1290000]]],
    ['business_growth', 'Business Growth', 'business', 'month', ['5 active campaigns', 'Sponsored tournaments & live shows', 'Priority review', 'Lead export'], [['USD', 29900], ['EUR', 29900], ['ETB', 2990000], ['KES', 3890000]]],
    ['enterprise', 'Enterprise / White Label', 'enterprise', 'custom', ['Your own branded platform', 'Custom domain', 'Game selection', 'SLA & dedicated support'], []],
];
export async function seed() {
    await migrate(false);
    const tenant = await one(`INSERT INTO tenants (slug, name, branding, features) VALUES ($1,'Ballose',$2,'{}')
    ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name RETURNING id`, [config.defaultTenant, JSON.stringify({ primaryColor: '#7c5cff', accentColor: '#22d3ee', tagline: 'Play. Compete. Connect.' })]);
    const tenantId = tenant.id;
    // Superadmin
    const adminEmail = process.env.ADMIN_EMAIL ?? (config.isProd ? undefined : 'admin@ballose.local');
    let adminId;
    if (adminEmail) {
        const existing = await one('SELECT id FROM users WHERE tenant_id=$1 AND email=$2', [tenantId, adminEmail]);
        if (existing)
            adminId = existing.id;
        else {
            const pw = process.env.ADMIN_PASSWORD ?? crypto.randomBytes(12).toString('base64url');
            const u = await one(`INSERT INTO users (tenant_id, email, username, display_name, password_hash, role, birth_year, country)
        VALUES ($1,$2,'ballose_admin','Ballose Admin',$3,'superadmin',1990,'ET') RETURNING id`, [tenantId, adminEmail, await hashPassword(pw)]);
            adminId = u.id;
            if (!process.env.ADMIN_PASSWORD)
                console.log(`\n  Superadmin created: ${adminEmail} / ${pw}\n  (store this now; it is not shown again)\n`);
        }
    }
    // Studio account that owns first-party quizzes and hosts shows
    const studio = await one(`INSERT INTO users (tenant_id, email, username, display_name, password_hash, role, birth_year)
    VALUES ($1,'studio@ballose.local','ballose_studio','Ballose Studio','!','creator',1990)
    ON CONFLICT (tenant_id, username) DO UPDATE SET display_name=EXCLUDED.display_name RETURNING id`, [tenantId]);
    for (const g of catalog) {
        await q(`INSERT INTO games (slug, title, short_description, description, instructions, category, tags, difficulty, age_rating, orientation, cover_url, entry_url,
        developer_name, license_type, status, featured, score_direction, max_score_per_second, min_session_ms, max_score, score_time_unit_ms, supports_battles, published_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'E',$9,$10,$11,'Ballose Studio','original','published',$12,$13,$14,$15,$16,$17,true, now())
      ON CONFLICT (slug) DO UPDATE SET title=EXCLUDED.title, short_description=EXCLUDED.short_description, description=EXCLUDED.description, instructions=EXCLUDED.instructions,
        category=EXCLUDED.category, tags=EXCLUDED.tags, difficulty=EXCLUDED.difficulty, orientation=EXCLUDED.orientation, cover_url=EXCLUDED.cover_url, entry_url=EXCLUDED.entry_url,
        featured=EXCLUDED.featured, score_direction=EXCLUDED.score_direction, max_score_per_second=EXCLUDED.max_score_per_second, min_session_ms=EXCLUDED.min_session_ms,
        max_score=EXCLUDED.max_score, score_time_unit_ms=EXCLUDED.score_time_unit_ms`, [g.slug, g.title, g.short, `${g.short} An original Ballose Studio game, built for phones and desktops. ${g.instructions}`, g.instructions, g.category, g.tags, g.difficulty,
            g.orientation, `/games/${g.slug}/cover.svg`, `/games/${g.slug}/index.html`, !!g.featured, g.direction ?? 'desc', g.sps, g.minMs, g.max ?? null, g.timeUnitMs ?? null]);
    }
    for (const [code, name, desc, icon, tier, criteria] of BADGES) {
        await q(`INSERT INTO badges (code, name, description, icon, tier, criteria) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description, icon=EXCLUDED.icon, tier=EXCLUDED.tier, criteria=EXCLUDED.criteria`, [code, name, desc, icon, tier, JSON.stringify(criteria)]);
    }
    for (const [code, title, desc, metric, target, xp, period] of MISSIONS) {
        await q(`INSERT INTO missions (code, title, description, metric, target, xp_reward, period) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (code) DO UPDATE SET title=EXCLUDED.title, description=EXCLUDED.description, target=EXCLUDED.target, xp_reward=EXCLUDED.xp_reward`, [code, title, desc, metric, target, xp, period]);
    }
    for (const [code, name, kind, asset, price, cur, lvl, prem] of ITEMS) {
        await q(`INSERT INTO store_items (code, name, kind, asset, price_minor, currency, unlock_level, premium_only) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, asset=EXCLUDED.asset, price_minor=EXCLUDED.price_minor, currency=EXCLUDED.currency, unlock_level=EXCLUDED.unlock_level, premium_only=EXCLUDED.premium_only`, [code, name, kind, JSON.stringify(asset), price, cur, lvl, prem]);
    }
    for (const [i, [code, name, audience, interval, features, prices]] of PLANS.entries()) {
        await q(`INSERT INTO plans (code, name, audience, interval, features, sort) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, features=EXCLUDED.features, sort=EXCLUDED.sort`, [code, name, audience, interval, JSON.stringify(features), i]);
        for (const [cur, amt] of prices)
            await q(`INSERT INTO plan_prices (plan_code, currency, amount_minor) VALUES ($1,$2,$3) ON CONFLICT (plan_code, currency) DO UPDATE SET amount_minor=EXCLUDED.amount_minor`, [code, cur, amt]);
    }
    // First-party quizzes built from the curated bank (approved; human-written)
    const themes = [
        ['Science & Space', 'science', ['science', 'space', 'body']], ['Africa & the World', 'geography', ['geography', 'africa']],
        ['Sports Mania', 'sports', ['sports']], ['Numbers Game', 'math', ['math']], ['Wild Animals', 'nature', ['animals', 'nature']], ['Tech Talk', 'technology', ['technology']],
    ];
    for (const [title, category, tags] of themes) {
        const exists = await one('SELECT id FROM quizzes WHERE tenant_id=$1 AND title=$2', [tenantId, title]);
        if (exists)
            continue;
        const qs = QUESTION_BANK.filter((x) => x.tags.some((t) => tags.includes(t))).slice(0, 8);
        if (qs.length < 4)
            continue;
        const qz = await one(`INSERT INTO quizzes (tenant_id, creator_id, title, description, category, status) VALUES ($1,$2,$3,$4,$5,'approved') RETURNING id`, [tenantId, studio.id, title, `${qs.length} questions on ${title.toLowerCase()}.`, category]);
        for (const [i, x] of qs.entries()) {
            await q(`INSERT INTO quiz_questions (quiz_id, position, prompt, choices, correct_index, explanation) VALUES ($1,$2,$3,$4,$5,$6)`, [qz.id, i + 1, x.prompt, JSON.stringify(x.choices), x.correctIndex, x.explanation]);
        }
    }
    // House ad slots (no third-party ad network configured until the operator adds one)
    for (const [slot, kind] of [['home_banner', 'display'], ['pregame', 'video'], ['rewarded', 'rewarded'], ['sidebar', 'display']]) {
        await q(`INSERT INTO ad_placements (tenant_id, slot, kind, provider, config, enabled) VALUES ($1,$2,$3,'house',$4,true) ON CONFLICT (tenant_id, slot) DO NOTHING`, [tenantId, slot, kind, JSON.stringify({ headline: 'Go Premium — play ad-free', cta: 'See plans', href: '/premium' })]);
    }
    // Recurring weekly tournament + a seasonal event + an upcoming live show
    const g = await one(`SELECT id FROM games WHERE slug='sky-hopper'`);
    const hasT = await one(`SELECT 1 FROM tournaments WHERE tenant_id=$1 AND title='Weekly Sky Cup'`, [tenantId]);
    if (!hasT && g && adminId) {
        await q(`INSERT INTO tournaments (tenant_id, title, description, game_id, format, cadence, starts_at, ends_at, status, rules, prize_type, prize_description, created_by)
      VALUES ($1,'Weekly Sky Cup','Fly further than everyone else this week.',$2,'leaderboard','weekly', date_trunc('week', now()), date_trunc('week', now()) + interval '7 days','live',
      'Best single score during the week counts. Scores are validated server-side; flagged sessions are reviewed and may be removed. One account per person.','xp','Top 10 earn bonus XP; winner gets the Champion badge.',$3)`, [tenantId, g.id, adminId]);
    }
    const g2 = await one(`SELECT id FROM games WHERE slug='penalty-pro'`);
    const hasT2 = await one(`SELECT 1 FROM tournaments WHERE tenant_id=$1 AND title='Penalty Shootout Daily'`, [tenantId]);
    if (!hasT2 && g2 && adminId) {
        await q(`INSERT INTO tournaments (tenant_id, title, description, game_id, format, cadence, starts_at, ends_at, status, rules, prize_type, prize_description, attempts_allowed, created_by)
      VALUES ($1,'Penalty Shootout Daily','Three attempts. Find the top corners.',$2,'leaderboard','daily', date_trunc('day', now()), date_trunc('day', now()) + interval '1 day','live',
      'Up to 3 attempts per player; best score counts. Server-validated scores only.','xp','Top 10 earn bonus XP.',3,$3)`, [tenantId, g2.id, adminId]);
    }
    await q(`INSERT INTO seasonal_events (tenant_id, slug, title, description, theme, game_ids, starts_at, ends_at)
    VALUES ($1,'holiday-games-2026','Holiday Games Festival','Festive challenges, a holiday leaderboard and limited cosmetics.', '{"primary":"#dc2626","accent":"#16a34a"}',
      (SELECT array_agg(id) FROM games WHERE slug IN ('snake-rush','neon-stack','coffee-tycoon','brain-blitz')), '2026-12-15', '2027-01-08')
    ON CONFLICT (tenant_id, slug) DO NOTHING`, [tenantId]);
    const quiz = await one(`SELECT id FROM quizzes WHERE tenant_id=$1 AND title='Africa & the World'`, [tenantId]);
    const hasShow = await one(`SELECT 1 FROM live_shows WHERE tenant_id=$1 AND status IN ('scheduled','live')`, [tenantId]);
    if (quiz && !hasShow) {
        await q(`INSERT INTO live_shows (tenant_id, title, description, host_id, quiz_id, scheduled_at, ai_host) VALUES ($1,'Friday Night Trivia Live','Join the live quiz — fastest correct answers win.',$2,$3, date_trunc('day', now()) + interval '1 day 18 hours', true)`, [tenantId, studio.id, quiz.id]);
    }
    if (process.env.SEED_DEMO === 'true')
        await seedDemo(tenantId);
    console.log(`Seed complete: ${catalog.length} games, ${BADGES.length} badges, ${MISSIONS.length} missions, ${ITEMS.length} store items, ${PLANS.length} plans.`);
}
/** Demo-only data: every demo account is named demo_* and uses the reserved .local domain. */
async function seedDemo(tenantId) {
    const names = ['demo_amara', 'demo_kebede', 'demo_lina', 'demo_omar', 'demo_sofia', 'demo_tariq', 'demo_zara', 'demo_yonas'];
    const countries = ['ET', 'KE', 'NG', 'EG', 'BR', 'IN', 'ZA', 'ET'];
    const pw = await hashPassword('demo-password-123');
    const games = await q(`SELECT id, slug, score_direction, max_score_per_second FROM games WHERE status='published'`);
    for (const [i, n] of names.entries()) {
        const u = await one(`INSERT INTO users (tenant_id, email, username, display_name, password_hash, birth_year, country)
      VALUES ($1,$2,$3,$4,$5,1995,$6) ON CONFLICT (tenant_id, username) DO UPDATE SET country=EXCLUDED.country RETURNING id`, [tenantId, `${n}@demo.ballose.local`, n, n.replace('demo_', '').replace(/^./, (c) => c.toUpperCase()) + ' (demo)', pw, countries[i]]);
        const done = await one('SELECT count(*)::int AS n FROM play_sessions WHERE user_id=$1', [u.id]);
        if ((done?.n ?? 0) > 0)
            continue;
        for (let k = 0; k < 12; k++) {
            const g = games[(i * 3 + k) % games.length];
            const secs = 40 + Math.floor(Math.random() * 120);
            const score = g.score_direction === 'asc' ? secs * (g.slug === 'highland-sprint' ? 100 : 1) : Math.floor(Math.random() * Math.min(5000, g.max_score_per_second * secs * 0.3)) + 1;
            await q(`INSERT INTO play_sessions (tenant_id, user_id, game_id, nonce, started_at, ended_at, score, client_ms, status)
        VALUES ($1,$2,$3,'demo', now() - make_interval(hours => $4, secs => $5), now() - make_interval(hours => $4), $6, $5 * 1000, 'valid')`, [tenantId, u.id, g.id, k * 7 + i, secs, score]);
        }
        await q(`UPDATE users SET xp = 150 + $2 * 90, level = 2 + $2 WHERE id=$1`, [u.id, i]);
    }
    console.log(`Demo data: ${names.length} demo players (password: demo-password-123)`);
}
if (import.meta.url === `file://${process.argv[1]}`) {
    seed().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
//# sourceMappingURL=seed.js.map