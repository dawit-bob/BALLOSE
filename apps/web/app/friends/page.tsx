'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Avatar, Empty, Tabs, useToast, ErrorBox } from '../../components/ui';
import { RequireAuth } from '../../components/RequireAuth';
import { ago } from '../../lib/format';

const FEED: Record<string, (p: any) => string> = {
  level_up: (p) => `reached level ${p.level} 🎉`, badge: (p) => `earned the ${p.name ?? p.code} badge 🏅`, battle_won: (p) => `won a battle in ${p.game} ⚔️`,
  daily_complete: (p) => `completed “${p.title}” 🏟️`, tournament_won: (p) => `won ${p.title} 🏆`, shared_score: (p) => `scored ${p.score} in ${p.game}`, team_achievement: (p) => p.title,
};

function Chat({ username }: { username: string }) {
  const [msgs, setMsgs] = useState<any[]>([]);
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const load = () => api(`/messages/${username}`).then(setMsgs).catch((e) => setErr(e.message));
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [username]);
  return <div className="card"><h3>💬 @{username}</h3><ErrorBox error={err} />
    <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 6, maxHeight: 320, overflow: 'auto', margin: '10px 0' }}>
      {msgs.map((m) => <div key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', background: m.mine ? 'var(--primary)' : 'var(--card2)', color: m.mine ? '#fff' : undefined, padding: '8px 12px', borderRadius: 12, maxWidth: '75%' }}>{m.body}<div className="tiny" style={{ opacity: .7 }}>{ago(m.created_at)}</div></div>)}
    </div>
    <form className="row" onSubmit={async (e) => { e.preventDefault(); if (!body.trim()) return; try { await api(`/messages/${username}`, { body: { body } }); setBody(''); load(); } catch (er: any) { setErr(er.message); } }}>
      <input className="input" value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} placeholder="Say something nice…" /><button className="btn">Send</button>
    </form><p className="tiny faint">Messages are filtered for safety. Never share personal details.</p></div>;
}

function Friends() {
  const { me } = useAuth();
  const toast = useToast();
  const chat = useSearchParams().get('chat');
  const [tab, setTab] = useState<'feed' | 'friends' | 'requests' | 'find'>(chat ? 'friends' : 'feed');
  const { data, reload } = useApi<any>('/friends');
  const feed = useApi<any[]>(tab === 'feed' ? '/feed' : null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<any[]>([]);
  const act = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); reload(); } catch (e: any) { toast(e.message); } };
  return (
    <>
      <div className="page-head"><h1>👥 Friends</h1></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'feed', label: 'Activity' }, { id: 'friends', label: `Friends ${data ? `(${data.friends.length})` : ''}` }, { id: 'requests', label: `Requests ${data?.incoming.length ? `(${data.incoming.length})` : ''}` }, { id: 'find', label: 'Find players' }]} />
      {tab === 'feed' && (feed.data?.length ? <div className="card">{feed.data.map((a, i) => <div key={i} className="row" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}><Avatar name={a.display_name} avatar={a.avatar} /><div><Link href={`/u/${a.username}`}><b>{a.display_name}</b></Link> {(FEED[a.kind] ?? (() => a.kind))(a.payload)}<div className="tiny faint">{ago(a.created_at)}</div></div></div>)}</div> : <Empty>No activity yet. Add friends to see what they're playing!</Empty>)}
      {tab === 'friends' && <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="card">{data?.friends.length ? data.friends.map((f: any) => <div key={f.username} className="spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <Link href={`/u/${f.username}`} className="row"><Avatar name={f.display_name} avatar={f.avatar} /><span><b>{f.display_name}</b> {f.online && <span style={{ color: 'var(--good)' }}>●</span>}<div className="tiny faint">Lv {f.level}</div></span></Link>
          <div className="row"><Link href={`/battles/new?opponent=${f.username}`} className="btn sm">⚔️</Link>{!me?.isMinor && <Link href={`/friends?chat=${f.username}`} className="btn sm secondary">💬</Link>}<button className="btn ghost sm" onClick={() => act(() => api(`/friends/${f.username}`, { method: 'DELETE' }), 'Removed')}>✕</button></div>
        </div>) : <Empty>No friends yet.</Empty>}</div>
        {chat && <Chat username={chat} />}
      </div>}
      {tab === 'requests' && <div className="grid cols-2">
        <div className="card"><h3>Incoming</h3>{data?.incoming.length ? data.incoming.map((f: any) => <div key={f.username} className="spread" style={{ padding: '8px 0' }}><span className="row"><Avatar name={f.display_name} avatar={f.avatar} />{f.display_name}</span><button className="btn sm" onClick={() => act(() => api('/friends/accept', { body: { username: f.username } }), 'Friend added!')}>Accept</button></div>) : <p className="muted small">No pending requests.</p>}</div>
        <div className="card"><h3>Sent</h3>{data?.outgoing.length ? data.outgoing.map((f: any) => <div key={f.username} className="row" style={{ padding: '8px 0' }}><Avatar name={f.display_name} avatar={f.avatar} />{f.display_name} <span className="faint small">pending</span></div>) : <p className="muted small">None.</p>}</div>
      </div>}
      {tab === 'find' && <div className="card" style={{ maxWidth: 560 }}>
        <form className="row" onSubmit={async (e) => { e.preventDefault(); try { setFound(await api(`/users?q=${encodeURIComponent(q)}`)); } catch (er: any) { toast(er.message); } }}><input className="input" placeholder="Search by username" value={q} onChange={(e) => setQ(e.target.value)} minLength={2} /><button className="btn">Search</button></form>
        {found.map((u) => <div key={u.username} className="spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><Link href={`/u/${u.username}`} className="row"><Avatar name={u.display_name} avatar={u.avatar} /><b>{u.display_name}</b> <span className="faint small">@{u.username}</span></Link>
          {u.username !== me?.username && <button className="btn sm" onClick={() => act(() => api('/friends/request', { body: { username: u.username } }), 'Request sent')}>Add</button>}</div>)}
        <p className="tiny faint" style={{ marginTop: 10 }}>Players under 18 don't appear in search. They can connect with friends through battle invite links.</p>
      </div>}
    </>
  );
}
export default function FriendsPage() { return <RequireAuth><Suspense><Friends /></Suspense></RequireAuth>; }
