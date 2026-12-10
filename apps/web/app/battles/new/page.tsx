'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '../../../lib/api';
import { RequireAuth } from '../../../components/RequireAuth';
import { BattleInvite } from '../../../components/BattleInvite';
import { GameCard } from '../../../components/ui';

function NewBattle() {
  const sp = useSearchParams();
  const [games, setGames] = useState<any[]>([]);
  const [game, setGame] = useState<any>(null);
  useEffect(() => { api('/games?limit=60').then((r) => { const list = r.items.filter((g: any) => g.supports_battles); setGames(list); const pre = sp.get('game'); if (pre) setGame(list.find((g: any) => g.id === pre) ?? null); }); }, [sp]);
  return (
    <>
      <div className="page-head"><div><h1>⚔️ New battle</h1><p>{game ? `Game: ${game.title}` : 'Pick a game for your battle.'}{sp.get('opponent') ? ` · Opponent: @${sp.get('opponent')}` : ''}</p></div>{game && <button className="btn secondary" onClick={() => setGame(null)}>Change game</button>}</div>
      {!game ? <div className="games-grid">{games.map((g) => <div key={g.id} onClick={(e) => { e.preventDefault(); setGame(g); }}><GameCard g={g} href="#" /></div>)}</div>
        : <div className="card" style={{ maxWidth: 560 }}><BattleInvite gameId={game.id} gameTitle={game.title} /></div>}
    </>
  );
}
export default function Page() { return <RequireAuth><Suspense><NewBattle /></Suspense></RequireAuth>; }
