'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api, trackEvent } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ErrorBox, useToast } from '../../components/ui';
import { money, dateTime } from '../../lib/format';

const CURRENCIES = [['USD', 'US Dollar'], ['ETB', 'Ethiopian Birr'], ['KES', 'Kenyan Shilling'], ['EUR', 'Euro']];

function Premium() {
  const { me, reload } = useAuth();
  const toast = useToast();
  const sp = useSearchParams();
  const [cur, setCur] = useState('USD');
  const { data } = useApi<any>(`/plans?currency=${cur}&audience=player`, [cur]);
  const billing = useApi<any>(me ? '/me/billing' : null);
  const [provider, setProvider] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { trackEvent('paywall_view', { source: 'premium_page' }); try { const c = me?.country === 'ET' ? 'ETB' : me?.country === 'KE' ? 'KES' : 'USD'; setCur(c); } catch { /* */ } }, [me?.country]);
  useEffect(() => { if (data?.providers?.length) setProvider(data.providers[0]); }, [data?.providers]);
  useEffect(() => { if (sp.get('result') === 'success') { reload(); billing.reload(); toast('🎉 Payment received — welcome to Premium!'); } }, [sp]);
  const buy = async (planCode: string) => {
    setErr(null);
    try { const r = await api('/checkout/subscription', { body: { planCode, currency: cur, provider } }); window.location.href = r.checkoutUrl; } catch (e: any) { setErr(e.message); }
  };
  const active = billing.data?.subscriptions?.find((s: any) => s.status === 'active');
  return (
    <>
      <div className="center" style={{ maxWidth: 720, margin: '0 auto 26px' }}><h1>⭐ Ballose Premium</h1><p className="muted" style={{ fontSize: 17 }}>Play ad-free, unlock exclusive cosmetics and premium events. Ballose stays free for everyone — Premium is a thank-you that keeps the lights on.</p>
        <div className="row" style={{ justifyContent: 'center' }}><select className="select" style={{ width: 200 }} value={cur} onChange={(e) => setCur(e.target.value)} aria-label="Currency">{CURRENCIES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}</select>
          {data?.providers?.length > 1 && <select className="select" style={{ width: 180 }} value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Payment method">{data.providers.map((p: string) => <option key={p} value={p}>{p === 'chapa' ? 'telebirr / CBE Birr / card (Chapa)' : p === 'stripe' ? 'Card (Stripe)' : p === 'sandbox' ? 'Test payment (sandbox)' : p}</option>)}</select>}</div>
      </div>
      <ErrorBox error={err} />
      {active && <div className="alert ok" style={{ maxWidth: 720, margin: '0 auto 20px' }}>✅ You're Premium ({active.plan_name}) until {dateTime(active.current_period_end)}.{!active.cancel_at_period_end && <button className="btn ghost sm" onClick={async () => { if (confirm('Cancel at the end of this period?')) { await api(`/me/subscriptions/${active.id}/cancel`, { body: {} }); billing.reload(); toast('Subscription will end at period end'); } }}>Cancel renewal</button>}</div>}
      {!data?.providers?.length && <div className="alert" style={{ maxWidth: 720, margin: '0 auto 20px' }}>Payments aren't available in {cur} yet. Try another currency.</div>}
      <div className="grid cols-3" style={{ maxWidth: 1000, margin: '0 auto' }}>
        {data?.plans?.map((p: any) => <div key={p.code} className="card pad-lg" style={{ borderColor: p.code === 'premium_year' ? 'var(--primary)' : undefined }}>
          {p.code === 'premium_year' && <span className="chip on">Best value</span>}
          <h2 style={{ marginTop: 8 }}>{p.name}</h2>
          <div style={{ fontSize: 34, fontWeight: 900, margin: '10px 0' }}>{p.amount_minor === null ? '—' : p.amount_minor === 0 ? 'Free' : money(p.amount_minor, p.currency)}<span className="small muted">{p.interval === 'month' ? '/month' : p.interval === 'year' ? '/year' : ''}</span></div>
          <ul className="small muted" style={{ paddingLeft: 18 }}>{p.features.map((f: string) => <li key={f} style={{ margin: '6px 0' }}>{f}</li>)}</ul>
          {p.code === 'free' ? <Link href="/games" className="btn secondary" style={{ width: '100%' }}>Play free</Link> : !me ? <Link href="/register" className="btn" style={{ width: '100%' }}>Sign up to subscribe</Link>
            : <button className="btn" style={{ width: '100%' }} disabled={!!active || !provider || p.amount_minor === null} onClick={() => buy(p.code)}>{active ? 'Active' : 'Subscribe'}</button>}
        </div>)}
      </div>
      {me?.isMinor && <p className="center small muted" style={{ marginTop: 16 }}>Players under 18 need a parent or guardian to approve purchases.</p>}
      <p className="center tiny faint" style={{ marginTop: 20 }}>Prices include applicable taxes where required. Cancel any time — you keep Premium until the end of the paid period. Points, XP and items have no cash value.</p>
      {billing.data?.payments?.length ? <div className="card section" style={{ maxWidth: 1000, margin: '30px auto 0' }}><h3>Payment history</h3><table className="table"><tbody>{billing.data.payments.map((p: any) => <tr key={p.id}><td>{dateTime(p.created_at)}</td><td>{p.purpose.replace('_', ' ')} {p.purpose_ref}</td><td>{money(p.amount_minor, p.currency)}</td><td><span className="chip">{p.status}</span></td></tr>)}</tbody></table></div> : null}
    </>
  );
}
export default function Page() { return <Suspense><Premium /></Suspense>; }
