import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, notFound, parse, uuid } from '../lib/http.js';
import { requireRole, requireUser } from '../lib/auth.js';
import { audit, notify, track } from '../lib/audit.js';
import { provider, providersFor, signSandbox } from '../lib/payments.js';
import { config } from '../config.js';
import { orgFor } from './developer.js';
/** Applies the business effect of a successful payment. Idempotent. */
export async function fulfil(paymentId, db) {
    const { rows: [p] } = await db.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [paymentId]);
    if (!p || p.status !== 'succeeded')
        return;
    if (p.purpose === 'subscription') {
        const { rows: [s] } = await db.query(`SELECT s.*, pl.interval FROM subscriptions s JOIN plans pl ON pl.code=s.plan_code WHERE s.id=$1`, [p.subscription_id]);
        if (!s)
            return;
        const step = s.interval === 'year' ? '1 year' : '1 month';
        await db.query(`UPDATE subscriptions SET status='active', current_period_end = GREATEST(coalesce(current_period_end, now()), now()) + $2::interval WHERE id=$1`, [s.id, step]);
        if (s.user_id) {
            await db.query('UPDATE users SET is_premium=true WHERE id=$1', [s.user_id]);
            await db.query(`INSERT INTO user_items (user_id, item_code, source) SELECT $1, code, 'premium' FROM store_items WHERE premium_only AND price_minor IS NULL ON CONFLICT DO NOTHING`, [s.user_id]);
            await notify(s.user_id, 'premium_active', { plan: s.plan_code }, db);
        }
    }
    else if (p.purpose === 'store_item') {
        await db.query(`INSERT INTO user_items (user_id, item_code, source) VALUES ($1,$2,'purchase') ON CONFLICT DO NOTHING`, [p.user_id, p.purpose_ref]);
    }
    else if (p.purpose === 'invoice') {
        await db.query(`UPDATE invoices SET status='paid', paid_at=now() WHERE id=$1`, [p.purpose_ref]);
    }
}
async function createPayment(opts) {
    const prov = provider(opts.providerName);
    if (!prov)
        throw badRequest('Payment provider not available');
    if (prov.currencies !== '*' && !prov.currencies.includes(opts.currency))
        throw badRequest(`${prov.name} does not support ${opts.currency}`);
    const p = await one(`INSERT INTO payments (subscription_id, user_id, org_id, purpose, purpose_ref, amount_minor, currency, provider) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [opts.subscriptionId ?? null, opts.userId ?? null, opts.orgId ?? null, opts.purpose, opts.purposeRef ?? null, opts.amountMinor, opts.currency, prov.name]);
    const co = await prov.createCheckout({
        paymentId: p.id, amountMinor: opts.amountMinor, currency: opts.currency, description: opts.description, customerEmail: opts.email,
        successUrl: `${config.publicWebUrl}${opts.returnPath}?payment=${p.id}&result=success`, cancelUrl: `${config.publicWebUrl}${opts.returnPath}?payment=${p.id}&result=cancelled`,
    });
    await q('UPDATE payments SET provider_ref=$2, checkout_url=$3 WHERE id=$1', [p.id, co.providerRef, co.checkoutUrl]);
    return { paymentId: p.id, checkoutUrl: co.checkoutUrl, provider: prov.name };
}
async function applyWebhook(providerName, evt) {
    return tx(async (c) => {
        const { rows: [p] } = await c.query('SELECT id, status, amount_minor FROM payments WHERE provider=$1 AND provider_ref=$2 FOR UPDATE', [providerName, evt.providerRef]);
        if (!p)
            return { ignored: 'unknown_payment' };
        if (p.status === 'succeeded' && evt.status === 'succeeded')
            return { ok: true, duplicate: true };
        if (evt.status === 'succeeded' && evt.amountMinor !== undefined && evt.amountMinor !== p.amount_minor) {
            await c.query(`UPDATE payments SET status='failed', raw_event=$2, updated_at=now() WHERE id=$1`, [p.id, JSON.stringify({ amountMismatch: evt.amountMinor, raw: evt.raw })]);
            return { ok: false, reason: 'amount_mismatch' };
        }
        await c.query('UPDATE payments SET status=$2, raw_event=$3, updated_at=now() WHERE id=$1', [p.id, evt.status, JSON.stringify(evt.raw)]);
        if (evt.status === 'succeeded')
            await fulfil(p.id, c);
        return { ok: true };
    });
}
export default async function paymentRoutes(app) {
    app.get('/plans', async (req) => {
        const { currency, audience } = parse(z.object({ currency: z.string().length(3).default('USD'), audience: z.enum(['player', 'business', 'enterprise']).optional() }), req.query);
        const cur = currency.toUpperCase();
        const plans = await q(`SELECT p.code, p.name, p.audience, p.interval, p.features, pp.amount_minor, pp.currency
      FROM plans p LEFT JOIN plan_prices pp ON pp.plan_code=p.code AND pp.currency=$1
      WHERE p.active AND ($2::text IS NULL OR p.audience=$2) ORDER BY p.sort`, [cur, audience ?? null]);
        return { currency: cur, providers: providersFor(cur), plans };
    });
    app.post('/checkout/subscription', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({ planCode: z.string(), currency: z.string().length(3), provider: z.string(), orgId: uuid.optional() }), req.body);
        const cur = b.currency.toUpperCase();
        const price = await one(`SELECT p.code, p.name, p.audience, p.interval, pp.amount_minor FROM plans p JOIN plan_prices pp ON pp.plan_code=p.code AND pp.currency=$2 WHERE p.code=$1 AND p.active`, [b.planCode, cur]);
        if (!price)
            throw notFound('Plan price for this currency');
        if (price.interval === 'custom')
            throw badRequest('This plan is sold by quotation — contact sales');
        if (u.isMinor && price.audience === 'player') {
            const consent = await one('SELECT parental_consent_at FROM users WHERE id=$1', [u.id]);
            if (!consent?.parental_consent_at)
                throw forbidden('A parent or guardian must approve purchases on this account');
        }
        let orgId;
        let userId = u.id;
        if (price.audience !== 'player') {
            const { org } = await orgFor(req, 'business', b.orgId);
            orgId = org.id;
            userId = undefined;
        }
        const active = await one(`SELECT 1 FROM subscriptions WHERE status='active' AND plan_code=$1 AND (user_id=$2 OR org_id=$3)`, [b.planCode, userId ?? null, orgId ?? null]);
        if (active)
            throw conflict('You already have this subscription');
        const sub = await one(`INSERT INTO subscriptions (user_id, org_id, plan_code, currency, amount_minor, provider) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [userId ?? null, orgId ?? null, price.code, cur, price.amount_minor, b.provider]);
        const email = (await one('SELECT email FROM users WHERE id=$1', [u.id]))?.email;
        return createPayment({ userId: u.id, orgId, subscriptionId: sub.id, purpose: 'subscription', purposeRef: price.code, amountMinor: price.amount_minor, currency: cur,
            providerName: b.provider, description: `Ballose ${price.name}`, email, returnPath: '/premium' });
    });
    app.post('/checkout/item', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({ itemCode: z.string(), provider: z.string() }), req.body);
        const item = await one('SELECT code, name, price_minor, currency, premium_only FROM store_items WHERE code=$1 AND active', [b.itemCode]);
        if (!item || item.price_minor === null)
            throw notFound('Purchasable item');
        if (u.isMinor) {
            const consent = await one('SELECT parental_consent_at FROM users WHERE id=$1', [u.id]);
            if (!consent?.parental_consent_at)
                throw forbidden('A parent or guardian must approve purchases on this account');
        }
        if (item.premium_only && !u.isPremium)
            throw forbidden('Premium members only');
        const owned = await one('SELECT 1 FROM user_items WHERE user_id=$1 AND item_code=$2', [u.id, item.code]);
        if (owned)
            throw conflict('You already own this item');
        return createPayment({ userId: u.id, purpose: 'store_item', purposeRef: item.code, amountMinor: item.price_minor, currency: item.currency, providerName: b.provider, description: item.name, returnPath: '/store' });
    });
    app.post('/checkout/invoice/:id', async (req) => {
        const id = parse(uuid, req.params.id);
        const { provider: prov } = parse(z.object({ provider: z.string() }), req.body);
        const { u, org } = await orgFor(req, 'business');
        const inv = await one(`SELECT * FROM invoices WHERE id=$1 AND org_id=$2 AND status='open'`, [id, org.id]);
        if (!inv)
            throw notFound('Open invoice');
        return createPayment({ userId: u.id, orgId: org.id, purpose: 'invoice', purposeRef: id, amountMinor: inv.total_minor, currency: inv.currency, providerName: prov, description: `Invoice ${inv.number}`, returnPath: '/business/billing' });
    });
    app.get('/payments/:id', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const p = await one('SELECT id, purpose, purpose_ref, amount_minor, currency, provider, status, created_at FROM payments WHERE id=$1 AND user_id=$2', [id, u.id]);
        if (!p)
            throw notFound('Payment');
        return p;
    });
    app.get('/me/billing', async (req) => {
        const u = requireUser(req);
        const subs = await q(`SELECT s.id, s.plan_code, p.name AS plan_name, s.status, s.currency, s.amount_minor, s.provider, s.current_period_end, s.cancel_at_period_end
      FROM subscriptions s JOIN plans p ON p.code=s.plan_code WHERE s.user_id=$1 ORDER BY s.created_at DESC`, [u.id]);
        const payments = await q('SELECT id, purpose, purpose_ref, amount_minor, currency, provider, status, refunded_minor, created_at FROM payments WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [u.id]);
        return { subscriptions: subs, payments };
    });
    app.post('/me/subscriptions/:id/cancel', async (req) => {
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const r = await q(`UPDATE subscriptions SET cancel_at_period_end=true WHERE id=$1 AND user_id=$2 AND status='active' RETURNING current_period_end`, [id, u.id]);
        if (!r.length)
            throw notFound('Active subscription');
        await audit(req, 'subscription.cancel', 'subscription', id);
        return { ok: true, activeUntil: r[0].current_period_end };
    });
    // ── Webhooks: raw body needed for signature verification ──
    await app.register(async (hooks) => {
        hooks.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
        hooks.post('/webhooks/:provider', { config: { rateLimit: false } }, async (req, reply) => {
            const name = req.params.provider;
            const prov = provider(name);
            if (!prov)
                return reply.status(404).send({ error: { code: 'not_found', message: 'Unknown provider' } });
            const evt = await prov.parseWebhook(req.headers, req.body);
            if (!evt)
                return reply.status(400).send({ error: { code: 'bad_signature', message: 'Invalid webhook' } });
            const out = await applyWebhook(name, evt);
            if (evt.status === 'succeeded')
                await track('payment_succeeded', { props: { provider: name, ref: evt.providerRef } });
            return out;
        });
    });
    /** Sandbox provider: simulates the hosted checkout completing (dev/demo only). */
    app.post('/payments/sandbox/:id/complete', async (req) => {
        if (!provider('sandbox'))
            throw notFound('Sandbox');
        const u = requireUser(req);
        const id = parse(uuid, req.params.id);
        const { outcome } = parse(z.object({ outcome: z.enum(['succeeded', 'failed']) }), req.body);
        const p = await one(`SELECT provider_ref, amount_minor, user_id FROM payments WHERE id=$1 AND provider='sandbox'`, [id]);
        if (!p || p.user_id !== u.id)
            throw notFound('Payment');
        const { raw, signature } = signSandbox({ ref: p.provider_ref, status: outcome, amountMinor: p.amount_minor });
        const prov = provider('sandbox');
        const evt = await prov.parseWebhook({ 'x-sandbox-signature': signature }, raw);
        return applyWebhook('sandbox', evt);
    });
    // ── Admin refunds ──
    app.post('/admin/payments/:id/refund', async (req) => {
        requireRole(req, 'admin');
        const id = parse(uuid, req.params.id);
        const b = parse(z.object({ amountMinor: z.number().int().positive().optional(), reason: z.string().min(3), manual: z.boolean().default(false) }), req.body);
        const p = await one(`SELECT * FROM payments WHERE id=$1`, [id]);
        if (!p || !['succeeded', 'partially_refunded'].includes(p.status))
            throw notFound('Refundable payment');
        const amount = b.amountMinor ?? p.amount_minor - p.refunded_minor;
        if (amount > p.amount_minor - p.refunded_minor)
            throw badRequest('Refund exceeds remaining amount');
        if (!b.manual)
            await provider(p.provider)?.refund(p.provider_ref, amount);
        const refunded = p.refunded_minor + amount;
        await tx(async (c) => {
            await c.query(`UPDATE payments SET refunded_minor=$2, status=$3, updated_at=now() WHERE id=$1`, [id, refunded, refunded >= p.amount_minor ? 'refunded' : 'partially_refunded']);
            if (refunded >= p.amount_minor && p.purpose === 'store_item')
                await c.query('DELETE FROM user_items WHERE user_id=$1 AND item_code=$2 AND source=\'purchase\'', [p.user_id, p.purpose_ref]);
            if (refunded >= p.amount_minor && p.purpose === 'subscription') {
                await c.query(`UPDATE subscriptions SET status='cancelled' WHERE id=$1`, [p.subscription_id]);
                if (p.user_id)
                    await c.query(`UPDATE users SET is_premium = EXISTS(SELECT 1 FROM subscriptions WHERE user_id=$1 AND status='active') WHERE id=$1`, [p.user_id]);
            }
        });
        await audit(req, 'payment.refund', 'payment', id, { amount, reason: b.reason, manual: b.manual });
        return { ok: true, refundedMinor: refunded };
    });
}
//# sourceMappingURL=payments.js.map