'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, trackEvent } from '../lib/api';
import { useAuth } from '../lib/auth';

/** Renders a house/sponsor ad for a slot. Premium members and opted-out tenants receive no ad from the API. */
export function AdSlot({ slot }: { slot: string }) {
  const { ready, me } = useAuth();
  const [ad, setAd] = useState<any>(null);
  useEffect(() => {
    if (!ready) return;
    api(`/ads/${slot}`).then((r) => { setAd(r.ad); if (r.ad) trackEvent('ad_impression', { slot }, { campaignId: r.ad.campaign?.id }); }).catch(() => setAd(null));
  }, [slot, ready, me?.id]);
  if (!ad) return null;
  const c = ad.campaign;
  const href = c?.landingUrl ? `/campaign/${c.id}` : ad.config?.href ?? '/premium';
  return (
    <div className="card section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, background: c?.branding?.primaryColor ? `linear-gradient(120deg, ${c.branding.primaryColor}, var(--card))` : undefined }}>
      <div><span className="tiny faint">{c ? 'SPONSORED' : 'AD'}</span><div style={{ fontWeight: 800, fontSize: 18 }}>{c?.branding?.tagline ?? c?.name ?? ad.config?.headline}</div></div>
      <Link href={href} className="btn sm" onClick={() => trackEvent('ad_click', { slot }, { campaignId: c?.id })}>{ad.config?.cta ?? 'Learn more'}</Link>
    </div>
  );
}
