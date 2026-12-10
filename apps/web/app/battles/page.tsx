'use client';
import Link from 'next/link';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { RequireAuth } from '../../components/RequireAuth';
import { Empty, Loading } from '../../components/ui';
import { scoreFmt, until, ago } from '../../lib/format';

function Battles() {
  const { me } = useAuth();
  const { data } = useApi<any[]>('/battles');
  if (!data) return <Loading h={300} />;
  const open = data.filter((b) => ['pending', 'active'].includes(b.status));
  const done = data.filter((b) => !['pending', 'active'].includes(b.status));
  const Row = ({ b }: { b: any }) => {
    const mine = b.is_challenger ? b.challenger_score : b.opponent_score;
    const theirs = b.is_challenger ? b.opponent_score : b.challenger_score;
    const opp = b.is_challenger ? (b.opponent_name ?? 'Waiting for someone to accept') : b.challenger_name;
    const myTurn = ['pending', 'active'].includes(b.status) && mine === null && (b.is_challenger || b.opponent);
    return <Link href={`/battles/${b.id}`} className="card spread" style={{ marginBottom: 10 }}>
      <div className="row"><img src={b.cover_url} alt="" style={{ width: 64, height: 48, borderRadius: 8, objectFit: 'cover' }} /><div><b>{b.game_title}</b><div className="small muted">vs {opp}</div></div></div>
      <div style={{ textAlign: 'right' }}>
        {b.status === 'completed' ? <span className={`chip ${b.winner === me?.username ? 'good' : b.winner ? 'bad' : ''}`}>{b.winner === me?.username ? 'Won' : b.winner ? 'Lost' : 'Draw'} · {scoreFmt(mine, b.game_slug)} – {scoreFmt(theirs, b.game_slug)}</span>
          : myTurn ? <span className="chip warn">Your turn</span> : b.status === 'expired' || b.status === 'declined' ? <span className="chip">{b.status}</span> : <span className="chip">Waiting · expires {until(b.expires_at)}</span>}
        <div className="tiny faint">{ago(b.created_at)}</div>
      </div>
    </Link>;
  };
  return (
    <>
      <div className="page-head"><div><h1>⚔️ Battles</h1><p>Challenge friends to any game. One attempt each, scores hidden until both have played.</p></div><Link href="/battles/new" className="btn">＋ New battle</Link></div>
      <h2 style={{ marginBottom: 12 }}>Open</h2>
      {open.length ? open.map((b) => <Row key={b.id} b={b} />) : <Empty>No open battles. Start one!</Empty>}
      <h2 style={{ margin: '28px 0 12px' }}>History</h2>
      {done.length ? done.map((b) => <Row key={b.id} b={b} />) : <Empty>No finished battles yet.</Empty>}
    </>
  );
}
export default function Page() { return <RequireAuth><Battles /></RequireAuth>; }
