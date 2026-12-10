'use client';
import Link from 'next/link';
import { use, useEffect, useRef, useState } from 'react';
import { useApi } from '../../../lib/hooks';
import { api, getAccessToken, API_WS } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Leaderboard, Loading, ErrorBox, useToast } from '../../../components/ui';
import { dateTime, until } from '../../../lib/format';

export default function LiveShow({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, ready } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useApi<any>(`/shows/${id}`);
  const [state, setState] = useState<any>(null);
  const [host, setHost] = useState<string[]>([]);
  const [reveal, setReveal] = useState<any>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [points, setPoints] = useState(0);
  const [audience, setAudience] = useState(0);
  const [answers, setAnswers] = useState(0);
  const [board, setBoard] = useState<any[] | null>(null);
  const [reacts, setReacts] = useState<{ id: number; e: string; x: number }[]>([]);
  const [now, setNow] = useState(Date.now());
  const ws = useRef<WebSocket | null>(null);
  const qRef = useRef<string | null>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!ready) return;
    const base = API_WS || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:4000`;
    const token = getAccessToken();
    const sock = new WebSocket(`${base}/v1/shows/${id}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`);
    ws.current = sock;
    sock.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'state') { setState(m); const qid = m.question?.id ?? null; if (qid !== qRef.current) { qRef.current = qid; setPicked(null); setReveal(null); setAnswers(0); } setAudience(m.audience); }
      if (m.type === 'host') setHost((h) => [m.text, ...h].slice(0, 6));
      if (m.type === 'audience') setAudience(m.count);
      if (m.type === 'answers') setAnswers(m.count);
      if (m.type === 'reveal') { setReveal(m); setBoard(m.leaderboard); }
      if (m.type === 'ended') { setBoard(m.leaderboard); setState((s: any) => ({ ...s, status: 'ended', question: null })); }
      if (m.type === 'answer_ack') setPoints((p) => p + (m.points ?? 0));
      if (m.type === 'react') { const r = { id: Math.random(), e: m.emoji, x: Math.random() * 80 + 10 }; setReacts((x) => [...x, r]); setTimeout(() => setReacts((x) => x.filter((y) => y.id !== r.id)), 2000); }
      if (m.type === 'error') toast(m.message);
    };
    sock.onclose = () => { ws.current = null; };
    return () => sock.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ready, me?.id]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading h={400} />;
  const st = state ?? data.state;
  const q = st?.question;
  const left = q ? Math.max(0, q.timeLimitS - (now - new Date(q.openedAt).getTime()) / 1000) : 0;
  const send = (m: any) => ws.current?.readyState === 1 ? ws.current.send(JSON.stringify(m)) : null;
  const control = async (action: string) => { try { await api(`/shows/${id}/control`, { body: { action } }); if (action === 'start') reload(); } catch (e: any) { toast(e.message); } };
  const answer = (i: number) => { if (picked !== null || !me || left <= 0) return; setPicked(i); send({ type: 'answer', choice: i }); };
  return (
    <>
      <div className="page-head"><div><Link href="/shows" className="small muted">← Live shows</Link><h1>{data.title}</h1><p>Hosted by {data.host_name} · {st?.status === 'live' ? <span className="chip live">● LIVE</span> : st?.status === 'ended' ? 'Ended' : `Starts ${until(data.scheduled_at)} (${dateTime(data.scheduled_at)})`} · 👀 {audience} watching</p></div>
        {data.isHost && <div className="row wrap">{st?.status === 'scheduled' && <button className="btn" onClick={() => control('start')}>▶ Start show</button>}
          {st?.status === 'live' && <><button className="btn" onClick={() => control('next')}>{st.position ? 'Next question' : 'First question'}</button><button className="btn secondary" onClick={() => control('reveal')} disabled={!q}>Reveal answer</button><button className="btn danger" onClick={() => control('end')}>End show</button></>}</div>}
      </div>
      <div className="player-wrap">
        <div className="card pad-lg" style={{ position: 'relative', minHeight: 420, overflow: 'hidden' }}>
          {reacts.map((r) => <div key={r.id} style={{ position: 'absolute', bottom: 20, left: `${r.x}%`, fontSize: 30, animation: 'in 2s ease-out', transform: 'translateY(-120px)', transition: 'transform 2s' }}>{r.e}</div>)}
          {!q && st?.status !== 'ended' && <div className="center" style={{ padding: 60 }}><div style={{ fontSize: 60 }}>🎙️</div><h2>{st?.status === 'live' ? 'Get ready for the next question…' : 'The show hasn’t started yet'}</h2><p className="muted">{me ? 'Stay on this page — questions appear here live.' : <>Watching as a spectator. <Link href={`/login?next=/shows/${id}`} style={{ color: 'var(--accent)' }}>Sign in</Link> to play.</>}</p></div>}
          {q && <>
            <div className="spread"><span className="chip">Question {q.position} / {st.total}</span><span className={`chip ${left < 5 ? 'bad' : ''}`}>⏱ {Math.ceil(left)}s</span></div>
            <h2 style={{ margin: '20px 0', fontSize: 26 }}>{q.prompt}</h2>
            <div className="stack">{q.choices.map((c: string, i: number) => {
              const cls = reveal && reveal.questionId === q.id ? (i === reveal.correctIndex ? 'correct' : i === picked ? 'wrong' : '') : i === picked ? 'picked' : '';
              const n = reveal?.distribution?.find((d: any) => d.choice === i)?.n ?? 0;
              return <button key={i} className={`answer-btn ${cls}`} disabled={picked !== null || !me || left <= 0} onClick={() => answer(i)}>{['A', 'B', 'C', 'D', 'E', 'F'][i]}. {c}{reveal && reveal.questionId === q.id ? <span style={{ float: 'right', opacity: .8 }}>{n}</span> : null}</button>;
            })}</div>
            <p className="small muted" style={{ marginTop: 12 }}>{answers} answers in{picked !== null ? ' · answer locked' : ''}</p>
            {reveal?.explanation && <div className="alert">{reveal.explanation}</div>}
          </>}
          {st?.status === 'ended' && <div className="center" style={{ padding: 40 }}><div style={{ fontSize: 60 }}>🏆</div><h2>That's a wrap!</h2><p className="muted">You scored {points} points.</p></div>}
          <div className="row" style={{ marginTop: 18 }}>{['👏', '🔥', '😮', '😂', '🎉'].map((e) => <button key={e} className="btn ghost sm" style={{ fontSize: 22 }} onClick={() => send({ type: 'react', emoji: e })} aria-label={`React ${e}`}>{e}</button>)}</div>
        </div>
        <aside className="stack">
          <div className="card"><div className="row"><div className="avatar" style={{ background: 'linear-gradient(135deg,#7c5cff,#22d3ee)' }}>{data.ai_host ? '✨' : '🎙️'}</div><b>{data.ai_host ? 'Nova (AI host)' : data.host_name}</b></div>
            <div className="stack" style={{ marginTop: 10 }}>{host.length ? host.map((h, i) => <div key={i} className="host-bubble" style={{ opacity: 1 - i * 0.15 }}>{h}</div>) : <p className="muted small">The host will appear here.</p>}</div></div>
          {me && <div className="card"><div className="k small muted">YOUR POINTS</div><div style={{ fontSize: 30, fontWeight: 900 }}>{points}</div></div>}
          <div className="card"><h3>Leaderboard</h3><Leaderboard rows={board ?? data.leaderboard} me={me?.username} scoreLabel="Points" /></div>
        </aside>
      </div>
    </>
  );
}
