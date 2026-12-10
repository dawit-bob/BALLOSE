'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Avatar, Progress, Stat, Loading, ErrorBox, Modal, useToast } from '../../../components/ui';
import { ago, flag, scoreFmt } from '../../../lib/format';

export default function Profile({ params }: { params: Promise<{ username: string }> }) {
  const { username } = use(params);
  const { me } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useApi<any>(`/users/${username}`);
  const h2h = useApi<any>(me && data && !data.isSelf ? `/battles/head-to-head/${username}` : null);
  const [report, setReport] = useState(false);
  const [reason, setReason] = useState('harassment');
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading h={400} />;
  const act = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); reload(); } catch (e: any) { toast(e.message); } };
  return (
    <>
      <div className="card pad-lg"><div className="row wrap" style={{ gap: 20 }}>
        <Avatar name={data.displayName} avatar={data.avatar} size="lg" />
        <div style={{ flex: 1 }}>
          <h1>{data.displayName} {data.isPremium && <span className="chip warn">⭐</span>}</h1>
          <div className="muted">@{data.username} · Level {data.level} {flag(data.country)} {data.memberSince && `· Joined ${new Date(data.memberSince).toLocaleDateString()}`}</div>
          {data.bio && <p>{data.bio}</p>}
          {data.progress && <div style={{ maxWidth: 360, marginTop: 8 }}><Progress pct={data.progress.pct} /></div>}
        </div>
        {me && !data.isSelf && <div className="row wrap">
          {!data.isFriend && <button className="btn" onClick={() => act(() => api('/friends/request', { body: { username } }), 'Friend request sent')}>＋ Add friend</button>}
          {data.isFriend && <Link className="btn" href={`/battles/new?opponent=${username}`}>⚔️ Battle</Link>}
          {data.isFriend && !me.isMinor && <Link className="btn secondary" href={`/friends?chat=${username}`}>💬 Message</Link>}
          <button className="btn ghost sm" onClick={() => setReport(true)}>Report</button>
          <button className="btn ghost sm" onClick={() => act(() => api('/blocks', { body: { username } }), 'Player blocked')}>Block</button>
        </div>}
        {data.isSelf && <Link href="/settings" className="btn secondary">Edit profile</Link>}
      </div></div>
      {data.private ? <div className="empty section">🔒 This profile is private.</div> : <>
        <div className="grid cols-4 section">
          <Stat k="Level" v={data.level} /><Stat k="Badges" v={data.badges.length} /><Stat k="Streak" v={`🔥 ${data.streak.current}`} sub={`Best ${data.streak.longest}`} />
          {h2h.data ? <Stat k="You vs them" v={`${h2h.data.wins}–${h2h.data.losses}`} sub={`${h2h.data.draws} draws`} /> : <Stat k="Equipped" v={data.equipped.map((e: any) => e.asset?.emoji ?? '✨').join(' ') || '—'} />}
        </div>
        <div className="grid cols-2 section" style={{ alignItems: 'start' }}>
          <div className="card"><h2>Badges</h2><div className="row wrap" style={{ marginTop: 10 }}>{data.badges.length ? data.badges.map((b: any) => <span key={b.code} className="chip" title={ago(b.earned_at)}>{b.icon} {b.name}</span>) : <span className="muted small">No badges yet.</span>}</div></div>
          <div className="card"><h2>Recently played</h2>{data.recentGames.map((g: any) => <Link key={g.slug} href={`/games/${g.slug}`} className="spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><span className="row"><img src={g.cover_url} alt="" style={{ width: 48, height: 36, borderRadius: 6, objectFit: 'cover' }} /><b>{g.title}</b></span><span className="small muted">Best {scoreFmt(g.best, g.slug)} · {ago(g.last_played)}</span></Link>)}</div>
        </div></>}
      <Modal open={report} onClose={() => setReport(false)} title={`Report @${username}`}>
        <p className="muted small">Reports are confidential. Our moderators review every report.</p>
        <select className="select" value={reason} onChange={(e) => setReason(e.target.value)}>{['harassment', 'inappropriate', 'cheating', 'spam', 'child_safety', 'other'].map((r) => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}</select>
        <button className="btn" style={{ marginTop: 12 }} onClick={async () => { await api('/reports', { body: { targetType: 'user', targetId: username, reason } }); setReport(false); toast('Report sent. Thank you.'); }}>Send report</button>
      </Modal>
    </>
  );
}
