'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '../../lib/api';
import { GameCard, Empty } from '../../components/ui';
import { CATEGORY_ICONS } from '../../lib/format';

function Catalog() {
  const sp = useSearchParams();
  const router = useRouter();
  const [cats, setCats] = useState<any[]>([]);
  const [data, setData] = useState<any>(null);
  const f = { q: sp.get('q') ?? '', category: sp.get('category') ?? '', sort: sp.get('sort') ?? 'popular', difficulty: sp.get('difficulty') ?? '', device: sp.get('device') ?? '' };
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp.toString()); if (v) n.set(k, v); else n.delete(k); router.push(`/games?${n.toString()}`); };
  useEffect(() => { api('/games/categories').then(setCats).catch(() => undefined); }, []);
  useEffect(() => {
    setData(null);
    const p = new URLSearchParams({ limit: '60' }); Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    api(`/games?${p}`).then(setData).catch(() => setData({ items: [], total: 0 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp.toString()]);
  return (
    <>
      <div className="page-head"><div><h1>Games</h1><p>{data ? `${data.total} games` : 'Loading…'}{f.q ? ` matching “${f.q}”` : ''}</p></div>
        <form onSubmit={(e) => { e.preventDefault(); set('q', (e.currentTarget.elements.namedItem('q') as HTMLInputElement).value); }} className="row">
          <input name="q" className="input" defaultValue={f.q} placeholder="Search by name or tag" style={{ width: 260 }} /><button className="btn">Search</button>
        </form>
      </div>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <button className={`chip ${!f.category ? 'on' : ''}`} onClick={() => set('category', '')}>All</button>
        {cats.map((c) => <button key={c.category} className={`chip ${f.category === c.category ? 'on' : ''}`} onClick={() => set('category', c.category)}>{CATEGORY_ICONS[c.category] ?? '🎮'} {c.category}</button>)}
      </div>
      <div className="row wrap" style={{ marginBottom: 20 }}>
        <select className="select" style={{ width: 170 }} value={f.sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort">
          <option value="popular">Most played</option><option value="trending">Trending</option><option value="new">Newest</option><option value="rating">Top rated</option><option value="az">A–Z</option>
        </select>
        <select className="select" style={{ width: 150 }} value={f.difficulty} onChange={(e) => set('difficulty', e.target.value)} aria-label="Difficulty"><option value="">Any difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
        <select className="select" style={{ width: 150 }} value={f.device} onChange={(e) => set('device', e.target.value)} aria-label="Device"><option value="">Any device</option><option value="mobile">Mobile</option><option value="desktop">Desktop</option></select>
      </div>
      {!data ? <div className="games-grid">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 200 }} />)}</div>
        : data.items.length ? <div className="games-grid">{data.items.map((g: any) => <GameCard key={g.id} g={g} />)}</div>
        : <Empty>No games match those filters.</Empty>}
    </>
  );
}
export default function GamesPage() { return <Suspense><Catalog /></Suspense>; }
