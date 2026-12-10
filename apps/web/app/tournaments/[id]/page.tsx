'use client';
import Link from 'next/link';
import { Suspense, use, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Leaderboard, Loading, ErrorBox, Modal, Stat, useToast } from '../../../components/ui';
import { dateTime, scoreFmt, until } from '../../../lib/format';

function Tournament({ id }: { id: string }) {
  const { me, isStaff } = useAuth();
  const toast = useToast();
  const sp = useSearchParams();
  const { data: t, error, reload } = useApi<any>(`/tournaments/${id}`);
  const myTeams = useApi<any[]>(me ? '/me/teams' : null);
  const [code, setCode] = useState(sp.get('code') ?? '');
  const [team, setTeam] = useState('');
  const [dispute, setDispute] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => { if (myTeams.data?.[0]) setTeam(myTeams.data[0].id); }, [myTeams.data]);
  if (error) return <ErrorBox error={error} />;
  if (!t) return <Loading h={400} />;
  const act = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); reload(); } catch (e: any) { toast(e.message); } };
  if (t.requiresCode) return <div className="card pad-lg" style={{ maxWidth: 440, margin: '30px auto' }}><h2>🔒 {t.title}</h2><p className="muted">This is a private tournament. Enter the join code.</p>
    <input className="input" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /><button className="btn" style={{ marginTop: 10 }} onClick={() => act(() => api(`/tournaments/${id}/join`, { body: { joinCode: code } }), 'Joined!')}>Join</button></div>;
  const joined = !!t.me;
  const attemptsLeft = t.attempts_allowed ? t.attempts_allowed - (t.me?.attempts ?? 0) : null;
  return (
    <>
      <div className="card pad-lg" style={{ background: `linear-gradient(120deg, ${t.sponsor_branding?.primaryColor ?? 'rgba(124,92,255,.5)'}, var(--card))` }}>
        <Link href="/tournaments" className="small muted">← Tournaments</Link>
        <div className="spread wrap" style={{ marginTop: 8 }}>
          <div><div className="row wrap"><span className={`chip ${t.status === 'live' ? 'live' : ''}`}>{t.status.toUpperCase()}</span><span className="chip">{t.format}</span>{t.team_based && <span className="chip">teams</span>}{t.sponsor_name && <span className="chip warn">Sponsored by {t.sponsor_name}</span>}</div>
            <h1 style={{ marginTop: 10 }}>{t.title}</h1><p className="muted">{t.description}</p></div>
          <div className="row wrap">
            {!joined && ['live', 'scheduled'].includes(t.status) && me && <>{t.team_based && <select className="select" style={{ width: 180 }} value={team} onChange={(e) => setTeam(e.target.value)}>{myTeams.data?.map((x) => <option key={x.id} value={x.id}>[{x.tag}] {x.name}</option>)}</select>}
              <button className="btn lg" onClick={() => act(() => api(`/tournaments/${id}/join`, { body: { joinCode: code || undefined, teamId: t.team_based ? team : undefined } }), 'You’re in! Good luck.')}>Join tournament</button></>}
            {!me && <Link href={`/login?next=/tournaments/${id}`} className="btn lg">Sign in to join</Link>}
            {joined && t.status === 'live' && (attemptsLeft === null || attemptsLeft > 0) && <Link href={`/play/${t.game_slug}?tournament=${id}`} className="btn lg">▶ Play{attemptsLeft !== null ? ` (${attemptsLeft} left)` : ''}</Link>}
          </div>
        </div>
      </div>
      <div className="grid cols-4 section">
        <Stat k="Players" v={t.participants} /><Stat k={t.status === 'scheduled' ? 'Starts' : 'Ends'} v={t.status === 'scheduled' ? until(t.starts_at) : t.status === 'live' ? until(t.ends_at) : 'Ended'} sub={dateTime(t.status === 'scheduled' ? t.starts_at : t.ends_at)} />
        <Stat k="Your best" v={t.me ? scoreFmt(t.me.best_score, t.game_slug) : '—'} sub={t.me ? `${t.me.attempts} attempts` : 'Not joined'} />
        <Stat k="Prize" v={t.prize_type === 'none' ? 'Bragging rights' : t.prize_type === 'xp' ? 'Bonus XP' : t.prize_type} sub={t.prize_description} />
      </div>
      {t.join_code && <div className="alert section">🔑 Share this join code with friends: <b style={{ fontSize: 18, letterSpacing: 2 }}>{t.join_code}</b></div>}
      <div className="grid cols-2 section" style={{ alignItems: 'start' }}>
        <div className="card"><h2>Standings</h2>{t.team_based ? <Leaderboard rows={t.standings.map((s: any) => ({ ...s, name: `[${s.tag}] ${s.name}` }))} scoreLabel="Team score" /> : <Leaderboard rows={t.standings} me={me?.username} slug={t.game_slug} showCountry />}</div>
        <div className="stack">
          {t.format === 'knockout' && <div className="card"><h2>Bracket</h2>{t.bracket.length ? Object.entries(t.bracket.reduce((a: any, m: any) => ((a[m.round] ??= []).push(m), a), {})).map(([round, ms]: any) => <div key={round}><div className="tiny faint" style={{ margin: '10px 0 4px' }}>ROUND {round}</div>
            {ms.map((m: any) => <div key={m.slot} className="spread small" style={{ padding: '6px 10px', background: 'var(--card2)', borderRadius: 10, marginBottom: 6 }}><span style={{ fontWeight: m.winner === m.a ? 800 : 400 }}>{m.a ?? 'TBD'} {scoreFmt(m.a_score, t.game_slug)}</span><span className="faint">vs</span><span style={{ fontWeight: m.winner === m.b ? 800 : 400 }}>{m.b ? `${m.b} ${scoreFmt(m.b_score, t.game_slug)}` : 'bye'}</span></div>)}</div>)
            : <p className="muted small">The bracket is drawn when the tournament starts.</p>}</div>}
          <div className="card"><h2>Rules</h2><p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{t.rules}</p>{t.eligibility && <><h3>Eligibility</h3><p className="muted small">{t.eligibility}</p></>}
            <p className="small"><Link href="/legal/competition-rules" style={{ color: 'var(--accent)' }}>General competition rules</Link></p>
            {joined && <button className="btn ghost sm" onClick={() => setDispute(true)}>Raise a dispute</button>}</div>
          {isStaff && <div className="card"><h3>Staff controls</h3><div className="row wrap">
            {t.status === 'scheduled' && <button className="btn sm" onClick={() => act(() => api(`/tournaments/${id}/start`, { body: {} }), 'Started')}>Start now</button>}
            {t.format === 'knockout' && t.status === 'live' && <button className="btn sm secondary" onClick={() => act(() => api(`/tournaments/${id}/advance`, { body: {} }), 'Advanced round')}>Advance round</button>}
            {t.status === 'live' && <button className="btn sm danger" onClick={() => act(() => api(`/tournaments/${id}/finish`, { body: {} }), 'Finished & prizes awarded')}>Finish & award</button>}</div></div>}
        </div>
      </div>
      <Modal open={dispute} onClose={() => setDispute(false)} title="Raise a dispute"><p className="muted small">Tell us what went wrong. A moderator will review it.</p><textarea className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn" style={{ marginTop: 10 }} onClick={() => act(() => api(`/tournaments/${id}/disputes`, { body: { reason } }), 'Dispute submitted').then(() => setDispute(false))}>Submit</button></Modal>
    </>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <Suspense><Tournament id={id} /></Suspense>; }
