'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RequireAuth } from '../../components/RequireAuth';
import { OrgSetup } from '../../components/OrgSetup';
import { BarChart, ErrorBox, Modal, Stat, Tabs, useToast, Empty } from '../../components/ui';
import { money, num, dateTime } from '../../lib/format';



const CATS = ['arcade', 'action', 'puzzle', 'memory', 'word', 'sports', 'football', 'basketball', 'racing', 'trivia', 'brain', 'educational', 'strategy', 'simulation', 'board', 'card', 'party', 'casual', 'music'];

function Developer() {
  const toast = useToast();
  const orgs = useApi<any[]>('/me/orgs');
  const org = orgs.data?.find((o) => o.kind === 'developer');
  const games = useApi<any[]>(org ? '/dev/games' : null);
  const revenue = useApi<any>(org ? '/dev/revenue' : null);
  const agreements = useApi<any[]>(org ? '/dev/agreements' : null);
  const [tab, setTab] = useState<'games' | 'revenue' | 'sdk'>('games');
  const [newGame, setNewGame] = useState(false);
  const [g, setG] = useState<any>({ title: '', slug: '', shortDescription: '', description: '', instructions: '', category: 'arcade', tags: '', ageRating: 'E', difficulty: 'medium', orientation: 'any', coverUrl: '', scoreDirection: 'desc', maxScorePerSecond: 1000, rightsConfirmation: false });
  const [submitFor, setSubmitFor] = useState<any>(null);
  const [ver, setVer] = useState({ version: '1.0.0', entryUrl: '', changelog: '', file: null as File | null });
  const [stats, setStats] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  if (orgs.data && !org) return <OrgSetup kind="developer" onDone={() => orgs.reload()} />;
  if (!org) return null;
  const create = async () => { setErr(null); try { await api('/dev/games', { body: { ...g, tags: g.tags.split(',').map((t: string) => t.trim()).filter(Boolean), coverUrl: g.coverUrl || undefined, maxScorePerSecond: Number(g.maxScorePerSecond) } }); setNewGame(false); games.reload(); toast('Game created — now submit a build'); } catch (e: any) { setErr(e.message); } };
  const submit = async () => {
    setErr(null);
    try {
      if (ver.file) { const fd = new FormData(); fd.append('build', ver.file); await api(`/dev/games/${submitFor.id}/builds?version=${encodeURIComponent(ver.version)}&changelog=${encodeURIComponent(ver.changelog)}`, { form: fd }); }
      else await api(`/dev/games/${submitFor.id}/versions`, { body: { version: ver.version, entryUrl: ver.entryUrl, changelog: ver.changelog } });
      setSubmitFor(null); games.reload(); toast('Submitted for review');
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <>
      <div className="page-head"><div><h1>🛠️ Developer portal</h1><p>{org.name} {org.verified ? <span className="chip good">Verified</span> : <span className="chip">Unverified</span>} · Revenue share {org.revenue_share_pct}%</p></div><button className="btn" onClick={() => setNewGame(true)}>＋ New game</button></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'games', label: 'Games' }, { id: 'revenue', label: 'Revenue & agreements' }, { id: 'sdk', label: 'SDK & guidelines' }]} />
      <ErrorBox error={err} />
      {tab === 'games' && (games.data?.length ? <div className="card table-wrap"><table className="table"><thead><tr><th>Game</th><th>Status</th><th>Plays</th><th>Rating</th><th>Latest version</th><th /></tr></thead><tbody>
        {games.data.map((x) => <tr key={x.id}><td><b>{x.title}</b><div className="tiny faint">/{x.slug}</div></td><td><span className={`chip ${x.status === 'published' ? 'good' : x.status === 'rejected' ? 'bad' : x.status === 'in_review' ? 'warn' : ''}`}>{x.status}</span></td><td>{num(x.play_count)}</td><td>★ {Number(x.rating_avg).toFixed(1)}</td>
          <td>{x.versions?.[0] ? <>{x.versions[0].version} <span className="faint small">({x.versions[0].status})</span>{x.versions[0].review_notes && <div className="tiny faint">Reviewer: {x.versions[0].review_notes}</div>}</> : '—'}</td>
          <td className="row"><button className="btn sm" onClick={() => { setSubmitFor(x); setVer({ version: '1.0.' + (x.versions?.length ?? 0), entryUrl: '', changelog: '', file: null }); }}>Submit build</button><button className="btn sm secondary" onClick={async () => setStats({ game: x, ...(await api(`/dev/games/${x.id}/stats`)) })}>Stats</button>{x.status === 'published' && <Link className="btn sm ghost" href={`/games/${x.slug}`}>View</Link>}</td></tr>)}
      </tbody></table></div> : <Empty>No games yet. Create one, then upload a zipped HTML5 build.</Empty>)}
      {tab === 'revenue' && <div className="stack">
        <div className="grid cols-3"><Stat k="Accrued" v={money(revenue.data?.summary.accrued ?? 0)} /><Stat k="Approved" v={money(revenue.data?.summary.approved ?? 0)} /><Stat k="Paid out" v={money(revenue.data?.summary.paid ?? 0)} /></div>
        <div className="card"><h3>Revenue ledger</h3>{revenue.data?.rows.length ? <table className="table"><thead><tr><th>Period</th><th>Game</th><th>Source</th><th>Gross</th><th>Your share</th><th>Status</th></tr></thead><tbody>{revenue.data.rows.map((r: any, i: number) => <tr key={i}><td>{r.period}</td><td>{r.title}</td><td>{r.source}</td><td>{money(r.gross_minor, r.currency)}</td><td><b>{money(r.developer_minor, r.currency)}</b> ({r.share_pct}%)</td><td><span className="chip">{r.status}</span></td></tr>)}</tbody></table> : <p className="muted small">Revenue accrues monthly, split by each game's share of valid play time.</p>}</div>
        <div className="card"><h3>Licensing agreements</h3>{agreements.data?.length ? agreements.data.map((a) => <div key={a.id} className="spread" style={{ padding: '8px 0' }}><span>{a.kind.replace('_', ' ')} {a.game ? `· ${a.game}` : ''}</span><span className="chip">{a.status}</span></div>) : <p className="muted small">No agreements yet. Our partnerships team will contact you once a game is approved.</p>}</div>
        <PayoutForm />
      </div>}
      {tab === 'sdk' && <div className="card" style={{ maxWidth: 820 }}>
        <h2>Integrate the Ballose SDK</h2>
        <p className="muted">Add one script tag. Your game runs in a sandboxed iframe; the SDK talks to Ballose for sessions, scores, saves and battles.</p>
        <pre style={{ background: 'var(--bg2)', padding: 14, borderRadius: 12, overflow: 'auto', fontSize: 13 }}>{`<script src="https://YOUR-BALLOSE-DOMAIN/sdk/ballose-sdk.js"></script>
<script>
  const ctx = await Ballose.init();      // player, branding, locale
  Ballose.gameStart();                   // when gameplay begins
  // ... later
  const verdict = await Ballose.gameOver(score);   // integer score
  await Ballose.save({ level: 3 });      // cloud save
  Ballose.on('pause', pauseGame);        // tab hidden, ads, etc.
</script>`}</pre>
        <h3>Review checklist</h3>
        <ul className="muted small"><li>Zip with <code>index.html</code> at the root, under 100 MB. Allowed: HTML/JS/CSS, images, audio, fonts, WASM, JSON.</li><li>Works on mobile (touch) and desktop; loads in under 5 seconds on 3G where possible.</li><li>No external ads, trackers, links out, or requests for personal data. No gambling mechanics or real-money rewards.</li><li>Age-appropriate content matching the rating you select.</li><li>You own or have licensed every asset. We remove infringing content.</li><li>Set realistic anti-cheat bounds (max score per second) so honest scores are never flagged.</li></ul>
      </div>}
      <Modal open={newGame} onClose={() => setNewGame(false)} title="New game">
        <ErrorBox error={err} />
        <div className="field-row"><div><label className="label">Title</label><input className="input" value={g.title} onChange={(e) => setG({ ...g, title: e.target.value, slug: g.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') })} /></div><div><label className="label">URL slug</label><input className="input" value={g.slug} onChange={(e) => setG({ ...g, slug: e.target.value })} /></div></div>
        <label className="label">Short description</label><input className="input" maxLength={160} value={g.shortDescription} onChange={(e) => setG({ ...g, shortDescription: e.target.value })} />
        <label className="label">How to play</label><textarea className="textarea" value={g.instructions} onChange={(e) => setG({ ...g, instructions: e.target.value })} />
        <div className="field-row">
          <div><label className="label">Category</label><select className="select" value={g.category} onChange={(e) => setG({ ...g, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className="label">Age rating</label><select className="select" value={g.ageRating} onChange={(e) => setG({ ...g, ageRating: e.target.value })}><option value="E">Everyone</option><option value="E10">10+</option><option value="T">Teen</option><option value="M">Mature 18+</option></select></div>
          <div><label className="label">Orientation</label><select className="select" value={g.orientation} onChange={(e) => setG({ ...g, orientation: e.target.value })}><option value="any">Any</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
          <div><label className="label">Score order</label><select className="select" value={g.scoreDirection} onChange={(e) => setG({ ...g, scoreDirection: e.target.value })}><option value="desc">Higher is better</option><option value="asc">Lower is better</option></select></div>
          <div><label className="label">Max score / second</label><input className="input" type="number" value={g.maxScorePerSecond} onChange={(e) => setG({ ...g, maxScorePerSecond: e.target.value })} /></div>
        </div>
        <label className="label">Tags (comma separated)</label><input className="input" value={g.tags} onChange={(e) => setG({ ...g, tags: e.target.value })} />
        <label className="label">Cover image URL (4:3, HTTPS)</label><input className="input" value={g.coverUrl} onChange={(e) => setG({ ...g, coverUrl: e.target.value })} />
        <label className="check"><input type="checkbox" checked={g.rightsConfirmation} onChange={(e) => setG({ ...g, rightsConfirmation: e.target.checked })} /> I confirm we own or have licensed all rights to this game and its assets.</label>
        <button className="btn" onClick={create}>Create game</button>
      </Modal>
      <Modal open={!!submitFor} onClose={() => setSubmitFor(null)} title={`Submit build — ${submitFor?.title ?? ''}`}>
        <ErrorBox error={err} />
        <label className="label">Version</label><input className="input" value={ver.version} onChange={(e) => setVer({ ...ver, version: e.target.value })} />
        <label className="label">Upload .zip build</label><input className="input" type="file" accept=".zip,application/zip" onChange={(e) => setVer({ ...ver, file: e.target.files?.[0] ?? null })} />
        <p className="small muted center">— or —</p>
        <label className="label">Hosted HTTPS URL of index.html</label><input className="input" placeholder="https://cdn.yourstudio.com/game/index.html" value={ver.entryUrl} disabled={!!ver.file} onChange={(e) => setVer({ ...ver, entryUrl: e.target.value })} />
        <label className="label">Changelog</label><textarea className="textarea" value={ver.changelog} onChange={(e) => setVer({ ...ver, changelog: e.target.value })} />
        <button className="btn" style={{ marginTop: 10 }} onClick={submit}>Submit for review</button>
      </Modal>
      <Modal open={!!stats} onClose={() => setStats(null)} title={`Stats — ${stats?.game?.title ?? ''}`}>
        {stats && <><div className="grid cols-3"><Stat k="Launches" v={num(stats.totals.launches)} /><Stat k="Players" v={num(stats.totals.unique_players)} /><Stat k="Flagged" v={num(stats.totals.flagged_sessions)} /></div>
          <h3 style={{ marginTop: 14 }}>Daily launches (30 days)</h3><BarChart data={stats.daily} x="day" y="launches" />
          <table className="table"><thead><tr><th>Day</th><th>Players</th><th>Avg session</th><th>Completion</th></tr></thead><tbody>{stats.daily.slice(-7).map((d: any) => <tr key={d.day}><td>{dateTime(d.day).split(',')[0]}</td><td>{d.players}</td><td>{d.avg_seconds ?? '—'}s</td><td>{Math.round(d.completion_rate * 100)}%</td></tr>)}</tbody></table></>}
      </Modal>
    </>
  );
}

function PayoutForm() {
  const toast = useToast();
  const [f, setF] = useState({ provider: 'stripe_connect', reference: '' });
  const [err, setErr] = useState<string | null>(null);
  return <div className="card"><h3>Payout method</h3><p className="small muted">Enter the account reference from your payout provider (e.g. a Stripe Connect account ID). Never enter raw bank or card numbers here.</p>
    <ErrorBox error={err} /><div className="row"><select className="select" style={{ width: 200 }} value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })}><option value="stripe_connect">Stripe Connect</option><option value="paypal">PayPal</option><option value="mobile_money">Mobile money (via provider)</option><option value="bank_via_provider">Bank (via provider)</option></select>
      <input className="input" placeholder="Provider reference" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /><button className="btn" onClick={async () => { try { await api('/dev/payout-method', { method: 'PUT', body: f }); toast('Payout method saved'); } catch (e: any) { setErr(e.message); } }}>Save</button></div></div>;
}

export default function Page() { return <RequireAuth><Developer /></RequireAuth>; }
