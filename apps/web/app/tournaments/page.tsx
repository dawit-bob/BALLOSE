'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Empty, Modal, Tabs, ErrorBox } from '../../components/ui';
import { until, dateTime } from '../../lib/format';

export default function Tournaments() {
  const { me, isStaff } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<'live' | 'scheduled' | 'finished'>('live');
  const { data } = useApi<any[]>(`/tournaments?status=${tab}`, [tab]);
  const [open, setOpen] = useState(false);
  const [games, setGames] = useState<any[]>([]);
  const [code, setCode] = useState('');
  const now = new Date(); const later = new Date(Date.now() + 7 * 86400000);
  const [f, setF] = useState({ title: '', gameId: '', format: 'leaderboard', visibility: 'private', startsAt: now.toISOString().slice(0, 16), endsAt: later.toISOString().slice(0, 16), rules: 'Best single score during the event wins. Scores are verified by Ballose.', attemptsAllowed: '', teamBased: false });
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) api('/games?limit=60').then((r) => { setGames(r.items); setF((x) => ({ ...x, gameId: x.gameId || r.items[0]?.id })); }); }, [open]);
  const create = async () => {
    try {
      const t = await api('/tournaments', { body: { ...f, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString(), attemptsAllowed: f.attemptsAllowed ? Number(f.attemptsAllowed) : undefined, prizeType: f.visibility === 'private' ? 'none' : 'xp' } });
      router.push(`/tournaments/${t.id}${t.join_code ? `?code=${t.join_code}` : ''}`);
    } catch (e: any) { setErr(e.message); }
  };
  return (
    <>
      <div className="page-head"><div><h1>🏆 Tournaments</h1><p>Daily, weekly and seasonal competitions. Fair play: every score is verified server-side.</p></div>
        <div className="row">{me && <form className="row" onSubmit={(e) => { e.preventDefault(); if (code) router.push(`/tournaments/join?code=${code}`); }}><input className="input" style={{ width: 140 }} placeholder="Join code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></form>}
          {me && <button className="btn" onClick={() => setOpen(true)}>＋ {isStaff ? 'Create tournament' : 'Private tournament'}</button>}</div></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'live', label: '🔴 Live' }, { id: 'scheduled', label: '📅 Upcoming' }, { id: 'finished', label: '✅ Finished' }]} />
      {data?.length ? <div className="grid cols-3">{data.map((t) => (
        <Link key={t.id} href={`/tournaments/${t.id}`} className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <img src={t.cover_url} alt="" style={{ width: '100%', aspectRatio: '16/8', objectFit: 'cover' }} />
          <div style={{ padding: 16 }}>
            <div className="row wrap"><span className="chip">{t.format}</span><span className="chip">{t.cadence.replace('_', '-')}</span>{t.team_based && <span className="chip">teams</span>}{t.sponsor_name && <span className="chip warn">Sponsored by {t.sponsor_name}</span>}</div>
            <h3 style={{ marginTop: 10 }}>{t.title}</h3>
            <div className="small muted">{t.game_title} · {t.participants} players</div>
            <div className="small" style={{ marginTop: 8 }}>{t.status === 'live' ? `⏱ Ends ${until(t.ends_at)}` : t.status === 'scheduled' ? `Starts ${dateTime(t.starts_at)}` : `Ended ${dateTime(t.ends_at)}`}</div>
            {t.prize_description && <div className="small" style={{ color: 'var(--warn)', marginTop: 4 }}>🎁 {t.prize_description}</div>}
          </div>
        </Link>))}</div> : <Empty>No {tab} tournaments.</Empty>}
      <Modal open={open} onClose={() => setOpen(false)} title={isStaff ? 'Create tournament' : 'Create a private tournament'}>
        <ErrorBox error={err} />
        {!isStaff && <p className="small muted">Private tournaments are for you and friends — share the join code. Prize events are run by Ballose and sponsors.</p>}
        <label className="label">Title</label><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <label className="label">Game</label><select className="select" value={f.gameId} onChange={(e) => setF({ ...f, gameId: e.target.value })}>{games.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</select>
        <div className="field-row">
          <div><label className="label">Format</label><select className="select" value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}><option value="leaderboard">Leaderboard</option><option value="knockout">Knockout</option><option value="league">League</option></select></div>
          {isStaff && <div><label className="label">Visibility</label><select className="select" value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value })}><option value="public">Public</option><option value="private">Private</option></select></div>}
          <div><label className="label">Attempts (blank = unlimited)</label><input className="input" type="number" min={1} value={f.attemptsAllowed} onChange={(e) => setF({ ...f, attemptsAllowed: e.target.value })} /></div>
        </div>
        <div className="field-row"><div><label className="label">Starts</label><input className="input" type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></div><div><label className="label">Ends</label><input className="input" type="datetime-local" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></div></div>
        <label className="check"><input type="checkbox" checked={f.teamBased} onChange={(e) => setF({ ...f, teamBased: e.target.checked })} /> Team tournament (best 3 scores per team count)</label>
        <label className="label">Rules</label><textarea className="textarea" value={f.rules} onChange={(e) => setF({ ...f, rules: e.target.value })} />
        <button className="btn" style={{ marginTop: 12 }} onClick={create}>Create</button>
      </Modal>
    </>
  );
}
