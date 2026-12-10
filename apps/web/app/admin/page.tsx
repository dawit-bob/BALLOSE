'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RequireAuth } from '../../components/RequireAuth';
import { BarChart, LineChart, Stat, Tabs, useToast, Empty, Loading, ErrorBox } from '../../components/ui';
import { money, num, dateTime, ago, flag } from '../../lib/format';

type Tab = 'overview' | 'users' | 'games' | 'content' | 'campaigns' | 'reports' | 'fraud' | 'finance' | 'tenants' | 'audit' | 'support';

function Overview() {
  const k = useApi<any>('/admin/overview');
  const [days, setDays] = useState(30);
  const a = useApi<any>(`/admin/analytics?days=${days}`, [days]);
  if (k.error) return <ErrorBox error={k.error} />;
  if (!k.data) return <Loading />;
  const d = k.data;
  return <div className="stack">
    <div className="grid cols-4">
      <Stat k="DAU" v={num(d.dau)} /><Stat k="MAU" v={num(d.mau)} /><Stat k="Users" v={num(d.users_total)} sub={`+${d.signups_today} today`} /><Stat k="Sessions today" v={num(d.sessions_today)} />
      <Stat k="Premium" v={num(d.premium_users)} /><Stat k="Revenue (30d)" v={money(d.revenue_30d_minor)} sub="all currencies, minor units summed" /><Stat k="Open reports" v={num(d.open_reports)} /><Stat k="Flagged sessions" v={num(d.flagged_sessions)} />
    </div>
    <div className="card"><b>Review queues:</b> <span className="chip">{d.games_in_review} game builds</span> <span className="chip">{d.quizzes_in_review} quizzes</span> <span className="chip">{d.campaigns_in_review} campaigns</span> <span className="chip">{d.open_disputes} disputes</span> <span className="chip">{d.open_tickets} support tickets</span></div>
    <div className="row">{[7, 30, 90].map((n) => <button key={n} className={`chip ${days === n ? 'on' : ''}`} onClick={() => setDays(n)}>{n} days</button>)}</div>
    {a.data && <>
      <div className="grid cols-2">
        <div className="card"><h3>Daily active users & signups</h3><LineChart data={a.data.activity} x="day" ys={[{ key: 'dau', color: '#7c5cff', label: 'DAU' }, { key: 'signups', color: '#34d399', label: 'Signups' }]} /></div>
        <div className="card"><h3>Sessions per day</h3><BarChart data={a.data.activity} x="day" y="sessions" color="#22d3ee" /></div>
      </div>
      <div className="grid cols-4">
        <Stat k="D1 retention" v={`${a.data.retention?.d1 ?? 0}%`} sub={`cohort ${a.data.retention?.cohort_size ?? 0}`} /><Stat k="D7 retention" v={`${a.data.retention?.d7 ?? 0}%`} /><Stat k="D30 retention" v={`${a.data.retention?.d30 ?? 0}%`} />
        <Stat k="Paywall → subscriber" v={a.data.funnel?.paywall_viewers ? `${Math.round((a.data.funnel.new_subscribers / a.data.funnel.paywall_viewers) * 100)}%` : '—'} sub={`${a.data.funnel?.new_subscribers ?? 0} new subs`} />
      </div>
      <div className="grid cols-2">
        <div className="card"><h3>Top games</h3><table className="table"><thead><tr><th>Game</th><th>Sessions</th><th>Players</th><th>Avg</th><th>Completion</th></tr></thead><tbody>{a.data.topGames.map((g: any) => <tr key={g.slug}><td>{g.title}</td><td>{num(g.sessions)}</td><td>{num(g.players)}</td><td>{g.avg_s ?? '—'}s</td><td>{Math.round(g.completion * 100)}%</td></tr>)}</tbody></table></div>
        <div className="stack">
          <div className="card"><h3>Revenue by source</h3>{a.data.revenue.length ? a.data.revenue.map((r: any, i: number) => <div key={i} className="spread small" style={{ padding: '4px 0' }}><span>{r.source} ({r.currency})</span><b>{money(r.net_minor, r.currency)}</b></div>) : <p className="muted small">No revenue in this period.</p>}</div>
          <div className="card"><h3>Engagement</h3><div className="grid cols-3">{Object.entries(a.data.engagement ?? {}).map(([k2, v]) => <Stat key={k2} k={k2.replace(/_/g, ' ')} v={num(v as number)} />)}</div></div>
          <div className="card"><h3>Ads</h3><div className="small">{num(a.data.ads?.impressions)} impressions · {num(a.data.ads?.clicks)} clicks · {num(a.data.ads?.rewarded_completions)} rewarded</div></div>
          <div className="card"><h3>Top countries</h3><div className="row wrap">{a.data.geo.map((g: any) => <span key={g.country} className="chip">{flag(g.country)} {g.country} {num(g.players)}</span>)}</div></div>
        </div>
      </div></>}
  </div>;
}

function Users() {
  const toast = useToast(); const { me } = useAuth();
  const [q, setQ] = useState('');
  const { data, reload } = useApi<any[]>(`/admin/users?limit=100${q ? `&q=${encodeURIComponent(q)}` : ''}`, [q]);
  const update = async (id: string, body: any) => { const reason = prompt('Reason (recorded in the audit log):'); if (!reason) return; try { await api(`/admin/users/${id}`, { method: 'PATCH', body: { ...body, reason } }); toast('Updated'); reload(); } catch (e: any) { toast(e.message); } };
  return <div className="card table-wrap"><input className="input" style={{ maxWidth: 300, marginBottom: 10 }} placeholder="Search username or email" value={q} onChange={(e) => setQ(e.target.value)} />
    <table className="table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Level</th><th>Joined</th><th>Actions</th></tr></thead><tbody>{data?.map((u) => <tr key={u.id}>
      <td><Link href={`/u/${u.username}`}><b>{u.username}</b></Link><div className="tiny faint">{u.email} {u.is_minor && '· minor'} {u.is_premium && '· ⭐'} {u.mfa_enabled && '· 2FA'}</div></td>
      <td><select className="select" style={{ width: 130 }} value={u.role} onChange={(e) => update(u.id, { role: e.target.value })} disabled={u.id === me?.id}>{['player', 'creator', 'developer', 'business', 'moderator', 'admin', 'superadmin'].map((r) => <option key={r}>{r}</option>)}</select></td>
      <td><span className={`chip ${u.status === 'active' ? 'good' : 'bad'}`}>{u.status}</span></td><td>{u.level}</td><td>{ago(u.created_at)}</td>
      <td className="row">{u.status === 'active' ? <button className="btn sm danger" disabled={u.id === me?.id} onClick={() => update(u.id, { status: 'suspended' })}>Suspend</button> : <button className="btn sm" onClick={() => update(u.id, { status: 'active' })}>Reinstate</button>}{u.is_minor && <button className="btn sm ghost" onClick={() => update(u.id, { parentalConsent: true })}>Record parental consent</button>}</td></tr>)}</tbody></table></div>;
}

function Games() {
  const toast = useToast();
  const [status, setStatus] = useState('in_review');
  const { data, reload } = useApi<any[]>(`/admin/games${status ? `?status=${status}` : ''}`, [status]);
  const review = async (vid: string, decision: string) => { const notes = prompt(decision === 'approve' ? 'Notes for the developer (optional)' : 'Why is this rejected? (sent to developer)') ?? ''; if (decision === 'reject' && !notes) return; try { await api(`/admin/versions/${vid}/review`, { body: { decision, notes } }); toast('Done'); reload(); } catch (e: any) { toast(e.message); } };
  const patch = async (id: string, body: any) => { try { await api(`/admin/games/${id}`, { method: 'PATCH', body }); reload(); } catch (e: any) { toast(e.message); } };
  return <div className="card table-wrap"><div className="row" style={{ marginBottom: 10 }}>{['in_review', 'published', 'draft', 'rejected', 'archived', ''].map((s) => <button key={s} className={`chip ${status === s ? 'on' : ''}`} onClick={() => setStatus(s)}>{s || 'all'}</button>)}</div>
    {data?.length ? <table className="table"><thead><tr><th>Game</th><th>Licence</th><th>Status</th><th>Plays</th><th>Pending build</th><th /></tr></thead><tbody>{data.map((g) => { const pv = g.versions?.find((v: any) => v.status === 'in_review'); return <tr key={g.id}>
      <td><b>{g.title}</b><div className="tiny faint">{g.developer_name} · {g.category} · {g.age_rating}</div></td><td>{g.license_type}{g.license_ref && <div className="tiny faint">{g.license_ref}</div>}</td><td><span className="chip">{g.status}</span></td><td>{num(g.play_count)}</td>
      <td>{pv ? <><a href={pv.entry_url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>v{pv.version} ↗</a><div className="tiny faint">{pv.changelog}</div></> : '—'}</td>
      <td className="row">{pv && <><button className="btn sm" onClick={() => review(pv.id, 'approve')}>Approve</button><button className="btn sm danger" onClick={() => review(pv.id, 'reject')}>Reject</button></>}
        <button className="btn sm ghost" onClick={() => patch(g.id, { featured: !g.featured })}>{g.featured ? '★ Unfeature' : '☆ Feature'}</button>{g.status === 'published' ? <button className="btn sm ghost" onClick={() => patch(g.id, { status: 'archived' })}>Archive</button> : g.status === 'archived' && <button className="btn sm ghost" onClick={() => patch(g.id, { status: 'published' })}>Restore</button>}</td></tr>; })}</tbody></table> : <Empty>Nothing in this queue.</Empty>}</div>;
}

function Content() {
  const toast = useToast();
  const { data, reload } = useApi<any[]>('/admin/quizzes?status=pending');
  const review = async (id: string, decision: string) => { const notes = decision === 'reject' ? prompt('Reason (sent to creator)') ?? '' : ''; if (decision === 'reject' && !notes) return; await api(`/admin/quizzes/${id}/review`, { body: { decision, notes } }); toast('Done'); reload(); };
  return data?.length ? <div className="stack">{data.map((q) => <div key={q.id} className="card">
    <div className="spread"><div><h3>{q.title}</h3><div className="small muted">by @{q.creator} · {q.kind} · rated {q.age_rating}{q.ai_generated && ' · ✨ AI-generated — check facts carefully'}</div></div><div className="row"><button className="btn sm" onClick={() => review(q.id, 'approve')}>Approve</button><button className="btn sm danger" onClick={() => review(q.id, 'reject')}>Reject</button></div></div>
    <ol className="small" style={{ marginTop: 10 }}>{q.questions?.map((x: any) => <li key={x.position} style={{ marginBottom: 6 }}><b>{x.prompt}</b><div className="muted">{x.choices.map((c: string, i: number) => <span key={i} style={{ marginRight: 10, color: i === x.correct_index ? 'var(--good)' : undefined, fontWeight: i === x.correct_index ? 800 : 400 }}>{i === x.correct_index ? '✓ ' : ''}{c}</span>)}</div>{x.explanation && <div className="faint">{x.explanation}</div>}</li>)}</ol>
  </div>)}</div> : <Empty>No quizzes waiting for review.</Empty>;
}

function Campaigns() {
  const toast = useToast();
  const { data, reload } = useApi<any[]>('/admin/campaigns');
  const review = async (id: string, decision: string) => { const notes = decision === 'reject' ? prompt('Reason') ?? '' : ''; await api(`/admin/campaigns/${id}/review`, { body: { decision, notes } }); toast('Done'); reload(); };
  return data?.length ? <div className="card table-wrap"><table className="table"><thead><tr><th>Campaign</th><th>Org</th><th>Status</th><th>Budget</th><th>Data collection</th><th /></tr></thead><tbody>{data.map((c) => <tr key={c.id}>
    <td><b>{c.name}</b><div className="tiny faint">{c.kind}</div></td><td>{c.org_name} {c.verified ? '✓' : ''}</td><td><span className="chip">{c.status}</span></td><td>{money(c.budget_cents, c.currency)}</td>
    <td className="small">{c.lead_fields?.length ? <>{c.lead_fields.join(', ')}<div className="tiny faint">“{c.consent_text}”</div></> : 'none'}</td>
    <td className="row">{c.status === 'pending_review' && <><button className="btn sm" onClick={() => review(c.id, 'approve')}>Approve</button><button className="btn sm danger" onClick={() => review(c.id, 'reject')}>Reject</button></>}</td></tr>)}</tbody></table></div> : <Empty>No campaigns.</Empty>;
}

function Reports() {
  const toast = useToast();
  const { data, reload } = useApi<any[]>('/admin/reports');
  const disputes = useApi<any[]>('/admin/disputes');
  const resolve = async (id: string, action: string) => { const notes = prompt('Resolution notes (audited)'); if (!notes) return; try { await api(`/admin/reports/${id}/resolve`, { body: { action, notes } }); toast('Resolved'); reload(); } catch (e: any) { toast(e.message); } };
  return <div className="stack"><div className="card table-wrap"><h3>Reports</h3>{data?.length ? <table className="table"><tbody>{data.map((r) => <tr key={r.id}>
    <td>{r.reason === 'child_safety' ? <span className="chip bad">CHILD SAFETY</span> : <span className="chip">{r.reason}</span>}</td><td>{r.target_type} <span className="tiny faint">{r.target_id}</span><div className="small muted">{r.details}</div></td><td className="small">by @{r.reporter} · {ago(r.created_at)}</td>
    <td className="row"><button className="btn sm ghost" onClick={() => resolve(r.id, 'dismiss')}>Dismiss</button><button className="btn sm secondary" onClick={() => resolve(r.id, 'hide_content')}>Hide content</button>{r.target_type === 'user' && <><button className="btn sm secondary" onClick={() => resolve(r.id, 'warn_user')}>Warn</button><button className="btn sm danger" onClick={() => resolve(r.id, 'suspend_user')}>Suspend</button></>}</td></tr>)}</tbody></table> : <Empty>No open reports.</Empty>}</div>
    <div className="card"><h3>Tournament disputes</h3>{disputes.data?.length ? disputes.data.map((d) => <div key={d.id} className="spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><div><b>@{d.username}</b> · {d.tournament}<div className="small muted">{d.reason}</div></div><div className="row">{['upheld', 'rejected'].map((dec) => <button key={dec} className="btn sm secondary" onClick={async () => { const resolution = prompt('Resolution'); if (resolution) { await api(`/admin/disputes/${d.id}/resolve`, { body: { decision: dec, resolution } }); disputes.reload(); } }}>{dec}</button>)}</div></div>) : <p className="muted small">No open disputes.</p>}</div></div>;
}

function Fraud() {
  const toast = useToast();
  const { data, reload } = useApi<any[]>('/admin/fraud');
  const review = async (id: string, decision: string) => { await api(`/admin/sessions/${id}/review`, { body: { decision } }); toast('Reviewed'); reload(); };
  return data?.length ? <div className="card table-wrap"><p className="small muted">Scores flagged by server-side plausibility checks. They don't count anywhere until a moderator marks them valid.</p><table className="table"><thead><tr><th>Player</th><th>Game</th><th>Score</th><th>Duration</th><th>Reason</th><th>Player flags</th><th /></tr></thead><tbody>{data.map((s) => <tr key={s.id}>
    <td>{s.username ?? 'guest'}</td><td>{s.game}</td><td><b>{num(s.score)}</b></td><td>{Math.round((new Date(s.ended_at).getTime() - new Date(s.started_at).getTime()) / 1000)}s</td><td><span className="chip warn">{s.flag_reason}</span></td><td>{s.user_flag_count}</td>
    <td className="row"><button className="btn sm" onClick={() => review(s.id, 'valid')}>Valid</button><button className="btn sm danger" onClick={() => review(s.id, 'rejected')}>Reject</button></td></tr>)}</tbody></table></div> : <Empty>No flagged sessions. 🎉</Empty>;
}

function Finance() {
  const toast = useToast();
  const payments = useApi<any[]>('/admin/payments');
  const ledger = useApi<any[]>('/admin/revenue');
  const orgs = useApi<any[]>('/admin/orgs');
  const [acc, setAcc] = useState({ period: new Date().toISOString().slice(0, 7), ad: '', pool: '' });
  return <div className="stack">
    <div className="card"><h3>Revenue-share accrual</h3><p className="small muted">Enter the month's ad revenue and subscription pool (in cents). They're split across marketplace games by share of valid play time, then each developer's contractual share applies.</p>
      <div className="row wrap"><input className="input" style={{ width: 120 }} value={acc.period} onChange={(e) => setAcc({ ...acc, period: e.target.value })} /><input className="input" style={{ width: 180 }} placeholder="Ad revenue (cents)" value={acc.ad} onChange={(e) => setAcc({ ...acc, ad: e.target.value })} /><input className="input" style={{ width: 200 }} placeholder="Subscription pool (cents)" value={acc.pool} onChange={(e) => setAcc({ ...acc, pool: e.target.value })} />
        <button className="btn" onClick={async () => { try { const r = await api('/admin/revenue/accrue', { body: { period: acc.period, adRevenueMinor: Number(acc.ad || 0), subscriptionPoolMinor: Number(acc.pool || 0) } }); toast(`${r.rows} ledger rows`); ledger.reload(); } catch (e: any) { toast(e.message); } }}>Accrue</button></div>
      {ledger.data?.length ? <table className="table" style={{ marginTop: 12 }}><tbody>{ledger.data.map((r) => <tr key={r.id}><td>{r.period}</td><td>{r.org}</td><td>{r.game}</td><td>{r.source}</td><td>{money(r.developer_minor, r.currency)}</td><td><span className="chip">{r.status}</span></td><td>{r.status !== 'paid' && <button className="btn sm secondary" onClick={async () => { await api(`/admin/revenue/${r.id}/status`, { body: { status: r.status === 'accrued' ? 'approved' : 'paid' } }); ledger.reload(); }}>{r.status === 'accrued' ? 'Approve' : 'Mark paid'}</button>}</td></tr>)}</tbody></table> : null}</div>
    <div className="card table-wrap"><h3>Organizations</h3><table className="table"><tbody>{orgs.data?.map((o) => <tr key={o.id}><td><b>{o.name}</b> <span className="tiny faint">{o.kind}</span></td><td>@{o.owner}</td><td>{o.games} games</td><td>{o.revenue_share_pct}%</td><td>{o.verified ? <span className="chip good">verified</span> : <button className="btn sm" onClick={async () => { await api(`/admin/orgs/${o.id}`, { method: 'PATCH', body: { verified: true } }); orgs.reload(); }}>Verify</button>}</td></tr>)}</tbody></table></div>
    <div className="card table-wrap"><h3>Payments</h3><table className="table"><tbody>{payments.data?.map((p) => <tr key={p.id}><td>{dateTime(p.created_at)}</td><td>{p.username ?? p.org}</td><td>{p.purpose} {p.purpose_ref}</td><td>{money(p.amount_minor, p.currency)}{p.refunded_minor ? <div className="tiny faint">refunded {money(p.refunded_minor, p.currency)}</div> : null}</td><td>{p.provider}</td><td><span className="chip">{p.status}</span></td>
      <td>{['succeeded', 'partially_refunded'].includes(p.status) && <button className="btn sm ghost" onClick={async () => { const reason = prompt('Refund reason'); if (!reason) return; try { await api(`/admin/payments/${p.id}/refund`, { body: { reason, manual: p.provider === 'chapa' } }); toast('Refunded'); payments.reload(); } catch (e: any) { toast(e.message); } }}>Refund</button>}</td></tr>)}</tbody></table></div>
  </div>;
}

function Tenants() {
  const toast = useToast();
  const { data, reload } = useApi<any[]>('/admin/tenants');
  const [f, setF] = useState({ slug: '', name: '', domains: '', primaryColor: '#e11d48' });
  return <div className="stack"><div className="card table-wrap"><table className="table"><thead><tr><th>Tenant</th><th>Domains</th><th>Owner</th><th>Users</th><th>Status</th></tr></thead><tbody>{data?.map((t) => <tr key={t.id}><td><b>{t.name}</b><div className="tiny faint">{t.slug}</div></td><td className="small">{t.domains.join(', ')}</td><td>{t.owner_org ?? '—'}</td><td>{num(t.users)}</td>
    <td><select className="select" style={{ width: 120 }} value={t.status} onChange={async (e) => { await api(`/admin/tenants/${t.id}`, { method: 'PATCH', body: { status: e.target.value } }); reload(); }}>{['active', 'trial', 'suspended'].map((s) => <option key={s}>{s}</option>)}</select></td></tr>)}</tbody></table></div>
    <div className="card" style={{ maxWidth: 620 }}><h3>New white-label tenant</h3><div className="field-row"><input className="input" placeholder="slug" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} /><input className="input" placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <input className="input" style={{ marginTop: 8 }} placeholder="Domains (comma separated)" value={f.domains} onChange={(e) => setF({ ...f, domains: e.target.value })} />
      <button className="btn" style={{ marginTop: 10 }} onClick={async () => { try { await api('/admin/tenants', { body: { slug: f.slug, name: f.name, domains: f.domains.split(',').map((d) => d.trim()).filter(Boolean), branding: { primaryColor: f.primaryColor } } }); toast('Tenant created'); reload(); } catch (e: any) { toast(e.message); } }}>Create tenant</button></div></div>;
}

function Audit() {
  const { data } = useApi<any[]>('/admin/audit?limit=100');
  return <div className="card table-wrap"><table className="table"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody>{data?.map((a) => <tr key={a.id}><td className="small">{dateTime(a.ts)}</td><td>{a.actor ?? 'system'}</td><td><code>{a.action}</code></td><td className="small">{a.target_type} {String(a.target_id ?? '').slice(0, 12)}</td><td className="tiny faint" style={{ maxWidth: 360 }}>{JSON.stringify(a.meta).slice(0, 160)}</td></tr>)}</tbody></table></div>;
}

function Support() {
  const toast = useToast();
  const { data, reload } = useApi<any[]>('/admin/support');
  return data?.length ? <div className="stack">{data.map((t) => <div key={t.id} className="card"><div className="spread"><div><b>{t.subject}</b> <span className="small muted">— {t.username ?? t.email} · {ago(t.created_at)}</span></div><span className="chip">{t.status}</span></div><p className="small" style={{ whiteSpace: 'pre-wrap' }}>{t.body}</p>
    {t.status !== 'resolved' && <button className="btn sm" onClick={async () => { const reply = prompt('Reply to the player (sent as a notification)') ?? undefined; await api(`/admin/support/${t.id}`, { method: 'PATCH', body: { status: 'resolved', reply } }); toast('Resolved'); reload(); }}>Reply & resolve</button>}</div>)}</div> : <Empty>No tickets.</Empty>;
}

function Admin() {
  const { me } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const tabs: { id: Tab; label: string }[] = [{ id: 'overview', label: '📊 Overview' }, { id: 'users', label: '👤 Users' }, { id: 'games', label: '🎮 Games' }, { id: 'content', label: '❓ Content' }, { id: 'campaigns', label: '💼 Campaigns' }, { id: 'reports', label: '🚩 Reports' }, { id: 'fraud', label: '🕵️ Anti-cheat' }, { id: 'support', label: '🎧 Support' },
    ...(['admin', 'superadmin'].includes(me!.role) ? [{ id: 'finance' as Tab, label: '💰 Finance' }, { id: 'audit' as Tab, label: '📜 Audit log' }] : []), ...(me!.role === 'superadmin' ? [{ id: 'tenants' as Tab, label: '🏢 Tenants' }] : [])];
  return <>
    <div className="page-head"><div><h1>🛡️ Control center</h1><p>Signed in as {me!.role}. Every action here is recorded in the audit log.</p></div>{!me!.mfaEnabled && <Link href="/settings" className="chip warn">⚠️ Enable 2FA — required in production</Link>}</div>
    <Tabs value={tab} onChange={setTab} tabs={tabs} />
    {tab === 'overview' && <Overview />}{tab === 'users' && <Users />}{tab === 'games' && <Games />}{tab === 'content' && <Content />}{tab === 'campaigns' && <Campaigns />}
    {tab === 'reports' && <Reports />}{tab === 'fraud' && <Fraud />}{tab === 'finance' && <Finance />}{tab === 'tenants' && <Tenants />}{tab === 'audit' && <Audit />}{tab === 'support' && <Support />}
  </>;
}
export default function Page() { return <RequireAuth roles={['moderator', 'admin', 'superadmin']}><Admin /></RequireAuth>; }
