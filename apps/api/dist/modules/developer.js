import multipart from '@fastify/multipart';
import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { storeBuild } from '../lib/storage.js';
export async function orgFor(req, kind, orgId) {
    const u = requireUser(req);
    const org = await one(`SELECT o.*, m.role AS member_role FROM organizations o JOIN org_members m ON m.org_id=o.id AND m.user_id=$1
    WHERE o.kind=$2 AND o.tenant_id=$3 ${orgId ? 'AND o.id=$4' : ''} ORDER BY o.created_at LIMIT 1`, orgId ? [u.id, kind, req.tenantId, orgId] : [u.id, kind, req.tenantId]);
    if (!org)
        throw forbidden(`Create a ${kind} organization first`);
    return { u, org };
}
const gameMeta = z.object({
    title: z.string().min(2).max(60),
    slug: z.string().min(2).max(60).regex(/^[a-z0-9-]+$/),
    shortDescription: z.string().max(160).default(''),
    description: z.string().max(5000).default(''),
    instructions: z.string().max(2000).default(''),
    category: z.string().min(2).max(40),
    tags: z.array(z.string().max(30)).max(12).default([]),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
    ageRating: z.enum(['E', 'E10', 'T', 'M']).default('E'),
    devices: z.array(z.enum(['desktop', 'mobile'])).min(1).default(['desktop', 'mobile']),
    orientation: z.enum(['any', 'portrait', 'landscape']).default('any'),
    coverUrl: z.string().url().optional(),
    previewUrl: z.string().url().optional(),
    scoreDirection: z.enum(['desc', 'asc']).default('desc'),
    maxScorePerSecond: z.number().positive().max(1e9).default(1000),
    maxScore: z.number().int().positive().optional(),
    supportsMultiplayer: z.boolean().default(false),
    supportsBattles: z.boolean().default(true),
    rightsConfirmation: z.literal(true, { message: 'You must confirm you own or have licensed all rights to this game' }),
});
const ENTRY_URL = z.string().refine((s) => s.startsWith('https://') || s.startsWith('/builds/'), 'Entry URL must be HTTPS or an uploaded build');
export default async function developerRoutes(app) {
    await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024, files: 1 } });
    app.post('/orgs', async (req, reply) => {
        const u = requireUser(req);
        if (u.isMinor)
            throw forbidden('Organization accounts are for adults');
        const b = parse(z.object({ kind: z.enum(['developer', 'business']), name: z.string().min(2).max(80), website: z.string().url().optional(), country: z.string().length(2).optional() }), req.body);
        const org = await tx(async (c) => {
            const { rows: [o] } = await c.query(`INSERT INTO organizations (tenant_id, kind, name, website, country, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, kind, name, verified, revenue_share_pct`, [req.tenantId, b.kind, b.name, b.website ?? null, b.country ?? null, u.id]);
            await c.query(`INSERT INTO org_members (org_id, user_id, role) VALUES ($1,$2,'owner')`, [o.id, u.id]);
            if (u.role === 'player' || u.role === 'creator')
                await c.query('UPDATE users SET role=$2 WHERE id=$1', [u.id, b.kind]);
            return o;
        });
        await audit(req, 'org.create', 'organization', org.id, b);
        reply.status(201);
        return { ...org, note: 'Sign in again to refresh your access token with the new role.' };
    });
    app.get('/me/orgs', async (req) => {
        const u = requireUser(req);
        return q(`SELECT o.id, o.kind, o.name, o.verified, o.revenue_share_pct, m.role FROM org_members m JOIN organizations o ON o.id=m.org_id WHERE m.user_id=$1`, [u.id]);
    });
    // ── Games ──
    app.get('/dev/games', async (req) => {
        const { org } = await orgFor(req, 'developer');
        return q(`SELECT g.id, g.slug, g.title, g.status, g.category, g.play_count, g.rating_avg, g.rating_count, g.created_at, g.published_at,
        (SELECT json_agg(v ORDER BY v.submitted_at DESC) FROM (SELECT version, status, review_notes, submitted_at FROM game_versions WHERE game_id=g.id) v) AS versions
      FROM games g WHERE g.developer_org_id=$1 ORDER BY g.created_at DESC`, [org.id]);
    });
    app.post('/dev/games', async (req, reply) => {
        const { u, org } = await orgFor(req, 'developer');
        const b = parse(gameMeta, req.body);
        const g = await one(`INSERT INTO games (slug, title, short_description, description, instructions, category, tags, difficulty, age_rating, devices, orientation,
        cover_url, preview_url, entry_url, developer_org_id, developer_name, license_type, status, score_direction, max_score_per_second, max_score, supports_multiplayer, supports_battles)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'about:blank',$14,$15,'marketplace','draft',$16,$17,$18,$19,$20) RETURNING id, slug, status`, [b.slug, b.title, b.shortDescription, b.description, b.instructions, b.category.toLowerCase(), b.tags.map((t) => t.toLowerCase()), b.difficulty, b.ageRating, b.devices, b.orientation,
            b.coverUrl ?? null, b.previewUrl ?? null, org.id, org.name, b.scoreDirection, b.maxScorePerSecond, b.maxScore ?? null, b.supportsMultiplayer, b.supportsBattles]);
        await audit(req, 'dev.game_create', 'game', g.id, { slug: b.slug, rightsConfirmedBy: u.id });
        reply.status(201);
        return g;
    });
    app.patch('/dev/games/:id', async (req) => {
        const { org } = await orgFor(req, 'developer');
        const id = parse(uuid, req.params.id);
        const b = parse(gameMeta.partial().omit({ slug: true }), req.body);
        const g = await one('SELECT id, status FROM games WHERE id=$1 AND developer_org_id=$2', [id, org.id]);
        if (!g)
            throw notFound('Game');
        const map = { title: 'title', shortDescription: 'short_description', description: 'description', instructions: 'instructions', category: 'category',
            tags: 'tags', difficulty: 'difficulty', ageRating: 'age_rating', devices: 'devices', orientation: 'orientation', coverUrl: 'cover_url', previewUrl: 'preview_url',
            scoreDirection: 'score_direction', maxScorePerSecond: 'max_score_per_second', maxScore: 'max_score', supportsMultiplayer: 'supports_multiplayer', supportsBattles: 'supports_battles' };
        const sets = [];
        const vals = [id];
        for (const [k, col] of Object.entries(map))
            if (b[k] !== undefined) {
                vals.push(b[k]);
                sets.push(`${col}=$${vals.length}`);
            }
        if (sets.length)
            await q(`UPDATE games SET ${sets.join(', ')} WHERE id=$1`, vals);
        return { ok: true };
    });
    /** Submit a version by URL (externally hosted HTTPS build). */
    app.post('/dev/games/:id/versions', async (req, reply) => {
        const { u, org } = await orgFor(req, 'developer');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ version: z.string().min(1).max(20), entryUrl: ENTRY_URL, changelog: z.string().max(2000).default('') }), req.body);
        const g = await one('SELECT id, status FROM games WHERE id=$1 AND developer_org_id=$2', [id, org.id]);
        if (!g)
            throw notFound('Game');
        const pending = await one('SELECT 1 FROM game_versions WHERE game_id=$1 AND status=\'in_review\'', [id]);
        if (pending)
            throw conflict('A version is already in review');
        await q(`INSERT INTO game_versions (game_id, version, entry_url, changelog, submitted_by) VALUES ($1,$2,$3,$4,$5)`, [id, b.version, b.entryUrl, b.changelog, u.id]);
        if (g.status === 'draft' || g.status === 'rejected')
            await q(`UPDATE games SET status='in_review' WHERE id=$1`, [id]);
        reply.status(201);
        return { status: 'in_review' };
    });
    /** Upload a zipped HTML5 build (multipart field "build", query ?version=1.0.0&changelog=...). */
    app.post('/dev/games/:id/builds', async (req, reply) => {
        const { u, org } = await orgFor(req, 'developer');
        const id = parse(uuid, req.params.id);
        const { version, changelog } = parse(z.object({ version: z.string().min(1).max(20), changelog: z.string().max(2000).default('') }), req.query);
        const g = await one('SELECT id, slug, status FROM games WHERE id=$1 AND developer_org_id=$2', [id, org.id]);
        if (!g)
            throw notFound('Game');
        const file = await req.file();
        if (!file)
            throw badRequest('Attach the build as a .zip file');
        const buf = await file.toBuffer();
        const stored = await storeBuild(g.slug, version, buf);
        await q(`INSERT INTO game_versions (game_id, version, entry_url, changelog, submitted_by) VALUES ($1,$2,$3,$4,$5)`, [id, version, stored.entryUrl, changelog, u.id]);
        await q(`UPDATE games SET load_size_kb=$2 ${g.status === 'draft' || g.status === 'rejected' ? `, status='in_review'` : ''} WHERE id=$1`, [id, Math.round(stored.bytes / 1024)]);
        await audit(req, 'dev.build_upload', 'game', id, { version, bytes: stored.bytes });
        reply.status(201);
        return { status: 'in_review', ...stored };
    });
    app.get('/dev/games/:id/stats', async (req) => {
        const { org } = await orgFor(req, 'developer');
        const id = parse(uuid, req.params.id);
        const g = await one('SELECT id FROM games WHERE id=$1 AND developer_org_id=$2', [id, org.id]);
        if (!g)
            throw notFound('Game');
        const daily = await q(`SELECT date_trunc('day', started_at)::date AS day, count(*)::int AS launches, count(DISTINCT coalesce(user_id::text, id::text))::int AS players,
        round(avg(extract(epoch FROM ended_at - started_at)))::int AS avg_seconds,
        (count(*) FILTER (WHERE ended_at IS NOT NULL)::float / greatest(count(*),1))::numeric(4,3) AS completion_rate
      FROM play_sessions WHERE game_id=$1 AND started_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1`, [id]);
        const totals = await one(`SELECT count(*)::int AS launches, count(DISTINCT user_id)::int AS unique_players,
        count(*) FILTER (WHERE status='flagged')::int AS flagged_sessions FROM play_sessions WHERE game_id=$1`, [id]);
        return { totals, daily };
    });
    app.get('/dev/revenue', async (req) => {
        const { org } = await orgFor(req, 'developer');
        const rows = await q(`SELECT r.period, r.source, g.title, r.gross_minor, r.share_pct, r.developer_minor, r.currency, r.status
      FROM revenue_ledger r LEFT JOIN games g ON g.id=r.game_id WHERE r.org_id=$1 ORDER BY r.period DESC, g.title`, [org.id]);
        const summary = await one(`SELECT coalesce(sum(developer_minor) FILTER (WHERE status='accrued'),0)::bigint AS accrued,
        coalesce(sum(developer_minor) FILTER (WHERE status='approved'),0)::bigint AS approved,
        coalesce(sum(developer_minor) FILTER (WHERE status='paid'),0)::bigint AS paid FROM revenue_ledger WHERE org_id=$1`, [org.id]);
        return { revenueSharePct: org.revenue_share_pct, summary, rows };
    });
    app.get('/dev/agreements', async (req) => {
        const { org } = await orgFor(req, 'developer');
        return q(`SELECT a.id, a.kind, a.terms, a.document_url, a.starts_at, a.ends_at, a.status, g.title AS game FROM licensing_agreements a LEFT JOIN games g ON g.id=a.game_id WHERE a.org_id=$1 ORDER BY a.created_at DESC`, [org.id]);
    });
    app.put('/dev/payout-method', async (req) => {
        const { org } = await orgFor(req, 'developer');
        // Only a provider-side reference (e.g. Stripe Connect account id, mobile-money wallet alias) is stored — never raw bank/card numbers.
        const b = parse(z.object({ provider: z.enum(['stripe_connect', 'paypal', 'mobile_money', 'bank_via_provider']), reference: z.string().min(3).max(120) }), req.body);
        if (/\d{9,}/.test(b.reference.replace(/[\s-]/g, '')))
            throw badRequest('Do not enter raw account numbers. Use the reference your payout provider gives you.');
        await q('UPDATE organizations SET payout_method=$2 WHERE id=$1', [org.id, JSON.stringify(b)]);
        return { ok: true };
    });
}
//# sourceMappingURL=developer.js.map