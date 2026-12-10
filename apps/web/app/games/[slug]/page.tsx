'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { GameRow, Leaderboard, Section, Tabs, useToast, Loading, ErrorBox } from '../../../components/ui';
import { CATEGORY_ICONS, num, scoreFmt, ago } from '../../../lib/format';

export default function GameDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { me } = useAuth();
  const toast = useToast();
  const { data, error, reload } = useApi<any>(`/games/${slug}`);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'all'>('weekly');
  const [scope, setScope] = useState<'global' | 'friends' | 'country'>('global');
  const g = data?.game;
  const lb = useApi<any>(g ? `/leaderboards/games/${g.id}?period=${period}&scope=${scope}` : null, [period, scope]);
  const reviews = useApi<any[]>(g ? `/games/${g.id}/reviews` : null);
  const [stars, setStars] = useState(0);
  if (error) return <ErrorBox error={error} />;
  if (!g) return <Loading h={400} />;
  const fav = async () => {
    if (!me) return toast('Sign in to save favourites');
    await api(`/games/${g.id}/favorite`, { method: data.viewer?.favorite ? 'DELETE' : 'POST' }); reload();
  };
  const rate = async (s: number) => {
    try { const r = await api(`/games/${g.id}/rate`, { body: { stars: s } }); setStars(s); toast(r.reviewHeldForModeration ? 'Thanks! Your review will appear after moderation.' : 'Thanks for rating!'); reload(); }
    catch (e: any) { toast(e.status === 404 ? 'Play the game first, then rate it.' : e.message); }
  };
  return (
    <>
      <div className="grid cols-2" style={{ alignItems: 'start' }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}><img src={g.cover_url} alt={g.title} style={{ width: '100%', aspectRatio: '4/3', objectFit: 'cover' }} /></div>
        <div className="stack">
          <div className="row wrap"><span className="chip">{CATEGORY_ICONS[g.category]} {g.category}</span><span className="chip">{g.difficulty}</span><span className="chip">Age {g.age_rating}</span>{g.devices.map((d: string) => <span key={d} className="chip">{d === 'mobile' ? '📱' : '💻'} {d}</span>)}</div>
          <h1>{g.title}</h1>
          <p className="muted" style={{ fontSize: 17 }}>{g.short_description}</p>
          <div className="row wrap">
            <Link href={`/play/${g.slug}`} className="btn lg">▶ Play now</Link>
            {g.supports_battles && <Link href={`/battles/new?game=${g.id}`} className="btn lg secondary">⚔️ Battle a friend</Link>}
            <button className="btn lg ghost" onClick={fav} aria-pressed={!!data.viewer?.favorite}>{data.viewer?.favorite ? '♥ Saved' : '♡ Favourite'}</button>
          </div>
          <div className="row wrap small muted"><span>👥 {num(g.play_count)} plays</span><span>★ {Number(g.rating_avg).toFixed(1)} ({g.rating_count})</span><span>By {g.developer_name}</span>{g.load_size_kb ? <span>⚡ {g.load_size_kb} KB</span> : <span>⚡ Instant load</span>}</div>
          {data.viewer?.best_score != null && <div className="alert">Your best: <b>{scoreFmt(data.viewer.best_score, g.slug)}</b></div>}
          <div className="card"><h3>How to play</h3><p className="muted">{g.instructions}</p></div>
          {me && <div className="row">Rate it: {[1, 2, 3, 4, 5].map((s) => <button key={s} className="btn ghost sm" onClick={() => rate(s)} aria-label={`${s} stars`} style={{ color: (stars || data.viewer?.my_rating || 0) >= s ? 'var(--warn)' : undefined, fontSize: 20 }}>★</button>)}</div>}
        </div>
      </div>
      <div className="grid cols-2 section" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="spread"><h2>🏆 Leaderboard</h2></div>
          <Tabs value={period} onChange={setPeriod} tabs={[{ id: 'daily', label: 'Today' }, { id: 'weekly', label: 'This week' }, { id: 'all', label: 'All time' }]} />
          <div className="row" style={{ marginBottom: 10 }}>{(['global', 'friends', 'country'] as const).map((s) => <button key={s} className={`chip ${scope === s ? 'on' : ''}`} onClick={() => setScope(s)} disabled={s !== 'global' && !me}>{s}</button>)}</div>
          <Leaderboard rows={lb.data?.entries} me={me?.username} slug={g.slug} showCountry />
          {lb.data?.me && <p className="small muted">Your rank: #{lb.data.me.rank}</p>}
        </div>
        <div className="card">
          <h2>About</h2><p className="muted">{g.description}</p>
          <div className="row wrap">{g.tags.map((t: string) => <Link key={t} href={`/games?tag=${t}`} className="chip">#{t}</Link>)}</div>
          <div className="divider" />
          <h3>Reviews</h3>
          {reviews.data?.length ? reviews.data.map((r: any, i: number) => <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}><b>{r.display_name}</b> <span style={{ color: 'var(--warn)' }}>{'★'.repeat(r.stars)}</span> <span className="faint small">{ago(r.created_at)}</span><div className="muted">{r.review}</div></div>) : <p className="muted small">No written reviews yet.</p>}
        </div>
      </div>
      <Section title="You might also like"><GameRow games={data.related} /></Section>
    </>
  );
}
