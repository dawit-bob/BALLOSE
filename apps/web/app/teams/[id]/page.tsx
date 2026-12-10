'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Avatar, Loading, ErrorBox, Stat, useToast } from '../../../components/ui';
import { num, ago } from '../../../lib/format';

export default function Team({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me } = useAuth();
  const toast = useToast();
  const { data: t, error, reload } = useApi<any>(`/teams/${id}`);
  const [invite, setInvite] = useState('');
  if (error) return <ErrorBox error={error} />;
  if (!t) return <Loading h={300} />;
  const act = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast(msg); reload(); } catch (e: any) { toast(e.message); } };
  const isMember = t.myRole && t.myRole !== 'invited';
  return (
    <>
      <div className="page-head"><div><Link href="/teams" className="small muted">← Teams</Link><h1>[{t.tag}] {t.name}</h1><p>{t.description}</p></div>
        <div className="row">{me && !isMember && <button className="btn" onClick={() => act(() => api(`/teams/${id}/join`, { body: {} }), 'Welcome to the team!')}>{t.myRole === 'invited' ? 'Accept invitation' : 'Join team'}</button>}
          {isMember && <button className="btn ghost" onClick={() => act(() => api(`/teams/${id}/leave`, { body: {} }), 'You left the team')}>Leave</button>}</div></div>
      <div className="grid cols-3"><Stat k="Team points" v={num(t.points)} /><Stat k="Members" v={t.members.length} /><Stat k="Founded" v={new Date(t.created_at).toLocaleDateString()} /></div>
      <div className="grid cols-2 section" style={{ alignItems: 'start' }}>
        <div className="card"><h2>Roster</h2>{t.members.map((m: any) => <div key={m.username} className="spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <Link href={`/u/${m.username}`} className="row"><Avatar name={m.display_name} avatar={m.avatar} /><span><b>{m.display_name}</b><div className="tiny faint">Lv {m.level}</div></span></Link>
          <div className="row"><span className="chip">{m.role === 'captain' ? '👑 captain' : m.role}</span>
            {t.myRole === 'captain' && m.username !== me?.username && <><button className="btn ghost sm" onClick={() => act(() => api(`/teams/${id}/members/${m.username}/role`, { body: { role: m.role === 'officer' ? 'member' : 'officer' } }), 'Role updated')}>{m.role === 'officer' ? 'Demote' : 'Promote'}</button><button className="btn ghost sm" onClick={() => act(() => api(`/teams/${id}/members/${m.username}/role`, { body: { role: 'remove' } }), 'Removed')}>✕</button></>}</div>
        </div>)}
          {['captain', 'officer'].includes(t.myRole) && <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); act(() => api(`/teams/${id}/invite`, { body: { username: invite } }), 'Invitation sent'); setInvite(''); }}><input className="input" placeholder="Invite by username" value={invite} onChange={(e) => setInvite(e.target.value)} /><button className="btn">Invite</button></form>}
        </div>
        <div className="stack">
          <div className="card"><h2>Team competitions</h2>{t.tournaments.length ? t.tournaments.map((x: any) => <Link key={x.id} href={`/tournaments/${x.id}`} className="spread" style={{ padding: '8px 0' }}><b>{x.title}</b><span className="chip">{x.status}</span></Link>) : <p className="muted small">Join a team tournament from the <Link href="/tournaments" style={{ color: 'var(--accent)' }}>Tournaments</Link> page.</p>}</div>
          <div className="card"><h2>Achievements</h2>{t.achievements.length ? t.achievements.map((a: any, i: number) => <div key={i} className="small" style={{ padding: '6px 0' }}>🏆 {a.payload.title} <span className="faint">{ago(a.created_at)}</span></div>) : <p className="muted small">No achievements yet.</p>}</div>
        </div>
      </div>
    </>
  );
}
