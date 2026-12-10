'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RequireAuth } from '../../components/RequireAuth';
import { ErrorBox, Tabs, useToast, Empty } from '../../components/ui';

const blankQ = () => ({ prompt: '', choices: ['', '', '', ''], correctIndex: 0, explanation: '', timeLimitS: 20 });

function Creator() {
  const { me } = useAuth();
  const toast = useToast();
  const mine = useApi<any[]>('/me/quizzes');
  const [tab, setTab] = useState<'mine' | 'build' | 'ai'>('mine');
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState<any>({ title: '', description: '', category: 'general', ageRating: 'E', kind: 'quiz', questions: [blankQ()] });
  const [ai, setAi] = useState({ topic: '', count: 8, ageRating: 'E' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const unlocked = me && (me.progress.level >= 5 || ['creator', 'business', 'moderator', 'admin', 'superadmin'].includes(me.role));
  const setQ = (i: number, patch: any) => setF({ ...f, questions: f.questions.map((q: any, k: number) => (k === i ? { ...q, ...patch } : q)) });
  const edit = async (id: string) => {
    const q = await api(`/quizzes/${id}`);
    setF({ title: q.title, description: q.description, category: q.category, ageRating: q.age_rating, kind: q.kind, questions: q.questions.map((x: any) => ({ prompt: x.prompt, choices: x.choices, correctIndex: x.correct_index ?? 0, explanation: x.explanation ?? '', timeLimitS: x.time_limit_s })) });
    setEditing(id); setTab('build');
  };
  const save = async (submit: boolean) => {
    setErr(null); setBusy(true);
    try {
      const body = { ...f, questions: f.questions.map((q: any) => ({ ...q, correctIndex: f.kind === 'poll' ? null : q.correctIndex, explanation: q.explanation || undefined, choices: q.choices.filter((c: string) => c.trim()) })) };
      const r = editing ? await api(`/quizzes/${editing}`, { method: 'PUT', body }) : await api('/quizzes', { body });
      if (submit) await api(`/quizzes/${r.id}/submit`, { body: {} });
      toast(submit ? 'Submitted for review — we’ll notify you.' : 'Draft saved'); setEditing(r.id); mine.reload(); if (submit) setTab('mine');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  if (!unlocked) return <div className="card pad-lg center" style={{ maxWidth: 560, margin: '30px auto' }}><div style={{ fontSize: 50 }}>🔒</div><h2>Creator Arena unlocks at level 5</h2><p className="muted">You're level {me?.progress.level}. Keep playing to unlock quiz creation, AI trivia and community events.</p><Link href="/arena" className="btn">Earn XP in the Daily Arena</Link></div>;
  return (
    <>
      <div className="page-head"><div><h1>✍️ Creator Arena</h1><p>Make quizzes, polls and challenges for the community. Everything is reviewed by our moderators before it goes live.</p></div><button className="btn" onClick={() => { setEditing(null); setF({ title: '', description: '', category: 'general', ageRating: 'E', kind: 'quiz', questions: [blankQ()] }); setTab('build'); }}>＋ New quiz</button></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'mine', label: 'My creations' }, { id: 'build', label: editing ? 'Edit quiz' : 'Quiz builder' }, { id: 'ai', label: '✨ AI assist' }]} />
      <ErrorBox error={err} />
      {tab === 'mine' && (mine.data?.length ? <div className="card table-wrap"><table className="table"><thead><tr><th>Title</th><th>Status</th><th>Plays</th><th>Players</th><th>Avg score</th><th /></tr></thead><tbody>
        {mine.data.map((q) => <tr key={q.id}><td><b>{q.title}</b>{q.review_notes && <div className="tiny faint">Reviewer: {q.review_notes}</div>}</td><td><span className={`chip ${q.status === 'approved' ? 'good' : q.status === 'rejected' ? 'bad' : q.status === 'pending' ? 'warn' : ''}`}>{q.status}</span></td><td>{q.attempts}</td><td>{q.unique_players}</td><td>{q.avg_score ?? '—'}%</td>
          <td className="row">{q.status !== 'pending' && <button className="btn sm secondary" onClick={() => edit(q.id)}>Edit</button>}{q.status === 'approved' && <Link className="btn sm" href={`/quizzes/${q.id}`}>Play</Link>}{q.status === 'approved' && ['creator', 'business', 'admin', 'superadmin', 'moderator'].includes(me!.role) && <Link className="btn sm ghost" href="/shows">Host live</Link>}</td></tr>)}
      </tbody></table></div> : <Empty>You haven't created anything yet. Start with the quiz builder or let AI draft one for you.</Empty>)}
      {tab === 'build' && <div className="card">
        <div className="field-row">
          <div><label className="label">Title</label><input className="input" value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div><label className="label">Type</label><select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="quiz">Quiz (right answers)</option><option value="poll">Poll (opinions)</option><option value="puzzle">Puzzle challenge</option></select></div>
          <div><label className="label">Category</label><input className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></div>
          <div><label className="label">Audience</label><select className="select" value={f.ageRating} onChange={(e) => setF({ ...f, ageRating: e.target.value })}><option value="E">Everyone</option><option value="E10">10+</option><option value="T">Teens 13+</option></select></div>
        </div>
        <label className="label">Description</label><input className="input" value={f.description} maxLength={500} onChange={(e) => setF({ ...f, description: e.target.value })} />
        {f.questions.map((q: any, i: number) => <div key={i} className="card" style={{ background: 'var(--card2)', marginTop: 14 }}>
          <div className="spread"><b>Question {i + 1}</b><div className="row"><select className="select" style={{ width: 110 }} value={q.timeLimitS} onChange={(e) => setQ(i, { timeLimitS: Number(e.target.value) })}>{[10, 15, 20, 30, 45, 60].map((s) => <option key={s} value={s}>{s}s</option>)}</select>{f.questions.length > 1 && <button className="btn ghost sm" onClick={() => setF({ ...f, questions: f.questions.filter((_: any, k: number) => k !== i) })}>Remove</button>}</div></div>
          <input className="input" style={{ marginTop: 8 }} placeholder="Question" value={q.prompt} maxLength={300} onChange={(e) => setQ(i, { prompt: e.target.value })} />
          <div className="field-row" style={{ marginTop: 8 }}>{q.choices.map((c: string, k: number) => <div key={k} className="row">
            {f.kind !== 'poll' && <input type="radio" name={`c${i}`} checked={q.correctIndex === k} onChange={() => setQ(i, { correctIndex: k })} aria-label={`Mark choice ${k + 1} correct`} />}
            <input className="input" placeholder={`Choice ${k + 1}`} value={c} maxLength={120} onChange={(e) => setQ(i, { choices: q.choices.map((x: string, j: number) => (j === k ? e.target.value : x)) })} /></div>)}</div>
          {f.kind !== 'poll' && <input className="input" style={{ marginTop: 8 }} placeholder="Explanation shown after answering (optional)" value={q.explanation} maxLength={500} onChange={(e) => setQ(i, { explanation: e.target.value })} />}
        </div>)}
        <div className="row wrap" style={{ marginTop: 14 }}>
          <button className="btn secondary" onClick={() => setF({ ...f, questions: [...f.questions, blankQ()] })} disabled={f.questions.length >= 50}>＋ Add question</button>
          <span style={{ flex: 1 }} />
          <button className="btn secondary" disabled={busy} onClick={() => save(false)}>Save draft</button>
          <button className="btn" disabled={busy} onClick={() => save(true)}>Submit for review</button>
        </div>
      </div>}
      {tab === 'ai' && <div className="card" style={{ maxWidth: 640 }}>
        <p className="muted">Describe a topic and Nova drafts multiple-choice questions for you. You'll review and edit every question before submitting — a human moderator checks it again before it goes live.</p>
        <label className="label">Topic</label><input className="input" placeholder="e.g. African geography, space, football history" value={ai.topic} onChange={(e) => setAi({ ...ai, topic: e.target.value })} />
        <div className="field-row"><div><label className="label">Questions</label><input className="input" type="number" min={3} max={20} value={ai.count} onChange={(e) => setAi({ ...ai, count: Number(e.target.value) })} /></div>
          <div><label className="label">Audience</label><select className="select" value={ai.ageRating} onChange={(e) => setAi({ ...ai, ageRating: e.target.value })}><option value="E">Everyone</option><option value="E10">10+</option><option value="T">Teens</option></select></div></div>
        <button className="btn" style={{ marginTop: 14 }} disabled={busy || ai.topic.length < 2} onClick={async () => { setBusy(true); setErr(null); try { const r = await api('/ai/trivia', { body: { ...ai, language: me?.locale ?? 'en' } }); toast(`Drafted ${r.questions.length} questions (${r.provider === 'local' ? 'from the curated bank' : 'AI'}). Review them now.`); mine.reload(); await edit(r.quizId); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }}>{busy ? 'Drafting…' : '✨ Draft my quiz'}</button>
      </div>}
    </>
  );
}
export default function Page() { return <RequireAuth><Creator /></RequireAuth>; }
