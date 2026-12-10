'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { RequireAuth } from '../../components/RequireAuth';
import { LineChart, ErrorBox, Modal, Stat, Tabs, useToast, Empty } from '../../components/ui';
import { OrgSetup } from '../../components/OrgSetup';
import { money, num, dateTime } from '../../lib/format';

const KINDS: [string, string][] = [['branded_game', '🎮 Branded game (reskin)'], ['sponsored_challenge', '🏟️ Sponsored Daily Arena challenge'], ['sponsored_tournament', '🏆 Sponsored tournament'], ['sponsored_show', '🔴 Sponsored live show'], ['quiz_campaign', '❓ Quiz campaign'], ['seasonal_sponsorship', '🎉 Seasonal event sponsorship'], ['display_ads', '📣 Display placements']];

function Business() {
  const toast = useToast();
  const orgs = useApi<any[]>('/me/orgs');
  const org = orgs.data?.find((o) => o.kind === 'business');
  const camps = useApi<any[]>(org ? '/biz/campaigns' : null);
  const invoices = useApi<any[]>(org ? '/biz/invoices' : null);
  const tenants = useApi<any[]>(org ? '/partner/tenants' : null);
  const plans = useApi<any>('/plans?currency=USD&audience=business');
  const [tab, setTab] = useState<'campaigns' | 'billing' | 'whitelabel'>('campaigns');
  const [open, setOpen] = useState(false);
  const [games, setGames] = useState<any[]>([]);
  const [c, setC] = useState<any>({ name: '', kind: 'branded_game', budget: 500, currency: 'USD', startsAt: '', endsAt: '', brandName: '', primaryColor: '#e11d48', secondaryColor: '#fbbf24', tagline: '', logoUrl: '', gameId: '', landingUrl: '', leadFields: [] as string[], consentText: '' });
  const [an, setAn] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) api('/games?limit=60').then((r) => setGames(r.items)); }, [open]);
  if (orgs.data && !org) return <OrgSetup kind="business" onDone={() => orgs.reload()} />;
  if (!org) return null;
  const create = async () => {
    setErr(null);
    try {
      await api('/biz/campaigns', { body: { name: c.name, kind: c.kind, budgetMinor: Math.round(Number(c.budget) * 100), currency: c.currency, startsAt: c.startsAt ? new Date(c.startsAt).toISOString() : undefined, endsAt: c.endsAt ? new Date(c.endsAt).toISOString() : undefined,
        branding: { brandName: c.brandName || undefined, primaryColor: c.primaryColor, secondaryColor: c.secondaryColor, tagline: c.tagline || undefined, logoUrl: c.logoUrl || undefined }, gameId: c.gameId || undefined, landingUrl: c.landingUrl || undefined, leadFields: c.leadFields, consentText: c.consentText || undefined } });
      setOpen(false); camps.reload(); toast('Campaign saved as draft');
    } catch (e: any) { setErr(e.message); }
  };
  const act = async (id: string, a: string) => { try { await api(`/biz/campaigns/${id}/${a}`, { body: {} }); camps.reload(); toast(`Campaign ${a === 'submit' ? 'submitted for review' : a + 'd'}`); } catch (e: any) { toast(e.message); } };
  const download = async (id: string) => { const r: Response = await api(`/biz/campaigns/${id}/leads.csv`, { raw: true }); const b = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `leads-${id}.csv`; a.click(); };
  return (
    <>
      <div className="page-head"><div><h1>💼 Business portal</h1><p>{org.name} {org.verified ? <span className="chip good">Verified</span> : <span className="chip">Verification pending</span>}</p></div><button className="btn" onClick={() => setOpen(true)}>＋ New campaign</button></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'campaigns', label: 'Campaigns' }, { id: 'billing', label: 'Plans & billing' }, { id: 'whitelabel', label: 'White-label' }]} />
      {tab === 'campaigns' && (camps.data?.length ? <div className="card table-wrap"><table className="table"><thead><tr><th>Campaign</th><th>Status</th><th>Budget</th><th>Impressions</th><th>Plays</th><th>Leads</th><th /></tr></thead><tbody>
        {camps.data.map((x) => <tr key={x.id}><td><b>{x.name}</b><div className="tiny faint">{x.kind.replace(/_/g, ' ')}</div></td><td><span className={`chip ${x.status === 'active' ? 'good' : x.status === 'rejected' ? 'bad' : x.status === 'pending_review' ? 'warn' : ''}`}>{x.status.replace('_', ' ')}</span></td>
          <td>{money(x.budget_minor, x.currency)}</td><td>{num(x.impressions)}</td><td>{num(x.plays)}</td><td>{num(x.leads)}</td>
          <td className="row">{['draft', 'rejected'].includes(x.status) && <button className="btn sm" onClick={() => act(x.id, 'submit')}>Submit</button>}{x.status === 'active' && <button className="btn sm secondary" onClick={() => act(x.id, 'pause')}>Pause</button>}{x.status === 'paused' && <button className="btn sm" onClick={() => act(x.id, 'resume')}>Resume</button>}
            <button className="btn sm ghost" onClick={async () => setAn(await api(`/biz/campaigns/${x.id}/analytics`))}>Analytics</button>{x.leads > 0 && <button className="btn sm ghost" onClick={() => download(x.id)}>Leads CSV</button>}{x.status === 'active' && <Link className="btn sm ghost" href={`/campaign/${x.id}`}>Preview</Link>}</td></tr>)}
      </tbody></table></div> : <Empty>No campaigns yet. Create one — our team reviews every campaign before it goes live (usually within 1 business day).</Empty>)}
      {tab === 'billing' && <div className="stack">
        <div className="grid cols-3">{plans.data?.plans?.map((p: any) => <div key={p.code} className="card"><h3>{p.name}</h3><div style={{ fontSize: 26, fontWeight: 900, margin: '6px 0' }}>{p.amount_minor ? `${money(p.amount_minor, p.currency)}/mo` : 'Custom'}</div><ul className="small muted" style={{ paddingLeft: 18 }}>{p.features.map((f: string) => <li key={f}>{f}</li>)}</ul>
          {p.amount_minor ? <button className="btn sm" onClick={async () => { try { const r = await api('/checkout/subscription', { body: { planCode: p.code, currency: 'USD', provider: plans.data.providers[0], orgId: org.id } }); window.location.href = r.checkoutUrl; } catch (e: any) { toast(e.message); } }}>Subscribe</button> : <Link className="btn sm secondary" href="/support?topic=enterprise">Contact sales</Link>}</div>)}</div>
        <div className="card"><h3>Invoices</h3>{invoices.data?.length ? <table className="table"><tbody>{invoices.data.map((i) => <tr key={i.id}><td>{i.number}</td><td>{dateTime(i.created_at)}</td><td>{money(i.total_minor, i.currency)}</td><td><span className="chip">{i.status}</span></td><td>{i.status === 'open' && <button className="btn sm" onClick={async () => { const r = await api(`/checkout/invoice/${i.id}`, { body: { provider: plans.data.providers[0] } }); window.location.href = r.checkoutUrl; }}>Pay</button>}</td></tr>)}</tbody></table> : <p className="muted small">No invoices.</p>}</div>
      </div>}
      {tab === 'whitelabel' && (tenants.data?.length ? tenants.data.map((t) => <WhiteLabel key={t.id} t={t} onSaved={() => tenants.reload()} />) : <div className="card pad-lg"><h2>Your own branded gaming platform</h2><p className="muted">Telecoms, media companies, schools and brands can run Ballose under their own name and domain — with their own colours, game selection and features, on our infrastructure.</p><Link href="/support?topic=enterprise" className="btn">Talk to sales</Link></div>)}
      <Modal open={open} onClose={() => setOpen(false)} title="New campaign">
        <ErrorBox error={err} />
        <label className="label">Campaign name</label><input className="input" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
        <label className="label">Type</label><select className="select" value={c.kind} onChange={(e) => setC({ ...c, kind: e.target.value })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <div className="field-row"><div><label className="label">Budget</label><input className="input" type="number" min={0} value={c.budget} onChange={(e) => setC({ ...c, budget: e.target.value })} /></div><div><label className="label">Currency</label><select className="select" value={c.currency} onChange={(e) => setC({ ...c, currency: e.target.value })}>{['USD', 'ETB', 'KES', 'EUR'].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><label className="label">Starts</label><input className="input" type="datetime-local" value={c.startsAt} onChange={(e) => setC({ ...c, startsAt: e.target.value })} /></div><div><label className="label">Ends</label><input className="input" type="datetime-local" value={c.endsAt} onChange={(e) => setC({ ...c, endsAt: e.target.value })} /></div></div>
        <h3 style={{ marginTop: 14 }}>Branding</h3>
        <div className="field-row"><div><label className="label">Brand name</label><input className="input" value={c.brandName} onChange={(e) => setC({ ...c, brandName: e.target.value })} /></div><div><label className="label">Primary colour</label><input className="input" type="color" style={{ height: 44 }} value={c.primaryColor} onChange={(e) => setC({ ...c, primaryColor: e.target.value })} /></div><div><label className="label">Accent colour</label><input className="input" type="color" style={{ height: 44 }} value={c.secondaryColor} onChange={(e) => setC({ ...c, secondaryColor: e.target.value })} /></div></div>
        <label className="label">Tagline</label><input className="input" maxLength={120} value={c.tagline} onChange={(e) => setC({ ...c, tagline: e.target.value })} />
        <label className="label">Game to brand (reskin)</label><select className="select" value={c.gameId} onChange={(e) => setC({ ...c, gameId: e.target.value })}><option value="">—</option>{games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
        <label className="label">Landing page URL (optional)</label><input className="input" placeholder="https://" value={c.landingUrl} onChange={(e) => setC({ ...c, landingUrl: e.target.value })} />
        <h3 style={{ marginTop: 14 }}>Lead capture (optional, adults only, opt-in)</h3>
        <div className="row wrap">{['email', 'name', 'phone', 'city'].map((f) => <label key={f} className="check" style={{ margin: 0 }}><input type="checkbox" checked={c.leadFields.includes(f)} onChange={(e) => setC({ ...c, leadFields: e.target.checked ? [...c.leadFields, f] : c.leadFields.filter((x: string) => x !== f) })} /> {f}</label>)}</div>
        {c.leadFields.length > 0 && <><label className="label">Consent text players will see</label><textarea className="textarea" placeholder={`I agree that ${c.brandName || 'Brand'} may contact me about…`} value={c.consentText} onChange={(e) => setC({ ...c, consentText: e.target.value })} /></>}
        <button className="btn" style={{ marginTop: 14 }} onClick={create}>Save draft</button>
      </Modal>
      <Modal open={!!an} onClose={() => setAn(null)} title={`Analytics — ${an?.campaign?.name ?? ''}`}>
        {an && <><div className="grid cols-4"><Stat k="Impressions" v={num(an.totals.impressions)} /><Stat k="Clicks" v={num(an.totals.clicks)} sub={`CTR ${(an.totals.ctr * 100).toFixed(1)}%`} /><Stat k="Plays" v={num(an.totals.plays)} /><Stat k="Leads" v={num(an.totals.leads)} /></div>
          <LineChart data={an.daily} x="day" ys={[{ key: 'impressions', color: '#7c5cff', label: 'Impressions' }, { key: 'plays', color: '#22d3ee', label: 'Plays' }, { key: 'clicks', color: '#fbbf24', label: 'Clicks' }]} />
          {an.sponsored.length ? <><h3>Sponsored events</h3>{an.sponsored.map((s: any) => <div key={s.id} className="small">{s.kind}: {s.title} — {s.participants} participants</div>)}</> : null}</>}
      </Modal>
    </>
  );
}

function WhiteLabel({ t, onSaved }: { t: any; onSaved: () => void }) {
  const toast = useToast();
  const [b, setB] = useState({ name: t.name, primaryColor: t.branding.primaryColor ?? '#7c5cff', accentColor: t.branding.accentColor ?? '#22d3ee', tagline: t.branding.tagline ?? '', logoUrl: t.branding.logoUrl ?? '' });
  const [features, setFeatures] = useState({ battles: true, tournaments: true, liveShows: true, creatorArena: true, ads: true, store: true, ...t.features });
  return <div className="card" style={{ marginBottom: 16 }}>
    <div className="spread"><h2>{t.name}</h2><span className="chip">{t.status}</span></div>
    <p className="small muted">Domains: {t.domains.join(', ') || '—'} · {num(t.users)} users · {num(t.sessions_30d)} sessions (30d) · {t.game_ids ? `${t.game_ids.length} curated games` : 'full catalog'}</p>
    <div className="field-row"><div><label className="label">Name</label><input className="input" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></div><div><label className="label">Primary</label><input type="color" className="input" style={{ height: 44 }} value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} /></div><div><label className="label">Accent</label><input type="color" className="input" style={{ height: 44 }} value={b.accentColor} onChange={(e) => setB({ ...b, accentColor: e.target.value })} /></div></div>
    <label className="label">Tagline</label><input className="input" value={b.tagline} onChange={(e) => setB({ ...b, tagline: e.target.value })} />
    <div className="row wrap" style={{ marginTop: 10 }}>{Object.keys(features).map((k) => <label key={k} className="check" style={{ margin: 0 }}><input type="checkbox" checked={(features as any)[k]} onChange={(e) => setFeatures({ ...features, [k]: e.target.checked })} /> {k}</label>)}</div>
    <button className="btn" style={{ marginTop: 12 }} onClick={async () => { await api(`/partner/tenants/${t.id}`, { method: 'PATCH', body: { name: b.name, branding: { primaryColor: b.primaryColor, accentColor: b.accentColor, tagline: b.tagline, ...(b.logoUrl ? { logoUrl: b.logoUrl } : {}) }, features } }); toast('Saved'); onSaved(); }}>Save</button>
  </div>;
}

export default function Page() { return <RequireAuth><Business /></RequireAuth>; }
