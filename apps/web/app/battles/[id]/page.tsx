'use client';
import Link from 'next/link';
import { use } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { RequireAuth } from '../../../components/RequireAuth';
import { Avatar, Loading, ErrorBox, useToast } from '../../../components/ui';
import { scoreFmt, until } from '../../../lib/format';

function Battle({ id }: { id: string }) {
  const { me } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const { data: b, error } = useApi<any>(`/battles/${id}`);
  if (error) return <ErrorBox error={error} />;
  if (!b) return <Loading h={300} />;
  const myScore = b.is_challenger ? b.challenger_score : b.opponent_score;
  const open = ['pending', 'active'].includes(b.status);
  const link = typeof window !== 'undefined' ? `${window.location.origin}/battle/${b.invite_code}` : '';
  const Side = ({ name, avatar, score, win }: any) => <div className="card center" style={{ flex: 1, borderColor: win ? 'var(--good)' : undefined }}>
    <div style={{ display: 'flex', justifyContent: 'center' }}><Avatar name={name ?? '?'} avatar={avatar} size="lg" /></div><h3 style={{ marginTop: 10 }}>{name ?? 'Open seat'}</h3>
    <div style={{ fontSize: 30, fontWeight: 900, marginTop: 6 }}>{score === null ? '—' : scoreFmt(score, b.game_slug)}</div>{win && <div className="chip good">Winner 🏆</div>}</div>;
  return (
    <>
      <div className="page-head"><div><Link href="/battles" className="small muted">← Battles</Link><h1>⚔️ {b.game_title}</h1><p>{open ? `Expires ${until(b.expires_at)}` : `Battle ${b.status}`}</p></div></div>
      <div className="row" style={{ alignItems: 'stretch' }}>
        <Side name={b.challenger_name} avatar={b.challenger_avatar} score={b.challenger_score} win={b.winner === b.challenger} />
        <div style={{ alignSelf: 'center', fontWeight: 900, fontSize: 26 }}>VS</div>
        <Side name={b.opponent_name} avatar={b.opponent_avatar} score={b.opponent_score} win={b.winner && b.winner === b.opponent} />
      </div>
      <div className="row wrap section" style={{ justifyContent: 'center' }}>
        {open && myScore === null && (b.is_challenger || b.opponent) && <Link href={`/play/${b.game_slug}?battle=${b.id}`} className="btn lg">▶ Play your turn</Link>}
        {open && !b.opponent && b.is_challenger && <button className="btn lg secondary" onClick={async () => { await navigator.clipboard.writeText(link); toast('Invite link copied'); }}>🔗 Copy invite link</button>}
        {open && !b.is_challenger && myScore === null && <button className="btn ghost" onClick={async () => { await api(`/battles/${b.id}/decline`, { body: {} }); router.push('/battles'); }}>Decline</button>}
        {b.status === 'completed' && <button className="btn lg" onClick={async () => { const opp = b.is_challenger ? b.opponent : b.challenger; const r = await api('/battles', { body: { gameId: b.game_id, opponent: opp, rematchOf: b.id } }).catch((e) => { toast(e.message); return null; }); if (r) router.push(`/play/${b.game_slug}?battle=${r.id}`); }}>🔁 Rematch</button>}
      </div>
      <p className="center small muted">{me && 'One attempt each. Your opponent’s score stays hidden until you’ve played.'}</p>
    </>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = use(params); return <RequireAuth><Battle id={id} /></RequireAuth>; }
