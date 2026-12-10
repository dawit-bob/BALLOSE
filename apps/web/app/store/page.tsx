'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ErrorBox, useToast } from '../../components/ui';
import { money } from '../../lib/format';

function Store() {
  const { me } = useAuth();
  const toast = useToast();
  const sp = useSearchParams();
  const { data, reload } = useApi<any>('/store');
  const plans = useApi<any>('/plans?currency=USD');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (sp.get('result') === 'success') { toast('Item added to your collection!'); reload(); } }, [sp]);
  const buy = async (code: string) => { setErr(null); try { const r = await api('/checkout/item', { body: { itemCode: code, provider: plans.data?.providers?.[0] } }); window.location.href = r.checkoutUrl; } catch (e: any) { setErr(e.message); } };
  return (
    <>
      <div className="page-head"><div><h1>🛍️ Store</h1><p>Cosmetic items only — they change how you look, never how you score. Most items are earned by playing.</p></div><Link href="/passport" className="btn secondary">My collection</Link></div>
      <ErrorBox error={err} />
      <div className="grid cols-4">{data?.items?.map((it: any) => <div key={it.code} className="card">
        <div style={{ fontSize: 40, height: 64, display: 'grid', placeItems: 'center', borderRadius: 12, background: it.asset.bg ?? it.asset.color ?? 'var(--card2)' }}>{it.asset.emoji ?? (it.kind === 'frame' ? '🖼️' : it.kind === 'theme' ? '🎨' : '🏷️')}</div>
        <h3 style={{ marginTop: 10 }}>{it.name}</h3><div className="tiny faint">{it.kind}</div>
        <div style={{ marginTop: 10 }}>{it.owned ? <span className="chip good">Owned</span> : it.unlock_level ? <span className="chip">Unlocks at level {it.unlock_level}</span> : it.premium_only && it.price_minor === null ? <Link href="/premium" className="chip warn">⭐ Premium perk</Link>
          : it.price_minor !== null ? (me ? <button className="btn sm" onClick={() => buy(it.code)}>{money(it.price_minor, it.currency)}</button> : <Link href="/login" className="btn sm">Sign in</Link>) : null}</div>
      </div>)}</div>
      <p className="tiny faint center" style={{ marginTop: 24 }}>Purchases are final except where required by law. Items have no cash value and can't be traded.</p>
    </>
  );
}
export default function Page() { return <Suspense><Store /></Suspense>; }
