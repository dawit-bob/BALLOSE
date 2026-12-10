'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Empty, Modal, ErrorBox } from '../../components/ui';
import { num } from '../../lib/format';

export default function Teams() {
  const { me } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState('');
  const list = useApi<any[]>(`/teams${q ? `?q=${encodeURIComponent(q)}` : ''}`, [q]);
  const mine = useApi<any[]>(me ? '/me/teams' : null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', tag: '', description: '', isPublic: true });
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <div className="page-head"><div><h1>🛡️ Teams</h1><p>Form a squad, compete in team battles and climb the seasonal league.</p></div>{me && <button className="btn" onClick={() => setOpen(true)}>＋ Create team</button>}</div>
      {mine.data?.length ? <div className="section" style={{ marginTop: 0 }}><h2 style={{ marginBottom: 10 }}>My teams</h2><div className="grid cols-3">{mine.data.map((t) => <Link key={t.id} href={`/teams/${t.id}`} className="card"><b>[{t.tag}] {t.name}</b><div className="small muted">{t.role === 'invited' ? '📩 Invitation pending' : t.role} · {num(t.points)} pts</div></Link>)}</div></div> : null}
      <div className="section"><div className="spread" style={{ marginBottom: 10 }}><h2>Public teams</h2><input className="input" style={{ width: 240 }} placeholder="Search teams" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {list.data?.length ? <div className="grid cols-3">{list.data.map((t) => <Link key={t.id} href={`/teams/${t.id}`} className="card"><div className="spread"><b>[{t.tag}] {t.name}</b><span className="chip">{t.members} 👥</span></div><p className="small muted">{t.description || 'No description'}</p><div className="small"><b>{num(t.points)}</b> team points</div></Link>)}</div> : <Empty>No teams found.</Empty>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Create a team">
        <ErrorBox error={err} />
        <label className="label">Team name</label><input className="input" maxLength={32} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <label className="label">Tag (2–5 letters)</label><input className="input" maxLength={5} value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value.replace(/[^A-Za-z0-9]/g, '') })} />
        <label className="label">Description</label><textarea className="textarea" maxLength={280} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <label className="check"><input type="checkbox" checked={f.isPublic} onChange={(e) => setF({ ...f, isPublic: e.target.checked })} /> Anyone can join (public)</label>
        <button className="btn" onClick={async () => { try { const t = await api('/teams', { body: f }); router.push(`/teams/${t.id}`); } catch (e: any) { setErr(e.message); } }}>Create</button>
      </Modal>
    </>
  );
}
