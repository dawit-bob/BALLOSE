import crypto from 'node:crypto';
import { config } from '../config.js';

/**
 * Modular payment providers. Each provider must be authorised to operate in the markets where it is enabled.
 * Card data never touches Ballose servers: players are redirected to the provider's hosted checkout.
 *
 *  - sandbox : fully working simulated provider for development, QA and demos (disabled in production by default)
 *  - stripe  : international cards + subscriptions (Stripe Checkout)
 *  - chapa   : Ethiopian Birr, including mobile money wallets (telebirr, CBE Birr, M-Pesa Ethiopia) via Chapa hosted checkout
 * Add M-Pesa (Daraja), Flutterwave, Paystack etc. by implementing PaymentProvider.
 */
export interface CheckoutInput {
  paymentId: string; amountMinor: number; currency: string; description: string;
  customerEmail?: string; successUrl: string; cancelUrl: string;
}
export interface WebhookEvent { providerRef: string; status: 'succeeded' | 'failed' | 'refunded'; amountMinor?: number; raw: unknown }
export interface PaymentProvider {
  name: string;
  currencies: string[] | '*';
  createCheckout(i: CheckoutInput): Promise<{ providerRef: string; checkoutUrl: string }>;
  parseWebhook(headers: Record<string, string | string[] | undefined>, rawBody: string): Promise<WebhookEvent | null>;
  refund(providerRef: string, amountMinor: number): Promise<void>;
}

const hmac = (secret: string, data: string) => crypto.createHmac('sha256', secret).update(data).digest('hex');
const safeEq = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const sandbox: PaymentProvider = {
  name: 'sandbox',
  currencies: '*',
  async createCheckout(i) {
    const ref = `sbx_${i.paymentId}`;
    return { providerRef: ref, checkoutUrl: `${config.publicWebUrl}/checkout/sandbox?payment=${i.paymentId}&ref=${ref}` };
  },
  async parseWebhook(headers, raw) {
    const sig = String(headers['x-sandbox-signature'] ?? '');
    if (!safeEq(sig, hmac(config.payments.sandboxWebhookSecret, raw))) return null;
    const b = JSON.parse(raw);
    return { providerRef: b.ref, status: b.status, amountMinor: b.amountMinor, raw: b };
  },
  async refund() { /* simulated */ },
};
export function signSandbox(body: unknown) { const raw = JSON.stringify(body); return { raw, signature: hmac(config.payments.sandboxWebhookSecret, raw) }; }

export const stripe: PaymentProvider = {
  name: 'stripe',
  currencies: ['USD', 'EUR', 'GBP', 'KES', 'NGN', 'ZAR', 'CAD', 'AUD'],
  async createCheckout(i) {
    const form = new URLSearchParams({
      mode: 'payment', success_url: i.successUrl, cancel_url: i.cancelUrl, client_reference_id: i.paymentId,
      'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': i.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(i.amountMinor), 'line_items[0][price_data][product_data][name]': i.description,
      'metadata[payment_id]': i.paymentId,
    });
    if (i.customerEmail) form.set('customer_email', i.customerEmail);
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${config.payments.stripeSecret}`, 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    const d: any = await r.json();
    if (!r.ok) throw new Error(`Stripe: ${d.error?.message ?? r.status}`);
    return { providerRef: d.id, checkoutUrl: d.url };
  },
  async parseWebhook(headers, raw) {
    const header = String(headers['stripe-signature'] ?? '');
    const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]));
    if (!parts.t || !parts.v1 || !config.payments.stripeWebhookSecret) return null;
    if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return null;
    if (!safeEq(parts.v1, hmac(config.payments.stripeWebhookSecret, `${parts.t}.${raw}`))) return null;
    const evt = JSON.parse(raw);
    const obj = evt.data?.object ?? {};
    if (evt.type === 'checkout.session.completed' && obj.payment_status === 'paid') return { providerRef: obj.id, status: 'succeeded', amountMinor: obj.amount_total, raw: evt };
    if (evt.type === 'checkout.session.expired' || evt.type === 'checkout.session.async_payment_failed') return { providerRef: obj.id, status: 'failed', raw: evt };
    return null;
  },
  async refund(providerRef, amountMinor) {
    const s = await fetch(`https://api.stripe.com/v1/checkout/sessions/${providerRef}`, { headers: { authorization: `Bearer ${config.payments.stripeSecret}` } });
    const sd: any = await s.json();
    const r = await fetch('https://api.stripe.com/v1/refunds', { method: 'POST', headers: { authorization: `Bearer ${config.payments.stripeSecret}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ payment_intent: sd.payment_intent, amount: String(amountMinor) }) });
    if (!r.ok) throw new Error('Stripe refund failed');
  },
};

export const chapa: PaymentProvider = {
  name: 'chapa',
  currencies: ['ETB', 'USD'],
  async createCheckout(i) {
    const txRef = `bal_${i.paymentId}`;
    const r = await fetch('https://api.chapa.co/v1/transaction/initialize', {
      method: 'POST', headers: { authorization: `Bearer ${config.payments.chapaSecret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ amount: (i.amountMinor / 100).toFixed(2), currency: i.currency, email: i.customerEmail, tx_ref: txRef,
        callback_url: `${config.publicApiUrl}/v1/webhooks/chapa`, return_url: i.successUrl, customization: { title: 'Ballose', description: i.description.slice(0, 50) } }),
    });
    const d: any = await r.json();
    if (!r.ok || d.status !== 'success') throw new Error(`Chapa: ${d.message ?? r.status}`);
    return { providerRef: txRef, checkoutUrl: d.data.checkout_url };
  },
  async parseWebhook(headers, raw) {
    const sig = String(headers['chapa-signature'] ?? headers['x-chapa-signature'] ?? '');
    if (!config.payments.chapaWebhookSecret || !safeEq(sig, hmac(config.payments.chapaWebhookSecret, raw))) return null;
    const b = JSON.parse(raw);
    // Never trust the webhook body alone: confirm with Chapa's verify endpoint.
    const v = await fetch(`https://api.chapa.co/v1/transaction/verify/${encodeURIComponent(b.tx_ref)}`, { headers: { authorization: `Bearer ${config.payments.chapaSecret}` } });
    const vd: any = await v.json();
    const ok = v.ok && vd.data?.status === 'success';
    return { providerRef: b.tx_ref, status: ok ? 'succeeded' : 'failed', amountMinor: vd.data ? Math.round(Number(vd.data.amount) * 100) : undefined, raw: b };
  },
  async refund() { throw new Error('Chapa refunds are processed from the Chapa dashboard; record them with the manual refund endpoint.'); },
};

const ALL: Record<string, PaymentProvider> = { sandbox, stripe, chapa };

export function providers(): PaymentProvider[] {
  return config.payments.enabled.map((n) => ALL[n]).filter(Boolean);
}
export function provider(name: string): PaymentProvider | undefined {
  return config.payments.enabled.includes(name) ? ALL[name] : undefined;
}
export function providersFor(currency: string): string[] {
  return providers().filter((p) => p.currencies === '*' || p.currencies.includes(currency)).map((p) => p.name);
}
