'use client';
import { use } from 'react';
import { useApi } from '../../../lib/hooks';
import { GameCard, Loading, Empty } from '../../../components/ui';
import { dateTime, until } from '../../../lib/format';

export default function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data } = useApi<any[]>('/events/seasonal');
  if (!data) return <Loading h={300} />;
  const e = data.find((x) => x.slug === slug);
  if (!e) return <Empty>This event has ended or doesn't exist.</Empty>;
  const live = new Date(e.starts_at) <= new Date();
  return (
    <>
      <div className="card pad-lg" style={{ background: `linear-gradient(120deg, ${e.theme?.primary ?? '#7c5cff'}, ${e.theme?.accent ?? '#22d3ee'})`, color: '#fff', border: 0 }}>
        <div className="chip" style={{ background: 'rgba(0,0,0,.25)', color: '#fff', border: 0 }}>{live ? `Ends ${until(e.ends_at)}` : `Starts ${dateTime(e.starts_at)}`}</div>
        <h1 style={{ marginTop: 10 }}>🎉 {e.title}</h1><p style={{ opacity: .9, fontSize: 17 }}>{e.description}</p>
      </div>
      <h2 className="section" style={{ marginBottom: 14 }}>Event games</h2>
      {e.games?.length ? <div className="games-grid">{e.games.map((g: any) => <GameCard key={g.slug} g={g} />)}</div> : <Empty>Games will appear when the event starts.</Empty>}
    </>
  );
}
