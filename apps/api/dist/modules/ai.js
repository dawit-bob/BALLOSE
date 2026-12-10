import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { forbidden, notFound, parse } from '../lib/http.js';
import { hasRole, requireUser } from '../lib/auth.js';
import { generateTrivia, hostLine } from '../lib/ai.js';
import { writeQuestions } from './quizzes.js';
import { recommendFor, trendingGames } from './games.js';
export default async function aiRoutes(app) {
    /** AI trivia generation → always lands as a quiz pending human review. */
    app.post('/ai/trivia', { config: { rateLimit: { max: 10, timeWindow: '1 hour' } } }, async (req, reply) => {
        const u = requireUser(req);
        const me = await one('SELECT level FROM users WHERE id=$1', [u.id]);
        if (!hasRole(u, ['creator', 'business', 'moderator']) && me.level < 5)
            throw forbidden('AI trivia unlocks at level 5');
        const b = parse(z.object({
            topic: z.string().min(2).max(100), count: z.number().int().min(3).max(20).default(10),
            ageRating: z.enum(['E', 'E10', 'T']).default('E'), language: z.string().max(10).default('en'),
        }), req.body);
        const gen = await generateTrivia(b.topic, b.count, b.ageRating, b.language);
        const log = await one(`INSERT INTO ai_generations (user_id, kind, input, output, provider, status, safety) VALUES ($1,'trivia',$2,$3,$4,'pending_review',$5) RETURNING id`, [u.id, JSON.stringify(b), JSON.stringify(gen.questions), gen.provider, JSON.stringify({ rejectedByValidator: gen.rejected })]);
        const quizId = await tx(async (c) => {
            const { rows: [qz] } = await c.query(`INSERT INTO quizzes (tenant_id, creator_id, title, description, category, language, age_rating, kind, status, ai_generated)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'quiz','draft',true) RETURNING id`, [req.tenantId, u.id, `${b.topic} Trivia`.slice(0, 80), `AI-assisted quiz about ${b.topic}. Reviewed by a human before publishing.`, 'general', b.language, b.ageRating]);
            await writeQuestions(c, qz.id, gen.questions.map((x) => ({ ...x, timeLimitS: 20 })), 'quiz');
            return qz.id;
        });
        reply.status(201);
        return { quizId, generationId: log.id, provider: gen.provider, questions: gen.questions, note: 'Saved as a draft. Edit if needed, then submit for review.' };
    });
    /** Personal AI Entertainer: "I have 5 minutes — what should I play?" */
    app.get('/ai/suggest', async (req) => {
        const f = parse(z.object({ minutes: z.coerce.number().int().min(1).max(120).default(5) }), req.query);
        const suggestions = [];
        if (req.user) {
            const daily = await q(`SELECT c.id, c.title, c.kind, c.xp_reward, g.slug FROM daily_challenges c LEFT JOIN games g ON g.id=c.game_id
        LEFT JOIN daily_results r ON r.challenge_id=c.id AND r.user_id=$2
        WHERE c.tenant_id=$1 AND c.day=current_date AND (r.completed IS NULL OR NOT r.completed) AND (c.opens_at IS NULL OR c.opens_at <= now()) AND (c.closes_at IS NULL OR c.closes_at > now())
        ORDER BY c.xp_reward DESC LIMIT 2`, [req.tenantId, req.user.id]);
            for (const d of daily)
                suggestions.push({ kind: 'daily', title: d.title, reason: `Finish it for +${d.xp_reward} XP and keep your streak alive`, link: d.slug ? `/play/${d.slug}?daily=${d.id}` : '/arena' });
            const battles = await q(`SELECT b.id, g.title FROM battles b JOIN games g ON g.id=b.game_id WHERE b.status IN ('pending','active')
        AND ((b.challenger_id=$1 AND b.challenger_score IS NULL) OR (b.opponent_id=$1 AND b.opponent_score IS NULL)) LIMIT 1`, [req.user.id]);
            for (const bt of battles)
                suggestions.push({ kind: 'battle', title: `Your turn in ${bt.title}`, reason: 'A friend is waiting on you', link: `/battles/${bt.id}` });
            const recs = await recommendFor(req, req.user.id, 3);
            for (const g of recs)
                suggestions.push({ kind: 'game', title: g.title, reason: `Because you enjoy ${g.category} games`, link: `/play/${g.slug}` });
        }
        else {
            const t = await trendingGames(req, 3);
            for (const g of t)
                suggestions.push({ kind: 'game', title: g.title, reason: 'Trending right now', link: `/play/${g.slug}` });
        }
        const show = await one(`SELECT id, title, scheduled_at FROM live_shows WHERE tenant_id=$1 AND status IN ('scheduled','live') AND scheduled_at < now() + make_interval(mins => $2) ORDER BY scheduled_at LIMIT 1`, [req.tenantId, f.minutes + 10]);
        if (show)
            suggestions.unshift({ kind: 'show', title: show.title, reason: 'A live game show starts soon', link: `/shows/${show.id}` });
        const intro = f.minutes <= 5 ? 'Got five minutes? Here\'s a quick hit of fun:' : `Here's a plan for your next ${f.minutes} minutes:`;
        return { intro, suggestions: suggestions.slice(0, f.minutes <= 5 ? 3 : 5) };
    });
    app.get('/ai/explain/:slug', async (req) => {
        const g = await one(`SELECT title, instructions FROM games WHERE slug=$1 AND status='published'`, [req.params.slug]);
        if (!g)
            throw notFound('Game');
        return { host: 'Nova', text: await hostLine('explain', { instructions: g.instructions || `Play ${g.title} and beat your best score!` }) };
    });
}
//# sourceMappingURL=ai.js.map