'use client';
import Link from 'next/link';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CATEGORY_ICONS, flag, num, scoreFmt } from '../lib/format';

export function GameCard({ g, href, badge }: { g: any; href?: string; badge?: ReactNode }) {
  return (
    <Link href={href ?? `/games/${g.slug}`} className="game-card">
      <div className="cover">
        {g.cover_url ? <img src={g.cover_url} alt="" loading="lazy" /> : null}
        {badge ? <div className="cover-badge">{badge}</div> : null}
      </div>
      <div className="meta">
        <div className="title">{g.title}</div>
        <div className="sub"><span>{CATEGORY_ICONS[g.category] ?? '🎮'} {g.category}</span>{g.rating_count > 0 && <span>★ {Number(g.rating_avg).toFixed(1)}</span>}</div>
      </div>
    </Link>
  );
}

export function Section({ title, href, children, action }: { title: ReactNode; href?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head"><h2>{title}</h2>{href ? <Link href={href}>See all →</Link> : action}</div>
      {children}
    </section>
  );
}

export function GameRow({ games, empty }: { games: any[] | undefined | null; empty?: string }) {
  if (!games) return <div className="scroller">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 200 }} />)}</div>;
  if (!games.length) return <div className="empty">{empty ?? 'Nothing here yet.'}</div>;
  return <div className="scroller">{games.map((g) => <GameCard key={g.id ?? g.slug} g={g} />)}</div>;
}

const COLORS = ['#7c5cff', '#22d3ee', '#f472b6', '#34d399', '#fbbf24', '#f87171', '#60a5fa', '#a78bfa'];
export function Avatar({ name, avatar, size }: { name?: string; avatar?: any; size?: 'lg' }) {
  const n = name ?? '?';
  const color = avatar?.color ?? COLORS[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  return <div className={`avatar ${size ?? ''}`} style={{ background: color }} aria-hidden>{avatar?.emoji ?? n.slice(0, 1).toUpperCase()}</div>;
}

export function Leaderboard({ rows, me, slug, showCountry, scoreLabel = 'Score' }: { rows: any[] | null | undefined; me?: string; slug?: string; showCountry?: boolean; scoreLabel?: string }) {
  if (!rows) return <div className="skeleton" style={{ height: 240 }} />;
  if (!rows.length) return <div className="empty">No scores yet — be the first!</div>;
  return (
    <div className="table-wrap"><table className="table">
      <thead><tr><th>#</th><th>Player</th>{showCountry && <th />}<th style={{ textAlign: 'right' }}>{scoreLabel}</th></tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={i} className={me && r.username === me ? 'me' : ''}>
          <td className={`rank rank-${r.rank}`}>{r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</td>
          <td>{r.username ? <Link href={`/u/${r.username}`} className="row"><Avatar name={r.display_name ?? r.username} avatar={r.avatar} /><span><b>{r.display_name ?? r.username}</b>{r.level ? <span className="faint small"> · Lv {r.level}</span> : null}</span></Link> : <b>{r.name ?? r.country}</b>}</td>
          {showCountry && <td>{flag(r.country)}</td>}
          <td style={{ textAlign: 'right', fontWeight: 800 }}>{scoreFmt(r.score ?? r.points, slug)}</td>
        </tr>))}
      </tbody></table></div>
  );
}

export function Stat({ k, v, sub }: { k: string; v: ReactNode; sub?: ReactNode }) {
  return <div className="stat"><div className="k">{k}</div><div className="v">{v}</div>{sub ? <div className="small muted">{sub}</div> : null}</div>;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>;
}

export function Progress({ pct }: { pct: number }) { return <div className="progress" role="progressbar" aria-valuenow={Math.round(pct * 100)}><div style={{ width: `${Math.max(2, Math.min(100, pct * 100))}%` }} /></div>; }

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }
export function Loading({ h = 200 }: { h?: number }) { return <div className="skeleton" style={{ height: h }} />; }
export function ErrorBox({ error }: { error: string | null }) { return error ? <div className="alert error">{error}</div> : null; }

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  if (!open) return null;
  return <div className="modal-bg" onClick={onClose}><div className="modal" role="dialog" aria-modal onClick={(e) => e.stopPropagation()}>
    <div className="spread" style={{ marginBottom: 14 }}><h2>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button></div>{children}</div></div>;
}

const ToastCtx = createContext<(msg: ReactNode) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: ReactNode }[]>([]);
  const push = useCallback((msg: ReactNode) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, msg }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4000);
  }, []);
  return <ToastCtx.Provider value={push}>{children}<div className="toasts" aria-live="polite">{items.map((i) => <div key={i.id} className="toast">{i.msg}</div>)}</div></ToastCtx.Provider>;
}
export const useToast = () => useContext(ToastCtx);

/** Small dependency-free SVG charts for dashboards. */
export function BarChart({ data, x, y, color = 'var(--primary)' }: { data: any[]; x: string; y: string; color?: string }) {
  if (!data?.length) return <Empty>No data yet</Empty>;
  const W = 600, H = 180, pad = 24, max = Math.max(1, ...data.map((d) => Number(d[y]) || 0)), bw = (W - pad) / data.length;
  return <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${y} by ${x}`}>
    {data.map((d, i) => { const h = ((Number(d[y]) || 0) / max) * (H - pad - 10); return <g key={i}><rect x={pad + i * bw + 2} y={H - pad - h} width={Math.max(1, bw - 4)} height={h} rx={3} fill={color}><title>{`${String(d[x]).slice(0, 10)}: ${num(d[y])}`}</title></rect></g>; })}
    <text x={pad} y={H - 6}>{String(data[0][x]).slice(5, 10)}</text><text x={W - 40} y={H - 6}>{String(data[data.length - 1][x]).slice(5, 10)}</text><text x={0} y={12}>{num(max)}</text>
  </svg>;
}
export function LineChart({ data, x, ys }: { data: any[]; x: string; ys: { key: string; color: string; label: string }[] }) {
  if (!data?.length) return <Empty>No data yet</Empty>;
  const W = 600, H = 180, pad = 24, max = Math.max(1, ...data.flatMap((d) => ys.map((s) => Number(d[s.key]) || 0)));
  const px = (i: number) => pad + (i / Math.max(1, data.length - 1)) * (W - pad - 8), py = (v: number) => H - pad - (v / max) * (H - pad - 10);
  return <div><svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img">
    {ys.map((s) => <polyline key={s.key} fill="none" stroke={s.color} strokeWidth={2.5} points={data.map((d, i) => `${px(i)},${py(Number(d[s.key]) || 0)}`).join(' ')} />)}
    <text x={pad} y={H - 6}>{String(data[0][x]).slice(5, 10)}</text><text x={W - 40} y={H - 6}>{String(data[data.length - 1][x]).slice(5, 10)}</text><text x={0} y={12}>{num(max)}</text>
  </svg><div className="row small muted">{ys.map((s) => <span key={s.key}><span style={{ color: s.color }}>●</span> {s.label}</span>)}</div></div>;
}
