'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Empty, Modal, ErrorBox, useToast } from '../../components/ui';
import { dateTime, until } from '../../lib/format';

export default function Shows() {
  const { me } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const { data, reload } = useApi<any[]>('/shows');
  const canHost = me && ['creator', 'business', 'moderator', 'admin', 'superadmin'].includes(me.role);
  const [open, setOpen] = useState(false);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [f, setF] = useState({ title: '', description: '', quizId: '', scheduledAt: new Date(Date.now() + 3600000).toISOString().slice(0, 16), aiHost: true });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) api('/quizzes').then((r) => { setQuizzes(r); setF((x) => ({ ...x, quizId: x.quizId || r[0]?.id })); }); }, [open]);
  return (
    <>
      <div className="page-head"><div><h1>🔴 Live Game Shows</h1><p>Real-time quiz shows with a host, audience reactions and a live leaderboard. Fastest correct answers win.</p></div>{canHost && <button className="btn" onClick={() => setOpen(true)}>＋ Host a show</button>}</div>
      {data?.length ? <div className="grid cols-3">{data.map((s) => (
        <div key={s.id} className="card">
          <div className="spread">{s.status === 'live' ? <span className="chip live">● LIVE</span> : s.status === 'ended' ? <span className="chip">Ended</span> : <span className="chip">{until(s.scheduled_at)}</span>}{s.ai_host && <span className="chip">✨ AI host</span>}</div>
          <h3 style={{ marginTop: 10 }}>{s.title}</h3>
          <p className="small muted">{s.description}</p>
          <div className="small muted">Host: {s.host_name} · Quiz: {s.quiz_title}{s.sponsor_name ? ` · Sponsored by ${s.sponsor_name}` : ''}</div>
          <div className="small muted">{dateTime(s.scheduled_at)} · {s.registered} registered</div>
          <div className="row" style={{ marginTop: 12 }}>
            <Link href={`/shows/${s.id}`} className="btn sm">{s.status === 'live' ? 'Join now' : 'Open'}</Link>
            {me && s.status === 'scheduled' && !s.registered_me && <button className="btn sm secondary" onClick={async () => { await api(`/shows/${s.id}/register`, { body: {} }); toast('Registered — we’ll notify you when it starts'); reload(); }}>🔔 Remind me</button>}
            {s.registered_me && <span className="chip good">Registered</span>}
          </div>
        </div>))}</div> : <Empty>No shows scheduled right now.</Empty>}
      <Modal open={open} onClose={() => setOpen(false)} title="Host a live show">
        <ErrorBox error={err} />
        <label className="label">Title</label><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <label className="label">Description</label><textarea className="textarea" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <label className="label">Quiz (approved quizzes only)</label><select className="select" value={f.quizId} onChange={(e) => setF({ ...f, quizId: e.target.value })}>{quizzes.map((q) => <option key={q.id} value={q.id}>{q.title} ({q.questions} q)</option>)}</select>
        <label className="label">Start time</label><input className="input" type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} />
        <label className="check"><input type="checkbox" checked={f.aiHost} onChange={(e) => setF({ ...f, aiHost: e.target.checked })} /> Let Nova (AI host) commentate</label>
        <button className="btn" onClick={async () => { try { const s = await api('/shows', { body: { ...f, scheduledAt: new Date(f.scheduledAt).toISOString() } }); router.push(`/shows/${s.id}`); } catch (e: any) { setErr(e.message); } }}>Schedule show</button>
      </Modal>
    </>
  );
}
