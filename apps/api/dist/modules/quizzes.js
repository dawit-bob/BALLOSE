import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { hasRole, requireUser } from '../lib/auth.js';
import { awardXp, bumpMissions, checkBadges } from '../lib/progression.js';
import { activity } from '../lib/audit.js';
import { screenText } from '../lib/social.js';
export const questionSchema = z.object({
    prompt: z.string().min(5).max(300),
    choices: z.array(z.string().min(1).max(120)).min(2).max(6),
    correctIndex: z.number().int().min(0).nullable(),
    explanation: z.string().max(500).optional(),
    timeLimitS: z.number().int().min(5).max(120).default(20),
});
const quizSchema = z.object({
    title: z.string().min(3).max(80),
    description: z.string().max(500).default(''),
    category: z.string().max(40).default('general'),
    language: z.string().max(10).default('en'),
    ageRating: z.enum(['E', 'E10', 'T']).default('E'),
    kind: z.enum(['quiz', 'poll', 'puzzle']).default('quiz'),
    questions: z.array(questionSchema).min(1).max(50),
});
const CREATOR_MIN_LEVEL = 5;
function canCreate(u, level) {
    return hasRole(u, ['creator', 'business']) || level >= CREATOR_MIN_LEVEL;
}
export async function writeQuestions(c, quizId, questions, kind) {
    await c.query('DELETE FROM quiz_questions WHERE quiz_id=$1', [quizId]);
    for (const [i, qq] of questions.entries()) {
        if (kind !== 'poll' && (qq.correctIndex === null || qq.correctIndex >= qq.choices.length))
            throw badRequest(`Question ${i + 1} needs a valid correct answer`);
        await c.query(`INSERT INTO quiz_questions (quiz_id, position, prompt, choices, correct_index, explanation, time_limit_s) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [quizId, i + 1, qq.prompt, JSON.stringify(qq.choices), kind === 'poll' ? null : qq.correctIndex, qq.explanation ?? null, qq.timeLimitS]);
    }
}
export default async function quizRoutes(app) {
    app.get('/quizzes', async (req) => {
        const f = parse(z.object({ category: z.string().optional(), q: z.string().max(60).optional() }), req.query);
        return q(`SELECT qz.id, qz.title, qz.description, qz.category, qz.language, qz.kind, qz.age_rating, qz.play_count, qz.ai_generated,
        u.username AS creator, u.display_name AS creator_name, (SELECT count(*) FROM quiz_questions qq WHERE qq.quiz_id=qz.id)::int AS questions
      FROM quizzes qz JOIN users u ON u.id=qz.creator_id
      WHERE qz.tenant_id=$1 AND qz.status='approved' AND ($2::text IS NULL OR qz.category=$2) AND ($3::text IS NULL OR qz.title ILIKE '%'||$3||'%')
      ORDER BY qz.play_count DESC, qz.created_at DESC LIMIT 60`, [req.tenantId, f.category ?? null, f.q ?? null]);
    });
    app.get('/quizzes/:id', async (req) => {
        const id = parse(uuid, req.params.id);
        const qz = await one(`SELECT qz.*, u.username AS creator FROM quizzes qz JOIN users u ON u.id=qz.creator_id WHERE qz.id=$1 AND qz.tenant_id=$2`, [id, req.tenantId]);
        if (!qz)
            throw notFound('Quiz');
        const owner = req.user && (req.user.id === qz.creator_id || hasRole(req.user, ['moderator']));
        if (qz.status !== 'approved' && !owner)
            throw notFound('Quiz');
        const questions = await q('SELECT id, position, prompt, choices, correct_index, explanation, time_limit_s FROM quiz_questions WHERE quiz_id=$1 ORDER BY position', [id]);
        // Never send answers to players
        return { ...qz, questions: owner ? questions : questions.map(({ correct_index, explanation, ...rest }) => rest) };
    });
    app.post('/quizzes/:id/attempts', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ answers: z.array(z.number().int().min(-1)).max(50), elapsedMs: z.number().int().min(0).optional() }), req.body);
        const qz = await one(`SELECT id, title, kind, status FROM quizzes WHERE id=$1 AND tenant_id=$2`, [id, req.tenantId]);
        if (!qz || qz.status !== 'approved')
            throw notFound('Quiz');
        const questions = await q('SELECT id, correct_index, explanation, choices, prompt FROM quiz_questions WHERE quiz_id=$1 ORDER BY position', [id]);
        if (b.answers.length !== questions.length)
            throw badRequest(`Expected ${questions.length} answers`);
        if (b.elapsedMs !== undefined && b.elapsedMs < questions.length * 800)
            throw badRequest('Answers submitted implausibly fast');
        const correct = questions.filter((qq, i) => qq.correct_index !== null && b.answers[i] === qq.correct_index).length;
        const total = questions.filter((qq) => qq.correct_index !== null).length;
        const pct = total ? Math.round((correct / total) * 100) : 100;
        const attempt = await one(`INSERT INTO quiz_attempts (quiz_id, user_id, correct, total, score) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [id, u.id, correct, total, pct]);
        await q('UPDATE quizzes SET play_count=play_count+1 WHERE id=$1', [id]);
        // First attempt per quiz earns XP (prevents answer-farming by replay)
        const prior = await one('SELECT count(*)::int AS n FROM quiz_attempts WHERE quiz_id=$1 AND user_id=$2', [id, u.id]);
        let xp = 0;
        if (prior?.n === 1)
            xp = await awardXp(u.id, 5 + correct * 3, 'quiz', id);
        if (correct)
            await bumpMissions(u.id, 'quiz_correct', correct);
        // Daily Arena trivia slot
        let daily = null;
        const ch = await one(`SELECT id, xp_reward, target_score, title FROM daily_challenges WHERE tenant_id=$1 AND day=current_date AND quiz_id=$2`, [req.tenantId, id]);
        if (ch) {
            const completed = pct >= (ch.target_score ?? 70);
            const prev = await one('SELECT completed FROM daily_results WHERE challenge_id=$1 AND user_id=$2', [ch.id, u.id]);
            await q(`INSERT INTO daily_results (challenge_id, user_id, best_score, completed) VALUES ($1,$2,$3,$4)
        ON CONFLICT (challenge_id, user_id) DO UPDATE SET best_score=GREATEST(daily_results.best_score, EXCLUDED.best_score), completed=daily_results.completed OR EXCLUDED.completed, updated_at=now()`, [ch.id, u.id, pct, completed]);
            let dxp = 0;
            if (completed && !prev?.completed) {
                dxp = await awardXp(u.id, ch.xp_reward, 'daily', ch.id);
                await bumpMissions(u.id, 'daily_completed');
                await activity(u.id, 'daily_complete', { title: ch.title });
            }
            daily = { completed, xpGained: dxp };
        }
        await checkBadges(u.id);
        return {
            attemptId: attempt.id, correct, total, scorePct: pct, xpGained: xp, daily,
            review: questions.map((qq, i) => ({ prompt: qq.prompt, choices: qq.choices, yourAnswer: b.answers[i], correctIndex: qq.correct_index, explanation: qq.explanation })),
        };
    });
    // ── Creator Arena ──
    app.get('/me/quizzes', async (req) => {
        const u = requireUser(req);
        return q(`SELECT qz.id, qz.title, qz.status, qz.kind, qz.play_count, qz.review_notes, qz.created_at,
        (SELECT count(*) FROM quiz_attempts a WHERE a.quiz_id=qz.id)::int AS attempts,
        (SELECT count(DISTINCT user_id) FROM quiz_attempts a WHERE a.quiz_id=qz.id)::int AS unique_players,
        (SELECT round(avg(score)) FROM quiz_attempts a WHERE a.quiz_id=qz.id)::int AS avg_score
      FROM quizzes qz WHERE qz.creator_id=$1 ORDER BY qz.created_at DESC`, [u.id]);
    });
    app.post('/quizzes', async (req, reply) => {
        const u = requireUser(req);
        const me = await one('SELECT level FROM users WHERE id=$1', [u.id]);
        if (!canCreate(u, me.level))
            throw forbidden(`Creator Arena unlocks at level ${CREATOR_MIN_LEVEL}`);
        const b = parse(quizSchema, req.body);
        for (const t of [b.title, b.description, ...b.questions.flatMap((x) => [x.prompt, ...x.choices])]) {
            if (screenText(t).flagged)
                throw badRequest('Quiz contains language or contact details that are not allowed');
        }
        const id = await tx(async (c) => {
            const { rows: [qz] } = await c.query(`INSERT INTO quizzes (tenant_id, creator_id, title, description, category, language, age_rating, kind) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [req.tenantId, u.id, b.title, b.description, b.category, b.language, b.ageRating, b.kind]);
            await writeQuestions(c, qz.id, b.questions, b.kind);
            return qz.id;
        });
        reply.status(201);
        return { id, status: 'draft' };
    });
    app.put('/quizzes/:id', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const b = parse(quizSchema, req.body);
        const qz = await one('SELECT creator_id, status FROM quizzes WHERE id=$1', [id]);
        if (!qz || qz.creator_id !== u.id)
            throw notFound('Quiz');
        if (qz.status === 'pending')
            throw conflict('Quiz is under review');
        await tx(async (c) => {
            // Editing an approved quiz sends it back to review
            await c.query(`UPDATE quizzes SET title=$2, description=$3, category=$4, language=$5, age_rating=$6, kind=$7, status='draft' WHERE id=$1`, [id, b.title, b.description, b.category, b.language, b.ageRating, b.kind]);
            await writeQuestions(c, id, b.questions, b.kind);
        });
        return { id, status: 'draft' };
    });
    app.post('/quizzes/:id/submit', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const r = await q(`UPDATE quizzes SET status='pending' WHERE id=$1 AND creator_id=$2 AND status IN ('draft','rejected') RETURNING id`, [id, u.id]);
        if (!r.length)
            throw notFound('Draft quiz');
        return { status: 'pending' };
    });
    app.delete('/quizzes/:id', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const used = await one('SELECT 1 FROM live_shows WHERE quiz_id=$1 UNION SELECT 1 FROM daily_challenges WHERE quiz_id=$1 LIMIT 1', [id]);
        if (used)
            throw conflict('This quiz is used by a show or challenge and cannot be deleted');
        const r = await q('DELETE FROM quizzes WHERE id=$1 AND creator_id=$2 RETURNING id', [id, u.id]);
        if (!r.length)
            throw notFound('Quiz');
        await checkBadges(u.id);
        return { ok: true };
    });
}
//# sourceMappingURL=quizzes.js.map