'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useApi, useInterval } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { Leaderboard, Loading, Modal, Stat } from '../../components/ui';
import { scoreFmt, until } from '../../lib/format';

export default function Arena() {
  const { me } = useAuth();
  const { data, reload } = useApi<any>('/daily');
  const [lb, setLb] = useState<any>(null);
  const [, tick] = useState(0);
  useInterval(() => tick((x) => x + 1), 30000);
  const suggest = useApi<any>('/ai/suggest?minutes=5');
  const openLb = async (c: any) => { setLb({ c, rows: null }); const r = await fetch(`/v1/daily/${c.id}/leaderboard`).then((x) => x.json()); setLb({ c, rows: r }); };
  if (!data) return <Loading h={400} />;
  const done = data.challenges.filter((c: any) => c.me?.completed).length;
  return (
    <>
      <div className="page-head">
        <div><h1>🏟️ Daily Arena</h1><p>Fresh challenges every day. New set {until(data.refreshesAt)}.</p></div>
        <div className="grid cols-3" style={{ minWidth: 420 }}>
          <Stat k="Completed" v={`${done}/${data.challenges.length}`} />
          <Stat k="Streak" v={`🔥 ${data.streak.current}`} sub={`Best ${data.streak.longest}`} />
          <Stat k="XP on offer" v={data.challenges.reduce((s: number, c: any) => s + (c.xp_reward ?? c.xpReward ?? 0), 0)} />
        </div>
      </div>
      {!me && <div className="alert" style={{ marginBottom: 16 }}>🎟️ <Link href="/register" style={{ color: 'var(--accent)', fontWeight: 700 }}>Create a free account</Link> to complete challenges, earn XP and build your streak.</div>}
      <div className="grid cols-3">
        {data.challenges.map((c: any) => (
          <div key={c.id} className="card" style={{ opacity: c.closed ? 0.6 : 1, borderColor: c.me?.completed ? 'var(--good)' : undefined }}>
            {c.cover_url && !c.locked && <img src={c.cover_url} alt="" style={{ borderRadius: 12, aspectRatio: '16/9', objectFit: 'cover', width: '100%', marginBottom: 12 }} />}
            {c.locked && <div style={{ aspectRatio: '16/9', borderRadius: 12, background: 'linear-gradient(135deg,#7c5cff,#f472b6)', display: 'grid', placeItems: 'center', fontSize: 54, marginBottom: 12 }}>🎁</div>}
            <div className="spread"><span className="chip">{c.kind}</span><span className="chip good">+{c.xp_reward ?? c.xpReward} XP</span></div>
            <h3 style={{ marginTop: 10 }}>{c.title}</h3>
            <p className="small muted">{c.description}</p>
            {c.locked ? <div className="chip warn">Opens {until(c.opensAt)}</div> : c.closed ? <div className="chip">Closed</div> : (
              <div className="spread">
                {c.kind === 'trivia' ? <Link href={`/quizzes/${c.quiz_id}?daily=${c.id}`} className="btn sm">Start quiz</Link> : <Link href={`/play/${c.game_slug}?daily=${c.id}`} className="btn sm">{c.me ? 'Play again' : 'Play'}</Link>}
                <div className="small muted">{c.me?.completed ? '✅ Completed' : c.me ? `Best ${scoreFmt(c.me.best_score, c.game_slug)}` : `${c.players} playing`}</div>
              </div>)}
            {!c.locked && <button className="btn ghost sm" style={{ marginTop: 8, padding: 0 }} onClick={() => openLb(c)}>View today's ranking →</button>}
            {c.closes_at && !c.closed && !c.locked && <div className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>⏱ Closes {until(c.closes_at)}</div>}
          </div>))}
      </div>
      {suggest.data?.suggestions?.length ? <div className="card section"><div className="row" style={{ alignItems: 'flex-start' }}><div className="avatar" style={{ background: 'linear-gradient(135deg,#7c5cff,#22d3ee)' }}>✨</div><div style={{ flex: 1 }}><b>Nova, your AI entertainer</b><p className="muted" style={{ margin: '4px 0 10px' }}>{suggest.data.intro}</p>
        <div className="grid cols-3">{suggest.data.suggestions.map((s: any, i: number) => <Link key={i} href={s.link} className="card" style={{ padding: 12, background: 'var(--card2)' }}><b>{s.title}</b><div className="small muted">{s.reason}</div></Link>)}</div></div></div></div> : null}
      <Modal open={!!lb} onClose={() => { setLb(null); reload(); }} title={lb?.c?.title ?? ''}><Leaderboard rows={lb?.rows} me={me?.username} slug={lb?.c?.game_slug} scoreLabel={lb?.c?.kind === 'trivia' ? 'Score %' : 'Score'} /></Modal>
    </>
  );
}
