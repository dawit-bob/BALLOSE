'use client';
import Link from 'next/link';
import { Suspense, use, useEffect, useRef, useState } from 'react';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Loading, ErrorBox, useToast } from '../../../components/ui';

function Quiz({ id }: { id: string }) {
  const { me } = useAuth();
  const toast = useToast();
  const { data, error } = useApi<any>(`/quizzes/${id}`);
  const [i, setI] = useState(-1);
  const [answers, setAnswers] = useState<number[]>([]);
  const [left, setLeft] = useState(0);
  const [result, setResult] = useState<any>(null);
  const started = useRef(0);
  const qs = data?.questions ?? [];
  useEffect(() => {
    if (i < 0 || i >= qs.length || result) return;
    setLeft(qs[i].time_limit_s);
    const t = setInterval(() => setLeft((l) => { if (l <= 1) { clearInterval(t); pick(-1); return 0; } return l - 1; }), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);
  const pick = (k: number) => {
    setAnswers((a) => { const n = [...a]; n[i] = k; if (n.length === qs.length && i === qs.length - 1) submit(n); return n; });
    setI((x) => x + 1);
  };
  const submit = async (all: number[]) => {
    if (!me) { setResult({ guest: true }); return; }
    try { setResult(await api(`/quizzes/${id}/attempts`, { body: { answers: all.map((a) => a ?? -1), elapsedMs: Math.round(performance.now() - started.current) } })); }
    catch (e: any) { toast(e.message); }
  };
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading h={300} />;
  if (result) return (
    <div className="card pad-lg" style={{ maxWidth: 720, margin: '0 auto' }}>
      {result.guest ? <><h1>Nice run!</h1><p className="muted"><Link href="/register" style={{ color: 'var(--accent)' }}>Create a free account</Link> to see your score, earn XP and complete Daily Arena trivia.</p></> : <>
        <h1>{result.scorePct}%</h1><p className="muted">{result.correct} of {result.total} correct{result.xpGained ? ` · +${result.xpGained} XP` : ''}{result.daily?.completed ? ' · 🏟️ Daily challenge complete!' : ''}</p>
        <div className="stack" style={{ marginTop: 16 }}>{result.review.map((r: any, k: number) => <div key={k} className="card" style={{ background: 'var(--card2)' }}>
          <b>{r.prompt}</b><div className="small" style={{ marginTop: 6 }}>{r.yourAnswer === r.correctIndex ? '✅' : '❌'} Your answer: {r.choices[r.yourAnswer] ?? '— (time ran out)'}{r.yourAnswer !== r.correctIndex && <> · Correct: <b>{r.choices[r.correctIndex]}</b></>}</div>
          {r.explanation && <div className="small muted">{r.explanation}</div>}</div>)}</div></>}
      <div className="row" style={{ marginTop: 16 }}><Link href="/quizzes" className="btn secondary">More quizzes</Link><Link href="/arena" className="btn">Daily Arena</Link></div>
    </div>);
  if (i < 0) return (
    <div className="card pad-lg center" style={{ maxWidth: 620, margin: '0 auto' }}>
      <div style={{ fontSize: 60 }}>❓</div><h1>{data.title}</h1><p className="muted">{data.description}</p>
      <p className="small muted">{qs.length} questions · by @{data.creator}{data.ai_generated ? ' · AI-assisted, human reviewed' : ''}</p>
      <button className="btn lg" onClick={() => { started.current = performance.now(); setI(0); }}>Start quiz</button>
    </div>);
  const q = qs[Math.min(i, qs.length - 1)];
  return (
    <div className="card pad-lg" style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="spread"><span className="chip">Question {Math.min(i + 1, qs.length)} / {qs.length}</span><span className={`chip ${left <= 5 ? 'bad' : ''}`}>⏱ {left}s</span></div>
      <h2 style={{ margin: '20px 0', fontSize: 26 }}>{q.prompt}</h2>
      <div className="stack">{q.choices.map((c: string, k: number) => <button key={k} className="answer-btn" onClick={() => pick(k)}>{['A', 'B', 'C', 'D', 'E', 'F'][k]}. {c}</button>)}</div>
    </div>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <Suspense><Quiz id={id} /></Suspense>; }
