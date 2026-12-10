import { z } from 'zod';
import { one, q } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { requireUser } from '../lib/auth.js';
import { audit, track } from '../lib/audit.js';
import { orgFor } from './developer.js';
const campaignSchema = z.object({
    name: z.string().min(3).max(80),
    kind: z.enum(['branded_game', 'sponsored_tournament', 'sponsored_show', 'sponsored_challenge', 'quiz_campaign', 'seasonal_sponsorship', 'display_ads']),
    budgetMinor: z.number().int().min(0).default(0),
    currency: z.string().length(3).default('USD'),
    startsAt: z.coerce.date().optional(),
    endsAt: z.coerce.date().optional(),
    branding: z.object({
        brandName: z.string().max(60).optional(), logoUrl: z.string().url().optional(),
        primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        tagline: z.string().max(120).optional(), backgroundUrl: z.string().url().optional(),
    }).default({}),
    gameId: uuid.optional(),
    quizId: uuid.optional(),
    landingUrl: z.string().url().optional(),
    consentText: z.string().min(20).max(1000).optional(),
    leadFields: z.array(z.enum(['email', 'name', 'phone', 'city'])).max(4).default([]),
});
function csvCell(v) {
    const s = v === null || v === undefined ? '' : String(v);
    // Prevent CSV formula injection when opened in spreadsheet apps
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
}
export default async function businessRoutes(app) {
    app.get('/biz/campaigns', async (req) => {
        const { org } = await orgFor(req, 'business');
        return q(`SELECT c.id, c.name, c.kind, c.status, c.budget_cents AS budget_minor, c.spent_cents AS spent_minor, c.currency, c.starts_at, c.ends_at, c.created_at,
        (SELECT count(*) FROM analytics_events e WHERE e.campaign_id=c.id AND e.name='campaign_impression')::int AS impressions,
        (SELECT count(*) FROM analytics_events e WHERE e.campaign_id=c.id AND e.name='campaign_play')::int AS plays,
        (SELECT count(*) FROM campaign_leads l WHERE l.campaign_id=c.id AND l.withdrawn_at IS NULL)::int AS leads
      FROM campaigns c WHERE c.org_id=$1 ORDER BY c.created_at DESC`, [org.id]);
    });
    app.post('/biz/campaigns', async (req, reply) => {
        const { u, org } = await orgFor(req, 'business');
        const b = parse(campaignSchema, req.body);
        if (b.leadFields.length && !b.consentText)
            throw badRequest('Collecting player data requires consent text that players will see');
        if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt)
            throw badRequest('End must be after start');
        const c = await one(`INSERT INTO campaigns (tenant_id, org_id, name, kind, budget_cents, currency, starts_at, ends_at, branding, game_id, quiz_id, landing_url, consent_text, lead_fields, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id, status`, [req.tenantId, org.id, b.name, b.kind, b.budgetMinor, b.currency.toUpperCase(), b.startsAt ?? null, b.endsAt ?? null, JSON.stringify(b.branding),
            b.gameId ?? null, b.quizId ?? null, b.landingUrl ?? null, b.consentText ?? null, b.leadFields, u.id]);
        reply.status(201);
        return c;
    });
    app.patch('/biz/campaigns/:id', async (req) => {
        const { org } = await orgFor(req, 'business');
        const id = parse(uuid, req.params.id);
        const b = parse(campaignSchema.partial(), req.body);
        const c = await one('SELECT status FROM campaigns WHERE id=$1 AND org_id=$2', [id, org.id]);
        if (!c)
            throw notFound('Campaign');
        if (!['draft', 'rejected', 'paused'].includes(c.status))
            throw conflict('Pause the campaign before editing');
        const map = { name: 'name', budgetMinor: 'budget_cents', startsAt: 'starts_at', endsAt: 'ends_at', gameId: 'game_id', quizId: 'quiz_id', landingUrl: 'landing_url', consentText: 'consent_text', leadFields: 'lead_fields' };
        const sets = [];
        const vals = [id];
        for (const [k, col] of Object.entries(map))
            if (b[k] !== undefined) {
                vals.push(b[k]);
                sets.push(`${col}=$${vals.length}`);
            }
        if (b.branding) {
            vals.push(JSON.stringify(b.branding));
            sets.push(`branding=$${vals.length}`);
        }
        // Material edits to an approved campaign require re-review
        if (sets.length)
            await q(`UPDATE campaigns SET ${sets.join(', ')}, status=CASE WHEN status='paused' THEN 'pending_review' ELSE status END WHERE id=$1`, vals);
        return { ok: true };
    });
    app.post('/biz/campaigns/:id/:action', async (req) => {
        const { org } = await orgFor(req, 'business');
        const id = parse(uuid, req.params.id);
        const action = req.params.action;
        const transitions = {
            submit: [['draft', 'rejected'], 'pending_review'],
            pause: [['active', 'scheduled'], 'paused'],
            resume: [['paused'], 'active'],
        };
        const t = transitions[action];
        if (!t)
            throw notFound('Action');
        const r = await q(`UPDATE campaigns SET status=$3 WHERE id=$1 AND org_id=$2 AND status = ANY($4) RETURNING id`, [id, org.id, t[1], t[0]]);
        if (!r.length)
            throw conflict(`Cannot ${action} from the current status`);
        await audit(req, `campaign.${action}`, 'campaign', id);
        return { status: t[1] };
    });
    app.get('/biz/campaigns/:id/analytics', async (req) => {
        const { org } = await orgFor(req, 'business');
        const id = parse(uuid, req.params.id);
        const c = await one('SELECT id, name, kind, status, budget_cents, spent_cents, currency, game_id FROM campaigns WHERE id=$1 AND org_id=$2', [id, org.id]);
        if (!c)
            throw notFound('Campaign');
        const daily = await q(`SELECT date_trunc('day', ts)::date AS day,
        count(*) FILTER (WHERE name='campaign_impression')::int AS impressions,
        count(*) FILTER (WHERE name='campaign_click')::int AS clicks,
        count(*) FILTER (WHERE name='campaign_play')::int AS plays,
        count(DISTINCT coalesce(user_id::text, anon_id)) FILTER (WHERE name='campaign_play')::int AS unique_players
      FROM analytics_events WHERE campaign_id=$1 GROUP BY 1 ORDER BY 1`, [id]);
        const totals = daily.reduce((a, d) => ({ impressions: a.impressions + d.impressions, clicks: a.clicks + d.clicks, plays: a.plays + d.plays }), { impressions: 0, clicks: 0, plays: 0 });
        const leads = await one('SELECT count(*)::int AS n FROM campaign_leads WHERE campaign_id=$1 AND withdrawn_at IS NULL', [id]);
        const sponsored = await q(`SELECT 'tournament' AS kind, id, title, (SELECT count(*) FROM tournament_entries e WHERE e.tournament_id=t.id)::int AS participants FROM tournaments t WHERE sponsor_campaign_id=$1
      UNION ALL SELECT 'show', id, title, (SELECT count(*) FROM live_show_registrations r WHERE r.show_id=s.id)::int FROM live_shows s WHERE sponsor_campaign_id=$1`, [id]);
        return { campaign: c, totals: { ...totals, leads: leads?.n ?? 0, ctr: totals.impressions ? totals.clicks / totals.impressions : 0 }, daily, sponsored };
    });
    /** Export of consenting leads only. Withdrawn consents are excluded. */
    app.get('/biz/campaigns/:id/leads.csv', async (req, reply) => {
        const { org } = await orgFor(req, 'business');
        const id = parse(uuid, req.params.id);
        const c = await one('SELECT lead_fields FROM campaigns WHERE id=$1 AND org_id=$2', [id, org.id]);
        if (!c)
            throw notFound('Campaign');
        const rows = await q('SELECT fields, consented_at FROM campaign_leads WHERE campaign_id=$1 AND withdrawn_at IS NULL ORDER BY consented_at', [id]);
        await audit(req, 'campaign.leads_export', 'campaign', id, { rows: rows.length });
        const header = [...c.lead_fields, 'consented_at'];
        const lines = [header.map(csvCell).join(','), ...rows.map((r) => [...c.lead_fields.map((f) => r.fields[f]), new Date(r.consented_at).toISOString()].map(csvCell).join(','))];
        reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="leads-${id}.csv"`);
        return lines.join('\n');
    });
    app.get('/biz/invoices', async (req) => {
        const { org } = await orgFor(req, 'business');
        return q('SELECT id, number, currency, lines, total_minor, status, due_at, paid_at, created_at FROM invoices WHERE org_id=$1 ORDER BY created_at DESC', [org.id]);
    });
    // ── White-label partner portal ──
    app.get('/partner/tenants', async (req) => {
        const u = requireUser(req);
        return q(`SELECT t.id, t.slug, t.name, t.domains, t.branding, t.features, t.game_ids, t.status, t.plan_code,
        (SELECT count(*) FROM users x WHERE x.tenant_id=t.id)::int AS users,
        (SELECT count(*) FROM play_sessions s WHERE s.tenant_id=t.id AND s.started_at > now() - interval '30 days')::int AS sessions_30d
      FROM tenants t JOIN org_members m ON m.org_id=t.owner_org_id WHERE m.user_id=$1 AND m.role IN ('owner','admin')`, [u.id]);
    });
    app.patch('/partner/tenants/:id', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const ok = await one(`SELECT 1 FROM tenants t JOIN org_members m ON m.org_id=t.owner_org_id WHERE t.id=$1 AND m.user_id=$2 AND m.role IN ('owner','admin')`, [id, u.id]);
        if (!ok)
            throw forbidden();
        const b = parse(z.object({
            name: z.string().min(2).max(60).optional(),
            branding: z.object({ logoUrl: z.string().url().optional(), primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), font: z.string().max(40).optional(), tagline: z.string().max(120).optional() }).optional(),
            features: z.object({ battles: z.boolean(), tournaments: z.boolean(), liveShows: z.boolean(), creatorArena: z.boolean(), ads: z.boolean(), store: z.boolean() }).partial().optional(),
            gameIds: z.array(uuid).max(500).nullable().optional(),
        }), req.body);
        const sets = [];
        const vals = [id];
        if (b.name) {
            vals.push(b.name);
            sets.push(`name=$${vals.length}`);
        }
        if (b.branding) {
            vals.push(JSON.stringify(b.branding));
            sets.push(`branding = branding || $${vals.length}::jsonb`);
        }
        if (b.features) {
            vals.push(JSON.stringify(b.features));
            sets.push(`features = features || $${vals.length}::jsonb`);
        }
        if (b.gameIds !== undefined) {
            vals.push(b.gameIds);
            sets.push(`game_ids=$${vals.length}`);
        }
        if (sets.length)
            await q(`UPDATE tenants SET ${sets.join(', ')} WHERE id=$1`, vals);
        await audit(req, 'partner.tenant_update', 'tenant', id, b);
        return { ok: true };
    });
    // ── Player-facing campaign endpoints ──
    app.get('/campaigns/:id', async (req) => {
        const id = parse(uuid, req.params.id);
        const c = await one(`SELECT c.id, c.name, c.kind, c.branding, c.landing_url, c.consent_text, c.lead_fields, c.status, g.slug AS game_slug, g.title AS game_title, c.quiz_id
      FROM campaigns c LEFT JOIN games g ON g.id=c.game_id WHERE c.id=$1 AND c.tenant_id=$2`, [id, req.tenantId]);
        if (!c || c.status !== 'active')
            throw notFound('Campaign');
        await track('campaign_impression', { tenantId: req.tenantId, userId: req.user?.id, campaignId: id });
        return c;
    });
    app.post('/campaigns/:id/click', async (req) => {
        const id = parse(uuid, req.params.id);
        await track('campaign_click', { tenantId: req.tenantId, userId: req.user?.id, campaignId: id });
        return { ok: true };
    });
    app.post('/campaigns/:id/lead', async (req) => {
        const u = requireUser(req);
        if (u.isMinor)
            throw forbidden('This offer is only available to adults');
        const id = parse(uuid, req.params.id);
        const c = await one(`SELECT lead_fields, consent_text, status FROM campaigns WHERE id=$1 AND tenant_id=$2`, [id, req.tenantId]);
        if (!c || c.status !== 'active' || !c.lead_fields.length)
            throw notFound('Campaign');
        const b = parse(z.object({ consent: z.literal(true), fields: z.record(z.string(), z.string().max(200)) }), req.body);
        const fields = Object.fromEntries(c.lead_fields.map((f) => [f, b.fields[f] ?? '']));
        if (fields.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.email))
            throw badRequest('Invalid email');
        await q(`INSERT INTO campaign_leads (campaign_id, user_id, fields, consent_text) VALUES ($1,$2,$3,$4)`, [id, u.id, JSON.stringify(fields), c.consent_text]);
        return { ok: true };
    });
    app.delete('/campaigns/:id/lead', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        await q(`UPDATE campaign_leads SET withdrawn_at=now(), fields='{}' WHERE campaign_id=$1 AND user_id=$2 AND withdrawn_at IS NULL`, [id, u.id]);
        return { ok: true };
    });
}
//# sourceMappingURL=business.js.map