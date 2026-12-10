'use client';
import { useEffect, useState } from 'react';
import { useApi } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { Leaderboard, Tabs } from '../../components/ui';
import { flag, num } from '../../lib/format';

export default function Leaderboards() {
  const { me } = useAuth();
  const [tab, setTab] = useState<'players' | 'countries' | 'teams' | 'games'>('players');
  const [period, setPeriod] = useState<'weekly' | 'all'>('weekly');
  const players = useApi<any[]>(tab === 'players' ? `/leaderboards/players?period=${period}` : null, [period]);
  const countries = useApi<any[]>(tab === 'countries' ? '/leaderboards/countries' : null);
  const teams = useApi<any[]>(tab === 'teams' ? '/leaderboards/teams' : null);
  const [games, setGames] = useState<any[]>([]);
  const [game, setGame] = useState<string>('');
  const [gp, setGp] = useState<'daily' | 'weekly' | 'all'>('weekly');
  const glb = useApi<any>(game ? `/leaderboards/games/${game}?period=${gp}` : null, [gp]);
  useEffect(() => { api('/games?limit=60&sort=popular').then((r) => { setGames(r.items); if (r.items[0]) setGame(r.items[0].id); }); }, []);
  const slug = games.find((g) => g.id === game)?.slug;
  return (
    <>
      <div className="page-head"><div><h1>🏆 Leaderboards</h1><p>Global rankings across Ballose. Only server-verified scores count.</p></div></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'players', label: '🎫 Top players (XP)' }, { id: 'countries', label: '🌍 Global Arena' }, { id: 'teams', label: '🛡️ Teams' }, { id: 'games', label: '🎮 By game' }]} />
      <div className="card">
        {tab === 'players' && <><div className="row" style={{ marginBottom: 10 }}>{(['weekly', 'all'] as const).map((p) => <button key={p} className={`chip ${period === p ? 'on' : ''}`} onClick={() => setPeriod(p)}>{p === 'weekly' ? 'This week' : 'All time'}</button>)}</div><Leaderboard rows={players.data} me={me?.username} scoreLabel="XP" /></>}
        {tab === 'countries' && <>
          <p className="muted small">Countries ranked by XP earned by their players this week. Represent your country in the Global Entertainment Arena!</p>
          {countries.data?.length ? <table className="table"><thead><tr><th>#</th><th>Country</th><th>Players</th><th style={{ textAlign: 'right' }}>XP</th></tr></thead><tbody>
            {countries.data.map((c: any) => <tr key={c.country}><td className={`rank rank-${c.rank}`}>{c.rank}</td><td style={{ fontSize: 18 }}>{flag(c.country)} <b style={{ fontSize: 14 }}>{c.country}</b></td><td>{num(c.players)}</td><td style={{ textAlign: 'right', fontWeight: 800 }}>{num(c.score)}</td></tr>)}
          </tbody></table> : <div className="empty">No country scores yet this week.</div>}</>}
        {tab === 'teams' && <Leaderboard rows={teams.data?.map((t: any) => ({ ...t, name: `[${t.tag}] ${t.name}` }))} scoreLabel="Team points" />}
        {tab === 'games' && <>
          <div className="row wrap" style={{ marginBottom: 12 }}>
            <select className="select" style={{ width: 240 }} value={game} onChange={(e) => setGame(e.target.value)} aria-label="Game">{games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
            {(['daily', 'weekly', 'all'] as const).map((p) => <button key={p} className={`chip ${gp === p ? 'on' : ''}`} onClick={() => setGp(p)}>{p}</button>)}
          </div>
          <Leaderboard rows={glb.data?.entries} me={me?.username} slug={slug} showCountry />
        </>}
      </div>
    </>
  );
}
