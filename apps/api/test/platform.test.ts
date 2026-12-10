import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import AdmZip from 'adm-zip';
import { setup, teardown, call, register, adminToken, play, gameId, db, login } from './helpers.js';
import { judgeSession } from '../src/lib/anticheat.js';
import { levelForXp, xpForLevel } from '../src/lib/progression.js';
import { validateTrivia } from '../src/lib/ai.js';
import { screenText } from '../src/lib/social.js';
import { totp, verifyTotp, newTotpSecret } from '../src/lib/auth.js';

before(async () => { await setup(); });
after(async () => { await teardown(); });

describe('unit: anti-cheat, progression, safety', () => {
  const game = { min_session_ms: 3000, max_score_per_second: 10, max_score: 1000 };
  const t0 = new Date('2026-01-01T00:00:00Z');
  const at = (s: number) => new Date(t0.getTime() + s * 1000);
  test('valid session passes', () => assert.equal(judgeSession({ startedAt: t0, now: at(60), score: 300, clientMs: 59000, game, recentSessionsLastMinute: 1 }).status, 'valid'));
  test('too fast rejected', () => assert.equal(judgeSession({ startedAt: t0, now: at(1), score: 5, clientMs: 900, game, recentSessionsLastMinute: 1 }).reason, 'too_fast'));
  test('client clock longer than server rejected', () => assert.equal(judgeSession({ startedAt: t0, now: at(10), score: 5, clientMs: 60000, game, recentSessionsLastMinute: 1 }).reason, 'clock_mismatch'));
  test('implausible rate flagged', () => assert.equal(judgeSession({ startedAt: t0, now: at(10), score: 900, clientMs: 9000, game, recentSessionsLastMinute: 1 }).status, 'flagged'));
  test('above max rejected', () => assert.equal(judgeSession({ startedAt: t0, now: at(600), score: 5000, clientMs: 1000, game, recentSessionsLastMinute: 1 }).reason, 'above_max_score'));
  test('negative / fractional scores rejected', () => {
    assert.equal(judgeSession({ startedAt: t0, now: at(60), score: -1, clientMs: 1000, game, recentSessionsLastMinute: 0 }).status, 'rejected');
    assert.equal(judgeSession({ startedAt: t0, now: at(60), score: 1.5, clientMs: 1000, game, recentSessionsLastMinute: 0 }).status, 'rejected');
  });
  test('time-based game: claimed time must match session', () => {
    const tg = { min_session_ms: 5000, max_score_per_second: 2, max_score: null, score_time_unit_ms: 1000 };
    assert.equal(judgeSession({ startedAt: t0, now: at(60), score: 55, clientMs: 59000, game: tg, recentSessionsLastMinute: 0 }).status, 'valid');
    assert.equal(judgeSession({ startedAt: t0, now: at(120), score: 10, clientMs: 1000, game: tg, recentSessionsLastMinute: 0 }).status, 'flagged');
    assert.equal(judgeSession({ startedAt: t0, now: at(30), score: 90, clientMs: 1000, game: tg, recentSessionsLastMinute: 0 }).status, 'rejected');
  });
  test('level curve is monotonic and invertible', () => {
    for (let l = 1; l < 60; l++) { assert.ok(xpForLevel(l + 1) > xpForLevel(l)); assert.equal(levelForXp(xpForLevel(l)), l); }
  });
  test('AI trivia validator rejects bad items', () => {
    const v = validateTrivia([
      { prompt: 'What is the capital of Kenya?', choices: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru'], correctIndex: 0 },
      { prompt: 'Bad one?', choices: ['a', 'a', 'b', 'c'], correctIndex: 0 },
      { prompt: 'Which answer is right here?', choices: ['a', 'b', 'c', 'd'], correctIndex: 7 },
    ]);
    assert.equal(v.ok.length, 1); assert.equal(v.rejected.length, 2);
  });
  test('text screening masks profanity and flags contact details', () => {
    assert.ok(screenText('call me on +251 911 234 567').reasons.includes('phone_number'));
    assert.equal(screenText('well shit').clean, 'well ****');
  });
  test('TOTP round-trip', () => { const s = newTotpSecret(); assert.ok(verifyTotp(s, totp(s))); assert.ok(!verifyTotp(s, '000000') || totp(s) === '000000'); });
});

describe('auth & accounts', () => {
  test('register, me, refresh rotation and reuse detection', async () => {
    const p = await register();
    const me = await call('GET', '/auth/me', { token: p.token });
    assert.equal(me.status, 200); assert.equal(me.body.username, p.username); assert.equal(me.body.isMinor, false);
    const r1 = await call('POST', '/auth/refresh', { body: { refreshToken: p.refresh } });
    assert.equal(r1.status, 200);
    const reuse = await call('POST', '/auth/refresh', { body: { refreshToken: p.refresh } });
    assert.equal(reuse.status, 401, 'old refresh token must not work twice');
    const after = await call('POST', '/auth/refresh', { body: { refreshToken: r1.body.refreshToken } });
    assert.equal(after.status, 401, 'reuse revokes the whole family');
  });
  test('validation and duplicate handling', async () => {
    const bad = await call('POST', '/auth/register', { body: { email: 'x', username: 'a', password: 'short', birthYear: 2000, acceptTerms: true } });
    assert.equal(bad.status, 400);
    const p = await register();
    const dup = await call('POST', '/auth/register', { body: { email: `${p.username}@t.local`, username: p.username, password: 'correct-horse-9', birthYear: 1990, acceptTerms: true } });
    assert.equal(dup.status, 409);
  });
  test('wrong password gives generic error', async () => {
    const p = await register();
    const r = await call('POST', '/auth/login', { body: { login: p.username, password: 'nope-nope-nope' } });
    assert.equal(r.status, 401);
  });
  test('young children need a parental email; minors get protective defaults', async () => {
    const year = new Date().getFullYear();
    const r = await call('POST', '/auth/register', { body: { email: 'kid@t.local', username: 'kid_one', password: 'correct-horse-9', birthYear: year - 10, acceptTerms: true } });
    assert.equal(r.status, 400);
    const teen = await register({ birthYear: year - 15 });
    assert.equal(teen.user.isMinor, true);
    assert.equal(teen.user.privacy.messages, 'none');
    assert.equal(teen.user.privacy.profile, 'friends');
  });
  test('privacy: export and account deletion', async () => {
    const p = await register();
    const ex = await call('GET', '/auth/export', { token: p.token });
    assert.equal(ex.status, 200); assert.equal(ex.body.profile.username, p.username);
    const del = await call('DELETE', '/auth/account', { token: p.token, body: { password: 'correct-horse-9' } });
    assert.equal(del.status, 200);
    const relogin = await call('POST', '/auth/login', { body: { login: p.username, password: 'correct-horse-9' } });
    assert.equal(relogin.status, 401);
  });
  test('MFA enrolment and login challenge', async () => {
    const p = await register();
    const setupR = await call('POST', '/auth/mfa/setup', { token: p.token });
    const en = await call('POST', '/auth/mfa/enable', { token: p.token, body: { code: totp(setupR.body.secret) } });
    assert.equal(en.status, 200);
    const l1 = await call('POST', '/auth/login', { body: { login: p.username, password: 'correct-horse-9' } });
    assert.equal(l1.body.mfaRequired, true);
    const l2 = await call('POST', '/auth/login', { body: { login: p.username, password: 'correct-horse-9', mfaCode: totp(setupR.body.secret) } });
    assert.ok(l2.body.accessToken);
  });
});

describe('catalog, sessions, progression', () => {
  test('catalog lists, filters, searches and shows details', async () => {
    const all = await call('GET', '/games?limit=50');
    assert.equal(all.status, 200); assert.equal(all.body.total, 22);
    const puzzle = await call('GET', '/games?category=puzzle');
    assert.ok(puzzle.body.items.every((g: any) => g.category === 'puzzle') && puzzle.body.items.length >= 3);
    const search = await call('GET', '/games?q=penalty');
    assert.equal(search.body.items[0].slug, 'penalty-pro');
    const detail = await call('GET', '/games/tile-fusion');
    assert.equal(detail.body.game.title, 'Tile Fusion'); assert.ok(detail.body.related.length > 0);
    const home = await call('GET', '/home');
    assert.ok(home.body.featured.length > 0 && home.body.daily.length > 0);
  });
  test('valid play awards XP, streak, mission progress and first badge', async () => {
    const p = await register();
    const g = await gameId('snake-rush');
    const r = await play(p.token, g, 40, { seconds: 60 });
    assert.equal(r.status, 200); assert.equal(r.body.status, 'valid');
    assert.ok(r.body.xpGained >= 10); assert.equal(r.body.streak, 1);
    assert.ok(r.body.newBadges.includes('first_play'));
    const passport = await call('GET', '/me/passport', { token: p.token });
    const warm = passport.body.missions.find((m: any) => m.code === 'daily_play_3');
    assert.equal(warm.progress, 1);
  });
  test('cheating attempts do not count', async () => {
    const p = await register();
    const g = await gameId('snake-rush');
    const fast = await play(p.token, g, 5, { seconds: 1 });
    assert.equal(fast.body.status, 'rejected');
    const absurd = await play(p.token, g, 5000, { seconds: 30 });
    assert.equal(absurd.body.status, 'flagged');
    assert.equal(absurd.body.xpGained, 0);
    // double submit
    const s = await call('POST', '/sessions', { token: p.token, body: { gameId: g } });
    await db(`UPDATE play_sessions SET started_at = now() - interval '30 seconds' WHERE id=$1`, [s.body.sessionId]);
    const f1 = await call('POST', `/sessions/${s.body.sessionId}/finish`, { token: p.token, body: { nonce: s.body.nonce, score: 10, clientMs: 29000 } });
    const f2 = await call('POST', `/sessions/${s.body.sessionId}/finish`, { token: p.token, body: { nonce: s.body.nonce, score: 10, clientMs: 29000 } });
    assert.equal(f1.status, 200); assert.equal(f2.status, 409);
    // another player can't finish my session
    const other = await register();
    const s2 = await call('POST', '/sessions', { token: p.token, body: { gameId: g } });
    const steal = await call('POST', `/sessions/${s2.body.sessionId}/finish`, { token: other.token, body: { nonce: s2.body.nonce, score: 10, clientMs: 1000 } });
    assert.equal(steal.status, 403);
    // flagged scores are absent from leaderboards
    const lb = await call('GET', `/leaderboards/games/${g}?period=all`);
    assert.ok(!lb.body.entries.some((e: any) => e.score === 5000));
  });
  test('guests can play without rewards', async () => {
    const g = await gameId('neon-stack');
    const r = await play(undefined, g, 8, { seconds: 30 });
    assert.equal(r.body.status, 'valid'); assert.equal(r.body.xpGained, 0);
  });
  test('leaderboards respect score direction (lower time wins)', async () => {
    const g = await gameId('slide-15');
    const a = await register(); const b = await register();
    await play(a.token, g, 50, { seconds: 52 });
    await play(b.token, g, 90, { seconds: 92 });
    const lb = await call('GET', `/leaderboards/games/${g}?period=all`, { token: a.token });
    assert.equal(lb.body.entries[0].username, a.username);
    assert.equal(lb.body.me.rank, 1);
  });
  test('favorites, ratings (only after playing), cloud saves', async () => {
    const p = await register();
    const g = await gameId('tile-fusion');
    assert.equal((await call('POST', `/games/${g}/rate`, { token: p.token, body: { stars: 5 } })).status, 404);
    await play(p.token, g, 100, { seconds: 60 });
    assert.equal((await call('POST', `/games/${g}/rate`, { token: p.token, body: { stars: 4, review: 'Great fun' } })).status, 200);
    await call('POST', `/games/${g}/favorite`, { token: p.token });
    const favs = await call('GET', '/me/favorites', { token: p.token });
    assert.equal(favs.body[0].slug, 'tile-fusion');
    await call('PUT', `/saves/${g}`, { token: p.token, body: { data: { best: 2048 } } });
    const save = await call('GET', `/saves/${g}`, { token: p.token });
    assert.equal(save.body.data.best, 2048);
  });
});

describe('Daily Arena', () => {
  test('five daily challenges with a hidden surprise; completing one awards XP once', async () => {
    const p = await register();
    const d = await call('GET', '/daily', { token: p.token });
    assert.equal(d.status, 200);
    assert.ok(d.body.challenges.length >= 4);
    const skill = d.body.challenges.find((c: any) => c.kind === 'skill');
    const r = await play(p.token, skill.game_id, skill.target_score ?? 1000, { seconds: 600, context: 'daily', contextId: skill.id });
    assert.equal(r.body.status, 'valid');
    assert.equal(r.body.daily.completed, true);
    assert.ok(r.body.daily.xpGained > 0);
    const again = await play(p.token, skill.game_id, skill.target_score ?? 1000, { seconds: 600, context: 'daily', contextId: skill.id });
    assert.equal(again.body.daily.xpGained, 0, 'daily XP is granted only once');
    const lb = await call('GET', `/daily/${skill.id}/leaderboard`);
    assert.ok(lb.body.some((e: any) => e.username === p.username));
  });
});

describe('social, battles, teams, safety', () => {
  test('friends, battle with hidden scores and a winner', async () => {
    const a = await register(); const b = await register();
    await call('POST', '/friends/request', { token: a.token, body: { username: b.username } });
    const acc = await call('POST', '/friends/accept', { token: b.token, body: { username: a.username } });
    assert.equal(acc.body.status, 'accepted');
    const g = await gameId('neon-stack');
    const bt = await call('POST', '/battles', { token: a.token, body: { gameId: g, opponent: b.username } });
    assert.equal(bt.status, 201);
    await play(a.token, g, 30, { seconds: 60, context: 'battle', contextId: bt.body.id });
    const view = await call('GET', `/battles/${bt.body.id}`, { token: b.token });
    assert.equal(view.body.challenger_score, 'hidden', 'opponent cannot see score before playing');
    const res = await play(b.token, g, 20, { seconds: 60, context: 'battle', contextId: bt.body.id });
    assert.equal(res.body.battle.completed, true); assert.equal(res.body.battle.won, false);
    const final = await call('GET', `/battles/${bt.body.id}`, { token: b.token });
    assert.equal(final.body.winner, a.username);
    const h2h = await call('GET', `/battles/head-to-head/${b.username}`, { token: a.token });
    assert.equal(h2h.body.wins, 1);
    const twice = await call('POST', '/sessions', { token: b.token, body: { gameId: g, context: 'battle', contextId: bt.body.id } });
    assert.equal(twice.status, 409);
  });
  test('invite-link battles can be accepted by anyone with the code', async () => {
    const a = await register(); const b = await register();
    const g = await gameId('snake-rush');
    const bt = await call('POST', '/battles', { token: a.token, body: { gameId: g } });
    const preview = await call('GET', `/battles/invite/${bt.body.inviteCode}`);
    assert.equal(preview.body.challenger, a.username);
    const ok = await call('POST', `/battles/invite/${bt.body.inviteCode}/accept`, { token: b.token });
    assert.equal(ok.body.status, 'active');
  });
  test('child safety: adults cannot friend minors; minors cannot DM', async () => {
    const adult = await register();
    const teen = await register({ birthYear: new Date().getFullYear() - 15 });
    const fr = await call('POST', '/friends/request', { token: adult.token, body: { username: teen.username } });
    assert.equal(fr.status, 403);
    const search = await call('GET', `/users?q=${teen.username.slice(0, 6)}`, { token: adult.token });
    assert.ok(!search.body.some((u: any) => u.username === teen.username), 'minors are not discoverable');
    const t2 = await register({ birthYear: new Date().getFullYear() - 16 });
    await call('POST', '/friends/request', { token: teen.token, body: { username: t2.username } });
    await call('POST', '/friends/accept', { token: t2.token, body: { username: teen.username } });
    const dm = await call('POST', `/messages/${t2.username}`, { token: teen.token, body: { body: 'hi' } });
    assert.equal(dm.status, 403);
  });
  test('adult friends can message; contact details are flagged', async () => {
    const a = await register(); const b = await register();
    await call('POST', '/friends/request', { token: a.token, body: { username: b.username } });
    await call('POST', '/friends/accept', { token: b.token, body: { username: a.username } });
    const m = await call('POST', `/messages/${b.username}`, { token: a.token, body: { body: 'gg! my number is +251 911 222 333' } });
    assert.equal(m.status, 200);
    const flagged = await db('SELECT flagged FROM messages WHERE id=$1', [m.body.id]);
    assert.equal(flagged[0].flagged, true);
    await call('POST', '/blocks', { token: b.token, body: { username: a.username } });
    const after = await call('POST', `/messages/${b.username}`, { token: a.token, body: { body: 'hello?' } });
    assert.equal(after.status, 403);
  });
  test('teams: create, join, roles, leave hands over captaincy', async () => {
    const cap = await register(); const mem = await register();
    const t = await call('POST', '/teams', { token: cap.token, body: { name: 'Lions FC', tag: `L${Date.now() % 1000}` } });
    assert.equal(t.status, 201);
    assert.equal((await call('POST', `/teams/${t.body.id}/join`, { token: mem.token })).status, 200);
    const view = await call('GET', `/teams/${t.body.id}`);
    assert.equal(view.body.members.length, 2);
    await call('POST', `/teams/${t.body.id}/leave`, { token: cap.token });
    const after = await call('GET', `/teams/${t.body.id}`, { token: mem.token });
    assert.equal(after.body.myRole, 'captain');
  });
  test('reports are actioned by moderators', async () => {
    const bad = await register(); const reporter = await register();
    const r = await call('POST', '/reports', { token: reporter.token, body: { targetType: 'user', targetId: bad.user.id, reason: 'harassment' } });
    assert.equal(r.status, 201);
    const admin = await adminToken();
    const res = await call('POST', `/admin/reports/${r.body.id}/resolve`, { token: admin, body: { action: 'suspend_user', notes: 'Repeated harassment' } });
    assert.equal(res.status, 200);
    const login2 = await call('POST', '/auth/login', { body: { login: bad.username, password: 'correct-horse-9' } });
    assert.equal(login2.status, 403);
  });
});

describe('tournaments', () => {
  test('join, play within attempts, standings; players cannot create public prize events', async () => {
    const p = await register();
    const list = await call('GET', '/tournaments?status=live');
    const t = list.body.find((x: any) => x.title === 'Penalty Shootout Daily');
    assert.ok(t);
    const g = await gameId('penalty-pro');
    const before = await call('POST', '/sessions', { token: p.token, body: { gameId: g, context: 'tournament', contextId: t.id } });
    assert.equal(before.status, 403, 'must join first');
    assert.equal((await call('POST', `/tournaments/${t.id}/join`, { token: p.token, body: {} })).status, 200);
    for (let i = 0; i < 3; i++) await play(p.token, g, 300 + i * 100, { seconds: 60, context: 'tournament', contextId: t.id });
    const fourth = await call('POST', '/sessions', { token: p.token, body: { gameId: g, context: 'tournament', contextId: t.id } });
    assert.equal(fourth.status, 409, 'attempt limit enforced');
    const detail = await call('GET', `/tournaments/${t.id}`, { token: p.token });
    assert.equal(detail.body.me.best_score, 500);
    const pub = await call('POST', '/tournaments', { token: p.token, body: { title: 'My Cup', gameId: g, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString(), rules: 'Best score wins the cup.', visibility: 'public' } });
    assert.equal(pub.status, 403);
    const priv = await call('POST', '/tournaments', { token: p.token, body: { title: 'Friends Cup', gameId: g, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString(), rules: 'Best score wins the cup.', visibility: 'private' } });
    assert.equal(priv.status, 201); assert.ok(priv.body.join_code);
    const admin = await adminToken();
    const real = await call('POST', '/tournaments', { token: admin, body: { title: 'Cash Cup', gameId: g, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString(), rules: 'Best score wins the cup.', prizeType: 'real_world' } });
    assert.equal(real.status, 400, 'real-world prizes need legal review + eligibility');
  });
  test('knockout bracket seeds, advances and crowns a champion', async () => {
    const admin = await adminToken();
    const g = await gameId('reaction-duel');
    const t = await call('POST', '/tournaments', { token: admin, body: { title: 'KO Cup', gameId: g, format: 'knockout', startsAt: new Date(Date.now() + 3600000).toISOString(), endsAt: new Date(Date.now() + 7200000).toISOString(), rules: 'Single elimination, best score per round.' } });
    const players = [await register(), await register(), await register(), await register()];
    for (const p of players) assert.equal((await call('POST', `/tournaments/${t.body.id}/join`, { token: p.token, body: {} })).status, 200);
    const st = await call('POST', `/tournaments/${t.body.id}/start`, { token: admin });
    assert.equal(st.body.matches, 2);
    for (const [i, p] of players.entries()) await play(p.token, g, 1000 + i * 100, { seconds: 30, context: 'tournament', contextId: t.body.id });
    const adv = await call('POST', `/tournaments/${t.body.id}/advance`, { token: admin });
    assert.equal(adv.body.round, 2);
    await call('POST', `/tournaments/${t.body.id}/finish`, { token: admin });
    const champs = await db(`SELECT u.username FROM user_badges b JOIN users u ON u.id=b.user_id WHERE b.badge_code='tournament_champion'`);
    assert.equal(champs.length, 1);
  });
});

describe('Creator Arena, AI and live shows', () => {
  test('quiz lifecycle: level gate, review, play with hidden answers, scoring', async () => {
    const c = await register();
    const body = { title: 'Ethiopian Coffee', questions: [
      { prompt: 'Coffee is traditionally linked to which region?', choices: ['Kaffa', 'Tigray', 'Afar', 'Somali'], correctIndex: 0 },
      { prompt: 'What is the traditional coffee pot called?', choices: ['Jebena', 'Mitad', 'Mesob', 'Gabi'], correctIndex: 0 },
    ] };
    assert.equal((await call('POST', '/quizzes', { token: c.token, body })).status, 403);
    await db('UPDATE users SET level=6 WHERE id=$1', [c.user.id]);
    const qz = await call('POST', '/quizzes', { token: c.token, body });
    assert.equal(qz.status, 201);
    await call('POST', `/quizzes/${qz.body.id}/submit`, { token: c.token });
    const admin = await adminToken();
    assert.equal((await call('POST', `/admin/quizzes/${qz.body.id}/review`, { token: admin, body: { decision: 'approve' } })).status, 200);
    const player = await register();
    const view = await call('GET', `/quizzes/${qz.body.id}`, { token: player.token });
    assert.equal(view.body.questions[0].correct_index, undefined, 'answers are not sent to players');
    const att = await call('POST', `/quizzes/${qz.body.id}/attempts`, { token: player.token, body: { answers: [0, 2], elapsedMs: 8000 } });
    assert.equal(att.body.correct, 1); assert.equal(att.body.scorePct, 50); assert.ok(att.body.xpGained > 0);
    const replay = await call('POST', `/quizzes/${qz.body.id}/attempts`, { token: player.token, body: { answers: [0, 0], elapsedMs: 8000 } });
    assert.equal(replay.body.xpGained, 0, 'no XP farming by replaying');
  });
  test('AI trivia (local provider) lands as a reviewable draft', async () => {
    const c = await register();
    await db('UPDATE users SET level=6 WHERE id=$1', [c.user.id]);
    const r = await call('POST', '/ai/trivia', { token: c.token, body: { topic: 'africa geography', count: 5 } });
    assert.equal(r.status, 201); assert.equal(r.body.questions.length, 5);
    const q = await db('SELECT status, ai_generated FROM quizzes WHERE id=$1', [r.body.quizId]);
    assert.equal(q[0].status, 'draft'); assert.equal(q[0].ai_generated, true);
    const s = await call('GET', '/ai/suggest?minutes=5', { token: c.token });
    assert.ok(s.body.suggestions.length > 0);
  });
  test('live show: host controls, timed answers, points, XP on end', async () => {
    const admin = await adminToken();
    const shows = await call('GET', '/shows');
    const show = shows.body[0];
    const p = await register();
    await call('POST', `/shows/${show.id}/register`, { token: p.token });
    assert.equal((await call('POST', `/shows/${show.id}/control`, { token: p.token, body: { action: 'start' } })).status, 403);
    assert.equal((await call('POST', `/shows/${show.id}/control`, { token: admin, body: { action: 'start' } })).status, 200);
    const nx = await call('POST', `/shows/${show.id}/control`, { token: admin, body: { action: 'next' } });
    const qid = nx.body.state.question.id;
    const correct = (await db('SELECT correct_index FROM quiz_questions WHERE id=$1', [qid]))[0].correct_index;
    const ans = await call('POST', `/shows/${show.id}/answer`, { token: p.token, body: { choice: correct } });
    assert.ok(ans.body.points >= 500);
    assert.equal((await call('POST', `/shows/${show.id}/answer`, { token: p.token, body: { choice: correct } })).status, 409);
    await call('POST', `/shows/${show.id}/control`, { token: admin, body: { action: 'reveal' } });
    await call('POST', `/shows/${show.id}/control`, { token: admin, body: { action: 'end' } });
    const xp = await db(`SELECT amount FROM xp_ledger WHERE user_id=$1 AND reason='live_show'`, [p.user.id]);
    assert.equal(xp[0].amount, 150);
  });
});

describe('commerce', () => {
  test('plans by currency; sandbox checkout activates Premium and hides ads', async () => {
    const plans = await call('GET', '/plans?currency=ETB&audience=player');
    const monthly = plans.body.plans.find((p: any) => p.code === 'premium_month');
    assert.equal(monthly.amount_minor, 9900); assert.deepEqual(plans.body.providers, ['sandbox']);
    const p = await register();
    const co = await call('POST', '/checkout/subscription', { token: p.token, body: { planCode: 'premium_month', currency: 'ETB', provider: 'sandbox' } });
    assert.equal(co.status, 200); assert.ok(co.body.checkoutUrl.includes('/checkout/sandbox'));
    const done = await call('POST', `/payments/sandbox/${co.body.paymentId}/complete`, { token: p.token, body: { outcome: 'succeeded' } });
    assert.equal(done.body.ok, true);
    const fresh = await login(p.username, 'correct-horse-9');
    const me = await call('GET', '/auth/me', { token: fresh });
    assert.equal(me.body.isPremium, true);
    const ad = await call('GET', '/ads/home_banner', { token: fresh });
    assert.equal(ad.body.ad, null);
    const billing = await call('GET', '/me/billing', { token: fresh });
    assert.equal(billing.body.subscriptions[0].status, 'active');
  });
  test('webhooks reject bad signatures; minors need parental consent to buy', async () => {
    const r = await call('POST', '/webhooks/sandbox', { body: JSON.stringify({ ref: 'x', status: 'succeeded' }), headers: { 'content-type': 'application/json', 'x-sandbox-signature': 'forged' } });
    assert.equal(r.status, 400);
    const teen = await register({ birthYear: new Date().getFullYear() - 15 });
    const co = await call('POST', '/checkout/item', { token: teen.token, body: { itemCode: 'avatar_lion', provider: 'sandbox' } });
    assert.equal(co.status, 403);
  });
  test('cosmetic purchase and admin refund revokes the item', async () => {
    const p = await register();
    const co = await call('POST', '/checkout/item', { token: p.token, body: { itemCode: 'avatar_lion', provider: 'sandbox' } });
    await call('POST', `/payments/sandbox/${co.body.paymentId}/complete`, { token: p.token, body: { outcome: 'succeeded' } });
    let store = await call('GET', '/store', { token: p.token });
    assert.equal(store.body.items.find((i: any) => i.code === 'avatar_lion').owned, true);
    const admin = await adminToken();
    const ref = await call('POST', `/admin/payments/${co.body.paymentId}/refund`, { token: admin, body: { reason: 'Accidental purchase' } });
    assert.equal(ref.status, 200);
    store = await call('GET', '/store', { token: p.token });
    assert.equal(store.body.items.find((i: any) => i.code === 'avatar_lion').owned, false);
  });
});

describe('developer marketplace & business portal', () => {
  test('developer uploads a build; admin approves; game goes live; revenue accrues', async () => {
    const dev = await register();
    const org = await call('POST', '/orgs', { token: dev.token, body: { kind: 'developer', name: 'Pixel Forge' } });
    assert.equal(org.status, 201);
    const tok = await login(dev.username, 'correct-horse-9');
    const g = await call('POST', '/dev/games', { token: tok, body: { title: 'Cube Hop', slug: 'cube-hop', category: 'arcade', rightsConfirmation: true } });
    assert.equal(g.status, 201);
    const zip = new AdmZip(); zip.addFile('index.html', Buffer.from('<html><body>hi</body></html>')); zip.addFile('game.js', Buffer.from('console.log(1)'));
    const boundary = '----bal';
    const payload = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="build"; filename="b.zip"\r\nContent-Type: application/zip\r\n\r\n`), zip.toBuffer(), Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const up = await call('POST', `/dev/games/${g.body.id}/builds?version=1.0.0`, { token: tok, body: payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } });
    assert.equal(up.status, 201, JSON.stringify(up.body)); assert.equal(up.body.entryUrl, '/builds/cube-hop/1.0.0/index.html');
    const evil = new AdmZip(); evil.addFile('index.html', Buffer.from('x')); evil.addFile('run.exe', Buffer.from('x'));
    const p2 = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="build"; filename="b.zip"\r\n\r\n`), evil.toBuffer(), Buffer.from(`\r\n--${boundary}--\r\n`)]);
    assert.equal((await call('POST', `/dev/games/${g.body.id}/builds?version=1.0.1`, { token: tok, body: p2, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } })).status, 400);
    const admin = await adminToken();
    const games = await call('GET', '/admin/games?status=in_review', { token: admin });
    const v = games.body.find((x: any) => x.slug === 'cube-hop').versions[0];
    assert.equal((await call('POST', `/admin/versions/${v.id}/review`, { token: admin, body: { decision: 'approve', notes: 'Looks good' } })).status, 200);
    const pub = await call('GET', '/games/cube-hop');
    assert.equal(pub.status, 200); assert.equal(pub.body.game.license_type, 'marketplace');
    await play(dev.token, g.body.id, 10, { seconds: 120 });
    const period = new Date().toISOString().slice(0, 7);
    const acc = await call('POST', '/admin/revenue/accrue', { token: admin, body: { period, adRevenueMinor: 100000, subscriptionPoolMinor: 50000 } });
    assert.ok(acc.body.rows >= 1);
    const rev = await call('GET', '/dev/revenue', { token: tok });
    assert.ok(Number(rev.body.summary.accrued) > 0);
  });
  test('business campaign: review, consent-based leads, safe CSV export', async () => {
    const biz = await register();
    await call('POST', '/orgs', { token: biz.token, body: { kind: 'business', name: 'Habesha Telecom' } });
    const tok = await login(biz.username, 'correct-horse-9');
    const noConsent = await call('POST', '/biz/campaigns', { token: tok, body: { name: 'Promo', kind: 'quiz_campaign', leadFields: ['email'] } });
    assert.equal(noConsent.status, 400);
    const c = await call('POST', '/biz/campaigns', { token: tok, body: { name: 'Data Bundle Quiz', kind: 'sponsored_challenge', leadFields: ['email', 'name'], consentText: 'I agree that Habesha Telecom may email me about data bundle offers.', branding: { brandName: 'Habesha Telecom', primaryColor: '#e11d48' } } });
    assert.equal(c.status, 201);
    await call('POST', `/biz/campaigns/${c.body.id}/submit`, { token: tok });
    const admin = await adminToken();
    assert.equal((await call('POST', `/admin/campaigns/${c.body.id}/review`, { token: admin, body: { decision: 'approve' } })).body.status, 'active');
    const player = await register();
    await call('GET', `/campaigns/${c.body.id}`, { token: player.token });
    assert.equal((await call('POST', `/campaigns/${c.body.id}/lead`, { token: player.token, body: { consent: true, fields: { email: 'p@x.com', name: '=HYPERLINK("evil")' } } })).status, 200);
    const csv = await call('GET', `/biz/campaigns/${c.body.id}/leads.csv`, { token: tok });
    assert.equal(csv.status, 200); assert.ok(String(csv.body).includes(`"'=HYPERLINK`), 'formula injection neutralised');
    const an = await call('GET', `/biz/campaigns/${c.body.id}/analytics`, { token: tok });
    assert.equal(an.body.totals.impressions, 1); assert.equal(an.body.totals.leads, 1);
    const teen = await register({ birthYear: new Date().getFullYear() - 15 });
    assert.equal((await call('POST', `/campaigns/${c.body.id}/lead`, { token: teen.token, body: { consent: true, fields: { email: 'k@x.com' } } })).status, 403);
  });
});

describe('admin & analytics', () => {
  test('admin endpoints require staff roles and are audited', async () => {
    const p = await register();
    assert.equal((await call('GET', '/admin/overview', { token: p.token })).status, 403);
    const admin = await adminToken();
    const ov = await call('GET', '/admin/overview', { token: admin });
    assert.equal(ov.status, 200); assert.ok(ov.body.users_total > 0);
    const an = await call('GET', '/admin/analytics?days=30', { token: admin });
    assert.equal(an.status, 200); assert.equal(an.body.activity.length, 30);
    await call('PATCH', `/admin/users/${p.user.id}`, { token: admin, body: { role: 'creator', reason: 'Approved creator application' } });
    const audit = await call('GET', '/admin/audit?action=admin.user_update', { token: admin });
    assert.ok(audit.body.length >= 1);
    const fraud = await call('GET', '/admin/fraud', { token: admin });
    assert.equal(fraud.status, 200);
  });
  test('white-label tenant gets its own branding, catalog and users', async () => {
    const admin = await adminToken();
    const ids = (await db(`SELECT id FROM games WHERE slug IN ('penalty-pro','hoop-shot')`)).map((r) => r.id);
    const t = await call('POST', '/admin/tenants', { token: admin, body: { slug: 'telco-play', name: 'Telco Play', domains: ['play.telco.example'], branding: { primaryColor: '#e11d48' }, gameIds: ids } });
    assert.equal(t.status, 201);
    const cat = await call('GET', '/games', { headers: { 'x-tenant': 'telco-play' } });
    assert.equal(cat.body.total, 2);
    const byHost = await call('GET', '/tenant', { headers: { host: 'play.telco.example' } });
    assert.equal(byHost.body.name, 'Telco Play');
    const u = await call('POST', '/auth/register', { headers: { 'x-tenant': 'telco-play' }, body: { email: 'same@t.local', username: 'telco_user', password: 'correct-horse-9', birthYear: 1990, acceptTerms: true } });
    assert.equal(u.status, 201);
  });
  test('client analytics accepts only whitelisted events', async () => {
    const ok = await call('POST', '/events', { body: { anonId: 'a1', events: [{ name: 'page_view', props: { path: '/' } }] } });
    assert.equal(ok.body.accepted, 1);
    const bad = await call('POST', '/events', { body: { events: [{ name: 'drop_table' }] } });
    assert.equal(bad.status, 400);
  });
});
