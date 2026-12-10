'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { RequireAuth } from '../../../components/RequireAuth';
import { ErrorBox, Loading } from '../../../components/ui';
import { money } from '../../../lib/format';

/** Test-mode hosted checkout (dev/staging only). Real providers redirect to their own pages instead. */
function Sandbox() {
  const sp = useSearchParams();
  const router = useRouter();
  const id = sp.get('payment');
  const { data: p, error } = useApi<any>(id ? `/payments/${id}` : null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!p) return <Loading h={200} />;
  const back = p.purpose === 'subscription' ? '/premium' : p.purpose === 'invoice' ? '/business' : '/store';
  const go = async (outcome: 'succeeded' | 'failed') => { setBusy(true); await api(`/payments/sandbox/${id}/complete`, { body: { outcome } }); router.push(`${back}?payment=${id}&result=${outcome === 'succeeded' ? 'success' : 'cancelled'}`); };
  return (
    <div className="card pad-lg" style={{ maxWidth: 460, margin: '30px auto' }}>
      <div className="chip warn">TEST MODE — no real money moves</div>
      <h1 style={{ marginTop: 12 }}>Sandbox checkout</h1>
      <p className="muted">{p.purpose.replace('_', ' ')}: <b>{p.purpose_ref}</b></p>
      <div style={{ fontSize: 34, fontWeight: 900 }}>{money(p.amount_minor, p.currency)}</div>
      <p className="small muted">In production this page is the payment provider's hosted checkout (Stripe for cards, Chapa for telebirr/CBE Birr). Ballose never sees card numbers.</p>
      <div className="row"><button className="btn" disabled={busy || p.status !== 'pending'} onClick={() => go('succeeded')}>Simulate success</button><button className="btn secondary" disabled={busy || p.status !== 'pending'} onClick={() => go('failed')}>Simulate failure</button></div>
      {p.status !== 'pending' && <p className="alert" style={{ marginTop: 12 }}>This payment is already {p.status}.</p>}
    </div>
  );
}
export default function Page() { return <RequireAuth><Suspense><Sandbox /></Suspense></RequireAuth>; }
