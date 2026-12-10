import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, pagination, parse, uuid } from '../lib/http.js';
import { requireRole } from '../lib/auth.js';
import { audit, notify } from '../lib/audit.js';
import { config } from '../config.js';
import { checkBadges } from '../lib/progression.js';
async function staff(req, role = 'moderator') {
    const u = requireRole(req, role);
    if (config.isProd || process.env.ENFORCE_STAFF_MFA === 'true') {
        const r = await one('SELECT mfa_enabled FROM users WHERE id=$1', [u.id]);
        if (!r?.mfa_enabled)
            throw forbidden('Enable two-factor authentication to use admin tools');
    }
    return u;
}
export default async function adminRoutes(app) {
    // ── Overview ──
    app.get('/admin/overview', async (req) => {
        await staff(req);
        const t = req.tenantId;
        const k = await one(`SELECT
      (SELECT count(DISTINCT user_id) FROM play_sessions WHERE tenant_id=$1 AND started_at > now() - interval '1 day')::int AS dau,
      (SELECT count(DISTINCT user_id) FROM play_sessions WHERE tenant_id=$1 AND started_at > now() - interval '30 days')::int AS mau,
      (SELECT count(*) FROM users WHERE tenant_id=$1)::int AS users_total,
      (SELECT count(*) FROM users WHERE tenant_id=$1 AND created_at > now() - interval '1 day')::int AS signups_today,
      (SELECT count(*) FROM play_sessions WHERE tenant_id=$1 AND started_at > now() - interval '1 day')::int AS sessions_today,
      (SELECT count(*) FROM users WHERE tenant_id=$1 AND is_premium)::int AS premium_users,
      (SELECT coalesce(sum(amount_minor - refunded_minor),0) FROM payments WHERE status IN ('succeeded','partially_refunded') AND created_at > now() - interval '30 days')::bigint AS revenue_30d_minor,
      (SELECT count(*) FROM reports WHERE status='open')::int AS open_reports,
      (SELECT count(*) FROM play_sessions WHERE tenant_id=$1 AND status='flagged')::int AS flagged_sessions,
      (SELECT count(*) FROM game_versions WHERE status='in_review')::int AS games_in_review,
      (SELECT count(*) FROM quizzes WHERE tenant_id=$1 AND status='pending')::int AS quizzes_in_review,
      (SELECT count(*) FROM campaigns WHERE tenant_id=$1 AND status='pending_review')::int AS campaigns_in_review,
      (SELECT count(*) FROM disputes WHERE status='open')::int AS open_disputes,
      (SELECT count(*) FROM support_tickets WHERE status='open')::int AS open_tickets`, [t]);
        return k;
    });
    // ── Users ──
    app.get('/admin/users', async (req) => {
        await staff(req);
        const f = parse(pagination.extend({ q: z.string().max(80).optional(), role: z.string().optional(), status: z.string().optional() }), req.query);
        return q(`SELECT id, email, username, display_name, role, status, is_minor, is_premium, level, xp, country, created_at, last_seen_at, mfa_enabled
      FROM users WHERE tenant_id=$1 AND ($2::text IS NULL OR username ILIKE '%'||$2||'%' OR email ILIKE '%'||$2||'%')
      AND ($3::text IS NULL OR role=$3) AND ($4::text IS NULL OR status=$4) ORDER BY created_at DESC LIMIT $5 OFFSET $6`, [req.tenantId, f.q ?? null, f.role ?? null, f.status ?? null, f.limit, f.offset]);
    });
    app.patch('/admin/users/:id', async (req) => {
        const actor = await staff(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ role: z.enum(['player', 'creator', 'developer', 'business', 'moderator', 'admin', 'superadmin']).optional(), status: z.enum(['active', 'suspended']).optional(), parentalConsent: z.boolean().optional(), reason: z.string().min(3) }), req.body);
        if (b.role) {
            // Granting staff roles needs admin; superadmin only by superadmin
            if (['moderator', 'admin'].includes(b.role))
                requireRole(req, 'admin');
            if (b.role === 'superadmin' && actor.role !== 'superadmin')
                throw forbidden();
        }
        if (b.status && b.status === 'suspended' && id === actor.id)
            throw badRequest('You cannot suspend yourself');
        const target = await one('SELECT role FROM users WHERE id=$1 AND tenant_id=$2', [id, req.tenantId]);
        if (!target)
            throw notFound('User');
        if (target.role === 'superadmin' && actor.role !== 'superadmin')
            throw forbidden();
        if (b.role)
            await q('UPDATE users SET role=$2 WHERE id=$1', [id, b.role]);
        if (b.status) {
            await q('UPDATE users SET status=$2 WHERE id=$1', [id, b.status]);
            if (b.status === 'suspended')
                await q('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [id]);
        }
        if (b.parentalConsent !== undefined)
            await q('UPDATE users SET parental_consent_at=$2 WHERE id=$1', [id, b.parentalConsent ? new Date() : null]);
        await audit(req, 'admin.user_update', 'user', id, b);
        return { ok: true };
    });
    // ── Games & versions ──
    app.get('/admin/games', async (req) => {
        await staff(req);
        const f = parse(z.object({ status: z.string().optional() }), req.query);
        return q(`SELECT g.id, g.slug, g.title, g.status, g.category, g.featured, g.license_type, g.license_ref, g.developer_name, g.play_count, g.rating_avg, g.age_rating, g.created_at,
        (SELECT json_agg(v ORDER BY v.submitted_at DESC) FROM (SELECT id, version, entry_url, status, changelog, submitted_at FROM game_versions WHERE game_id=g.id) v) AS versions
      FROM games g WHERE ($1::text IS NULL OR g.status=$1) ORDER BY g.created_at DESC LIMIT 300`, [f.status ?? null]);
    });
    app.post('/admin/games', async (req, reply) => {
        await staff(req, 'admin');
        const b = parse(z.object({
            slug: z.string().regex(/^[a-z0-9-]+$/), title: z.string().min(2), shortDescription: z.string().default(''), description: z.string().default(''), instructions: z.string().default(''),
            category: z.string(), tags: z.array(z.string()).default([]), entryUrl: z.string().min(1), coverUrl: z.string().optional(),
            licenseType: z.enum(['original', 'licensed']), licenseRef: z.string().optional(), developerName: z.string().default('Ballose Studio'),
            ageRating: z.enum(['E', 'E10', 'T', 'M']).default('E'), difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
            scoreDirection: z.enum(['asc', 'desc']).default('desc'), maxScorePerSecond: z.number().positive().default(1000), publish: z.boolean().default(false),
        }), req.body);
        if (b.licenseType === 'licensed' && !b.licenseRef)
            throw badRequest('Licensed games need the licence/contract reference');
        const g = await one(`INSERT INTO games (slug, title, short_description, description, instructions, category, tags, entry_url, cover_url, license_type, license_ref, developer_name, age_rating, difficulty, score_direction, max_score_per_second, status, published_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id, slug, status`, [b.slug, b.title, b.shortDescription, b.description, b.instructions, b.category, b.tags, b.entryUrl, b.coverUrl ?? null, b.licenseType, b.licenseRef ?? null, b.developerName,
            b.ageRating, b.difficulty, b.scoreDirection, b.maxScorePerSecond, b.publish ? 'published' : 'draft', b.publish ? new Date() : null]);
        await audit(req, 'admin.game_create', 'game', g.id, { slug: b.slug, license: b.licenseType, ref: b.licenseRef });
        reply.status(201);
        return g;
    });
    app.patch('/admin/games/:id', async (req) => {
        await staff(req, 'admin');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ featured: z.boolean().optional(), status: z.enum(['draft', 'published', 'archived', 'rejected']).optional(), ageRating: z.enum(['E', 'E10', 'T', 'M']).optional(), maxScorePerSecond: z.number().positive().optional(), minSessionMs: z.number().int().min(0).optional() }), req.body);
        const g = await one('SELECT license_type, license_ref FROM games WHERE id=$1', [id]);
        if (!g)
            throw notFound('Game');
        if (b.status === 'published' && g.license_type === 'licensed' && !g.license_ref)
            throw badRequest('Cannot publish a licensed game without a licence reference');
        const sets = [];
        const vals = [id];
        const add = (c, v) => { vals.push(v); sets.push(`${c}=$${vals.length}`); };
        if (b.featured !== undefined)
            add('featured', b.featured);
        if (b.status) {
            add('status', b.status);
            if (b.status === 'published')
                sets.push('published_at=coalesce(published_at, now())');
        }
        if (b.ageRating)
            add('age_rating', b.ageRating);
        if (b.maxScorePerSecond)
            add('max_score_per_second', b.maxScorePerSecond);
        if (b.minSessionMs !== undefined)
            add('min_session_ms', b.minSessionMs);
        if (sets.length)
            await q(`UPDATE games SET ${sets.join(', ')} WHERE id=$1`, vals);
        await audit(req, 'admin.game_update', 'game', id, b);
        return { ok: true };
    });
    app.post('/admin/versions/:id/review', async (req) => {
        const actor = await staff(req, 'admin');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ decision: z.enum(['approve', 'reject']), notes: z.string().max(2000).default(''), ageRating: z.enum(['E', 'E10', 'T', 'M']).optional() }), req.body);
        const v = await one(`SELECT v.*, g.developer_org_id, g.title FROM game_versions v JOIN games g ON g.id=v.game_id WHERE v.id=$1`, [id]);
        if (!v || v.status !== 'in_review')
            throw notFound('Version in review');
        await tx(async (c) => {
            if (b.decision === 'approve') {
                await c.query(`UPDATE game_versions SET status='superseded' WHERE game_id=$1 AND status='live'`, [v.game_id]);
                await c.query(`UPDATE game_versions SET status='live', reviewed_by=$2, reviewed_at=now(), review_notes=$3 WHERE id=$1`, [id, actor.id, b.notes]);
                await c.query(`UPDATE games SET entry_url=$2, status='published', published_at=coalesce(published_at, now()) ${b.ageRating ? ', age_rating=$3' : ''} WHERE id=$1`, b.ageRating ? [v.game_id, v.entry_url, b.ageRating] : [v.game_id, v.entry_url]);
            }
            else {
                await c.query(`UPDATE game_versions SET status='rejected', reviewed_by=$2, reviewed_at=now(), review_notes=$3 WHERE id=$1`, [id, actor.id, b.notes]);
                await c.query(`UPDATE games SET status='rejected' WHERE id=$1 AND status='in_review'`, [v.game_id]);
            }
        });
        if (v.submitted_by)
            await notify(v.submitted_by, 'game_review', { game: v.title, version: v.version, decision: b.decision, notes: b.notes });
        await audit(req, `admin.version_${b.decision}`, 'game_version', id, { notes: b.notes });
        return { ok: true };
    });
    // ── Content moderation: quizzes ──
    app.get('/admin/quizzes', async (req) => {
        await staff(req);
        const f = parse(z.object({ status: z.string().default('pending') }), req.query);
        return q(`SELECT qz.id, qz.title, qz.description, qz.status, qz.kind, qz.age_rating, qz.ai_generated, qz.created_at, u.username AS creator,
        (SELECT json_agg(x ORDER BY x.position) FROM (SELECT position, prompt, choices, correct_index, explanation FROM quiz_questions WHERE quiz_id=qz.id) x) AS questions
      FROM quizzes qz JOIN users u ON u.id=qz.creator_id WHERE qz.tenant_id=$1 AND qz.status=$2 ORDER BY qz.created_at LIMIT 100`, [req.tenantId, f.status]);
    });
    app.post('/admin/quizzes/:id/review', async (req) => {
        await staff(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ decision: z.enum(['approve', 'reject']), notes: z.string().max(1000).default(''), ageRating: z.enum(['E', 'E10', 'T']).optional() }), req.body);
        const qz = await one(`UPDATE quizzes SET status=$2, review_notes=$3 ${b.ageRating ? ', age_rating=$4' : ''} WHERE id=$1 AND status='pending' RETURNING creator_id, title, ai_generated`, b.ageRating ? [id, b.decision === 'approve' ? 'approved' : 'rejected', b.notes, b.ageRating] : [id, b.decision === 'approve' ? 'approved' : 'rejected', b.notes]);
        if (!qz)
            throw notFound('Pending quiz');
        if (qz.ai_generated)
            await q(`UPDATE ai_generations SET status=$2 WHERE kind='trivia' AND user_id=$1 AND status='pending_review'`, [qz.creator_id, b.decision === 'approve' ? 'approved' : 'rejected']);
        await notify(qz.creator_id, 'quiz_review', { quizId: id, title: qz.title, decision: b.decision, notes: b.notes });
        if (b.decision === 'approve')
            await checkBadges(qz.creator_id);
        await audit(req, `admin.quiz_${b.decision}`, 'quiz', id, { notes: b.notes });
        return { ok: true };
    });
    // ── Campaign review ──
    app.get('/admin/campaigns', async (req) => {
        await staff(req);
        const f = parse(z.object({ status: z.string().optional() }), req.query);
        return q(`SELECT c.*, o.name AS org_name, o.verified FROM campaigns c JOIN organizations o ON o.id=c.org_id WHERE c.tenant_id=$1 AND ($2::text IS NULL OR c.status=$2) ORDER BY c.created_at DESC LIMIT 200`, [req.tenantId, f.status ?? null]);
    });
    app.post('/admin/campaigns/:id/review', async (req) => {
        await staff(req, 'admin');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ decision: z.enum(['approve', 'reject']), notes: z.string().max(1000).default('') }), req.body);
        const c = await one(`UPDATE campaigns SET status = CASE WHEN $2='reject' THEN 'rejected' WHEN starts_at IS NOT NULL AND starts_at > now() THEN 'scheduled' ELSE 'active' END, review_notes=$3
      WHERE id=$1 AND status='pending_review' RETURNING status, created_by, name`, [id, b.decision, b.notes]);
        if (!c)
            throw notFound('Campaign in review');
        await notify(c.created_by, 'campaign_review', { campaignId: id, name: c.name, status: c.status, notes: b.notes });
        await audit(req, `admin.campaign_${b.decision}`, 'campaign', id, { notes: b.notes });
        return { status: c.status };
    });
    // ── Reports ──
    app.get('/admin/reports', async (req) => {
        await staff(req);
        const f = parse(z.object({ status: z.string().default('open') }), req.query);
        // child_safety reports surface first
        return q(`SELECT r.*, u.username AS reporter FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status=$1
      ORDER BY (r.reason='child_safety') DESC, r.created_at LIMIT 200`, [f.status]);
    });
    app.post('/admin/reports/:id/resolve', async (req) => {
        const actor = await staff(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ action: z.enum(['dismiss', 'hide_content', 'suspend_user', 'warn_user']), notes: z.string().min(3).max(2000) }), req.body);
        const r = await one(`SELECT * FROM reports WHERE id=$1 AND status='open'`, [id]);
        if (!r)
            throw notFound('Open report');
        await tx(async (c) => {
            if (b.action === 'hide_content') {
                if (r.target_type === 'review') {
                    const [uid, gid] = String(r.target_id).split(':');
                    await c.query(`UPDATE game_ratings SET status='hidden' WHERE user_id=$1 AND game_id=$2`, [uid, gid]);
                }
                if (r.target_type === 'quiz')
                    await c.query(`UPDATE quizzes SET status='rejected', review_notes=$2 WHERE id=$1`, [r.target_id, b.notes]);
                if (r.target_type === 'message')
                    await c.query(`UPDATE messages SET body='[removed by moderator]', flagged=true WHERE id=$1`, [r.target_id]);
                if (r.target_type === 'game')
                    await c.query(`UPDATE games SET status='archived' WHERE id=$1`, [r.target_id]);
            }
            if (b.action === 'suspend_user' || b.action === 'warn_user') {
                const uid = r.target_type === 'user' ? r.target_id : null;
                if (!uid)
                    throw badRequest('Report target is not a user');
                if (b.action === 'suspend_user') {
                    await c.query(`UPDATE users SET status='suspended' WHERE id=$1`, [uid]);
                    await c.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [uid]);
                }
                else
                    await notify(uid, 'moderation_warning', { notes: b.notes }, c);
            }
            await c.query(`UPDATE reports SET status=$2, resolved_by=$3, resolution=$4, resolved_at=now() WHERE id=$1`, [id, b.action === 'dismiss' ? 'dismissed' : 'actioned', actor.id, `${b.action}: ${b.notes}`]);
        });
        await audit(req, 'admin.report_resolve', 'report', id, b);
        return { ok: true };
    });
    // ── Fraud / anti-cheat queue ──
    app.get('/admin/fraud', async (req) => {
        await staff(req);
        return q(`SELECT s.id, s.score, s.client_ms, s.flag_reason, s.started_at, s.ended_at, s.context, u.username, g.title AS game, g.max_score_per_second,
        (SELECT count(*) FROM play_sessions x WHERE x.user_id=s.user_id AND x.status='flagged')::int AS user_flag_count
      FROM play_sessions s JOIN games g ON g.id=s.game_id LEFT JOIN users u ON u.id=s.user_id
      WHERE s.tenant_id=$1 AND s.status='flagged' ORDER BY s.ended_at DESC LIMIT 200`, [req.tenantId]);
    });
    app.post('/admin/sessions/:id/review', async (req) => {
        await staff(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ decision: z.enum(['valid', 'rejected']), notes: z.string().max(500).default('') }), req.body);
        const r = await q(`UPDATE play_sessions SET status=$2, flag_reason = coalesce(flag_reason,'') || ' | reviewed: ' || $3 WHERE id=$1 AND status='flagged' RETURNING id`, [id, b.decision, b.notes]);
        if (!r.length)
            throw notFound('Flagged session');
        await audit(req, 'admin.session_review', 'session', id, b);
        return { ok: true };
    });
    app.get('/admin/disputes', async (req) => {
        await staff(req);
        return q(`SELECT d.*, u.username, t.title AS tournament FROM disputes d JOIN users u ON u.id=d.user_id LEFT JOIN tournaments t ON t.id=d.tournament_id WHERE d.status='open' ORDER BY d.created_at`);
    });
    app.post('/admin/disputes/:id/resolve', async (req) => {
        const actor = await staff(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ decision: z.enum(['upheld', 'rejected']), resolution: z.string().min(3) }), req.body);
        const d = await one(`UPDATE disputes SET status=$2, resolution=$3, resolved_by=$4 WHERE id=$1 AND status='open' RETURNING user_id`, [id, b.decision, b.resolution, actor.id]);
        if (!d)
            throw notFound('Open dispute');
        await notify(d.user_id, 'dispute_resolved', { disputeId: id, decision: b.decision, resolution: b.resolution });
        await audit(req, 'admin.dispute_resolve', 'dispute', id, b);
        return { ok: true };
    });
    // ── Organizations, licensing, revenue share ──
    app.get('/admin/orgs', async (req) => {
        await staff(req, 'admin');
        return q(`SELECT o.*, u.username AS owner, (SELECT count(*) FROM games g WHERE g.developer_org_id=o.id)::int AS games FROM organizations o JOIN users u ON u.id=o.created_by WHERE o.tenant_id=$1 ORDER BY o.created_at DESC`, [req.tenantId]);
    });
    app.patch('/admin/orgs/:id', async (req) => {
        await staff(req, 'admin');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ verified: z.boolean().optional(), revenueSharePct: z.number().min(0).max(100).optional() }), req.body);
        await q(`UPDATE organizations SET verified=coalesce($2, verified), revenue_share_pct=coalesce($3, revenue_share_pct) WHERE id=$1`, [id, b.verified ?? null, b.revenueSharePct ?? null]);
        await audit(req, 'admin.org_update', 'organization', id, b);
        return { ok: true };
    });
    app.post('/admin/agreements', async (req, reply) => {
        await staff(req, 'admin');
        const b = parse(z.object({ orgId: uuid, gameId: uuid.optional(), kind: z.enum(['revenue_share', 'flat_license', 'exclusive', 'non_exclusive']), terms: z.record(z.string(), z.unknown()).default({}), documentUrl: z.string().url().optional(), startsAt: z.string(), endsAt: z.string().optional(), status: z.enum(['proposed', 'signed']).default('proposed') }), req.body);
        const a = await one(`INSERT INTO licensing_agreements (org_id, game_id, kind, terms, document_url, starts_at, ends_at, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [b.orgId, b.gameId ?? null, b.kind, JSON.stringify(b.terms), b.documentUrl ?? null, b.startsAt, b.endsAt ?? null, b.status]);
        await audit(req, 'admin.agreement_create', 'agreement', a.id, b);
        reply.status(201);
        return a;
    });
    /**
     * Monthly revenue-share accrual. Ad revenue and a subscription pool are split across marketplace games by
     * share of valid play time in the period, then each developer's contractual share is applied.
     */
    app.post('/admin/revenue/accrue', async (req) => {
        await staff(req, 'admin');
        const b = parse(z.object({ period: z.string().regex(/^\d{4}-\d{2}$/), adRevenueMinor: z.number().int().min(0), subscriptionPoolMinor: z.number().int().min(0), currency: z.string().length(3).default('USD') }), req.body);
        const start = `${b.period}-01`;
        const playtime = await q(`SELECT g.id AS game_id, g.developer_org_id AS org_id, o.revenue_share_pct,
        sum(extract(epoch FROM s.ended_at - s.started_at)) AS seconds
      FROM play_sessions s JOIN games g ON g.id=s.game_id JOIN organizations o ON o.id=g.developer_org_id
      WHERE s.status='valid' AND s.started_at >= $1::date AND s.started_at < ($1::date + interval '1 month') AND g.license_type='marketplace'
      GROUP BY g.id, o.revenue_share_pct`, [start]);
        const totalAll = await one(`SELECT coalesce(sum(extract(epoch FROM ended_at - started_at)),0) AS s FROM play_sessions WHERE status='valid' AND started_at >= $1::date AND started_at < ($1::date + interval '1 month')`, [start]);
        const total = Number(totalAll?.s ?? 0);
        if (!total)
            return { period: b.period, rows: 0 };
        let rows = 0;
        for (const p of playtime) {
            const share = Number(p.seconds) / total;
            for (const [source, pool] of [['ads', b.adRevenueMinor], ['subscription_pool', b.subscriptionPoolMinor]]) {
                const gross = Math.floor(pool * share);
                if (!gross)
                    continue;
                await q(`INSERT INTO revenue_ledger (org_id, game_id, period, source, gross_minor, share_pct, developer_minor, currency) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (org_id, game_id, period, source) DO UPDATE SET gross_minor=EXCLUDED.gross_minor, share_pct=EXCLUDED.share_pct, developer_minor=EXCLUDED.developer_minor
          WHERE revenue_ledger.status='accrued'`, [p.org_id, p.game_id, b.period, source, gross, p.revenue_share_pct, Math.floor(gross * Number(p.revenue_share_pct) / 100), b.currency]);
                rows++;
            }
        }
        await audit(req, 'admin.revenue_accrue', 'revenue', b.period, b);
        return { period: b.period, rows };
    });
    app.get('/admin/revenue', async (req) => {
        await staff(req, 'admin');
        return q(`SELECT r.*, o.name AS org, g.title AS game FROM revenue_ledger r JOIN organizations o ON o.id=r.org_id LEFT JOIN games g ON g.id=r.game_id ORDER BY r.period DESC, o.name LIMIT 500`);
    });
    app.post('/admin/revenue/:id/status', async (req) => {
        await staff(req, 'admin');
        const { id } = parse(z.object({ id: z.coerce.number().int() }), req.params);
        const { status } = parse(z.object({ status: z.enum(['approved', 'paid']) }), req.body);
        const r = await q(`UPDATE revenue_ledger SET status=$2 WHERE id=$1 AND (($2='approved' AND status='accrued') OR ($2='paid' AND status='approved')) RETURNING id`, [id, status]);
        if (!r.length)
            throw conflict('Invalid status transition');
        await audit(req, 'admin.revenue_status', 'revenue', String(id), { status });
        return { ok: true };
    });
    app.post('/admin/invoices', async (req, reply) => {
        await staff(req, 'admin');
        const b = parse(z.object({ orgId: uuid, currency: z.string().length(3), lines: z.array(z.object({ description: z.string(), quantity: z.number().positive(), unitMinor: z.number().int() })).min(1), dueDays: z.number().int().min(0).default(14) }), req.body);
        const total = Math.round(b.lines.reduce((s, l) => s + l.quantity * l.unitMinor, 0));
        const seq = await one(`SELECT count(*)::int + 1 AS n FROM invoices WHERE created_at >= date_trunc('year', now())`);
        const number = `BAL-${new Date().getFullYear()}-${String(seq?.n ?? 1).padStart(5, '0')}`;
        const inv = await one(`INSERT INTO invoices (number, org_id, currency, lines, total_minor, due_at) VALUES ($1,$2,$3,$4,$5, now() + make_interval(days => $6)) RETURNING id, number, total_minor`, [number, b.orgId, b.currency.toUpperCase(), JSON.stringify(b.lines), total, b.dueDays]);
        await audit(req, 'admin.invoice_create', 'invoice', inv.id, { number, total });
        reply.status(201);
        return inv;
    });
    app.get('/admin/payments', async (req) => {
        await staff(req, 'admin');
        return q(`SELECT p.*, u.username, o.name AS org FROM payments p LEFT JOIN users u ON u.id=p.user_id LEFT JOIN organizations o ON o.id=p.org_id ORDER BY p.created_at DESC LIMIT 300`);
    });
    // ── White-label tenants ──
    app.get('/admin/tenants', async (req) => {
        await staff(req, 'superadmin');
        return q(`SELECT t.*, o.name AS owner_org, (SELECT count(*) FROM users u WHERE u.tenant_id=t.id)::int AS users FROM tenants t LEFT JOIN organizations o ON o.id=t.owner_org_id ORDER BY t.created_at`);
    });
    app.post('/admin/tenants', async (req, reply) => {
        await staff(req, 'superadmin');
        const b = parse(z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), name: z.string(), domains: z.array(z.string()).default([]), ownerOrgId: uuid.optional(), planCode: z.string().optional(), branding: z.record(z.string(), z.unknown()).default({}), gameIds: z.array(uuid).nullable().default(null) }), req.body);
        const t = await one(`INSERT INTO tenants (slug, name, domains, owner_org_id, plan_code, branding, game_ids) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, slug`, [b.slug, b.name, b.domains, b.ownerOrgId ?? null, b.planCode ?? null, JSON.stringify(b.branding), b.gameIds]);
        await audit(req, 'admin.tenant_create', 'tenant', t.id, b);
        reply.status(201);
        return t;
    });
    app.patch('/admin/tenants/:id', async (req) => {
        await staff(req, 'superadmin');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ status: z.enum(['active', 'suspended', 'trial']).optional(), domains: z.array(z.string()).optional(), planCode: z.string().optional() }), req.body);
        await q(`UPDATE tenants SET status=coalesce($2,status), domains=coalesce($3,domains), plan_code=coalesce($4,plan_code) WHERE id=$1`, [id, b.status ?? null, b.domains ?? null, b.planCode ?? null]);
        await audit(req, 'admin.tenant_update', 'tenant', id, b);
        return { ok: true };
    });
    // ── Ads, events, progression content, settings ──
    app.get('/admin/ads', async (req) => { await staff(req, 'admin'); return q('SELECT * FROM ad_placements WHERE tenant_id=$1 ORDER BY slot', [req.tenantId]); });
    app.put('/admin/ads/:slot', async (req) => {
        await staff(req, 'admin');
        const slot = req.params.slot;
        const b = parse(z.object({ kind: z.enum(['display', 'video', 'rewarded', 'sponsored_placement']), provider: z.string().default('house'), config: z.record(z.string(), z.unknown()).default({}), campaignId: uuid.nullable().optional(), enabled: z.boolean().default(true), frequencyCapPerHour: z.number().int().min(0).max(60).default(4) }), req.body);
        await q(`INSERT INTO ad_placements (tenant_id, slot, kind, provider, config, campaign_id, enabled, frequency_cap_per_hour) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (tenant_id, slot) DO UPDATE SET kind=EXCLUDED.kind, provider=EXCLUDED.provider, config=EXCLUDED.config, campaign_id=EXCLUDED.campaign_id, enabled=EXCLUDED.enabled, frequency_cap_per_hour=EXCLUDED.frequency_cap_per_hour`, [req.tenantId, slot, b.kind, b.provider, JSON.stringify(b.config), b.campaignId ?? null, b.enabled, b.frequencyCapPerHour]);
        await audit(req, 'admin.ad_update', 'ad_placement', slot, b);
        return { ok: true };
    });
    app.post('/admin/events', async (req, reply) => {
        await staff(req, 'admin');
        const b = parse(z.object({ slug: z.string().regex(/^[a-z0-9-]+$/), title: z.string(), description: z.string().default(''), theme: z.record(z.string(), z.unknown()).default({}), gameIds: z.array(uuid).default([]), badgeCode: z.string().optional(), startsAt: z.coerce.date(), endsAt: z.coerce.date(), sponsorCampaignId: uuid.optional() }), req.body);
        const e = await one(`INSERT INTO seasonal_events (tenant_id, slug, title, description, theme, game_ids, badge_code, starts_at, ends_at, sponsor_campaign_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [req.tenantId, b.slug, b.title, b.description, JSON.stringify(b.theme), b.gameIds, b.badgeCode ?? null, b.startsAt, b.endsAt, b.sponsorCampaignId ?? null]);
        await audit(req, 'admin.event_create', 'seasonal_event', e.id, b);
        reply.status(201);
        return e;
    });
    app.post('/admin/badges', async (req, reply) => {
        await staff(req, 'admin');
        const b = parse(z.object({ code: z.string().regex(/^[a-z0-9_]+$/), name: z.string(), description: z.string(), icon: z.string(), tier: z.enum(['bronze', 'silver', 'gold', 'platinum']).default('bronze'), criteria: z.object({ metric: z.string(), gte: z.number() }).optional(), seasonal: z.boolean().default(false) }), req.body);
        await q(`INSERT INTO badges (code, name, description, icon, tier, criteria, seasonal) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [b.code, b.name, b.description, b.icon, b.tier, JSON.stringify(b.criteria ?? {}), b.seasonal]);
        reply.status(201);
        return { ok: true };
    });
    app.post('/admin/missions', async (req, reply) => {
        await staff(req, 'admin');
        const b = parse(z.object({ code: z.string().regex(/^[a-z0-9_]+$/), title: z.string(), description: z.string(), metric: z.enum(['plays', 'distinct_games', 'battles_won', 'daily_completed', 'quiz_correct', 'friends']), target: z.number().int().positive(), xpReward: z.number().int().positive().max(1000), period: z.enum(['daily', 'weekly', 'once']) }), req.body);
        await q(`INSERT INTO missions (code, title, description, metric, target, xp_reward, period) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [b.code, b.title, b.description, b.metric, b.target, b.xpReward, b.period]);
        reply.status(201);
        return { ok: true };
    });
    app.get('/admin/settings', async (req) => { await staff(req, 'admin'); return q('SELECT key, value, updated_at FROM system_settings ORDER BY key'); });
    app.put('/admin/settings/:key', async (req) => {
        const actor = await staff(req, 'superadmin');
        const key = req.params.key;
        const { value } = parse(z.object({ value: z.unknown() }), req.body);
        await q(`INSERT INTO system_settings (key, value, updated_by) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`, [key, JSON.stringify(value), actor.id]);
        await audit(req, 'admin.setting_update', 'setting', key, { value });
        return { ok: true };
    });
    app.get('/admin/audit', async (req) => {
        await staff(req, 'admin');
        const f = parse(pagination.extend({ action: z.string().optional() }), req.query);
        return q(`SELECT a.*, u.username AS actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE ($1::text IS NULL OR a.action LIKE $1||'%') ORDER BY a.ts DESC LIMIT $2 OFFSET $3`, [f.action ?? null, f.limit, f.offset]);
    });
    app.get('/admin/support', async (req) => {
        await staff(req);
        return q(`SELECT t.*, u.username FROM support_tickets t LEFT JOIN users u ON u.id=t.user_id ORDER BY (t.status='open') DESC, t.created_at DESC LIMIT 200`);
    });
    app.patch('/admin/support/:id', async (req) => {
        const actor = await staff(req);
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ status: z.enum(['open', 'pending', 'resolved']), reply: z.string().max(4000).optional() }), req.body);
        const t = await one(`UPDATE support_tickets SET status=$2, assignee_id=$3 WHERE id=$1 RETURNING user_id, subject`, [id, b.status, actor.id]);
        if (!t)
            throw notFound('Ticket');
        if (b.reply && t.user_id)
            await notify(t.user_id, 'support_reply', { subject: t.subject, reply: b.reply });
        return { ok: true };
    });
}
//# sourceMappingURL=admin.js.map