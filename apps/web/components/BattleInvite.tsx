'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Avatar, ErrorBox } from './ui';

export function BattleInvite({ gameId, gameTitle, onDone }: { gameId: string; gameTitle: string; onDone?: () => void }) {
  const { me } = useAuth();
  const router = useRouter();
  const [friends, setFriends] = useState<any[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [battleId, setBattleId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (me) api('/friends').then((r) => setFriends(r.friends)).catch(() => undefined); }, [me]);
  if (!me) return <p>Please <Link href="/login" style={{ color: 'var(--accent)' }}>sign in</Link> to battle friends.</p>;
  const create = async (opponent?: string) => {
    setErr(null);
    try {
      const r = await api('/battles', { body: { gameId, opponent } });
      setBattleId(r.id);
      if (!opponent) setLink(`${window.location.origin}/battle/${r.inviteCode}`);
      else { onDone?.(); router.push(`/play/${(await api(`/battles/${r.id}`)).game_slug}?battle=${r.id}`); }
    } catch (e: any) { setErr(e.message); }
  };
  const share = async () => {
    if (!link) return;
    const text = `I challenge you to ${gameTitle} on Ballose! Beat my score:`;
    if (navigator.share) await navigator.share({ title: 'Ballose battle', text, url: link }).catch(() => undefined);
    else { await navigator.clipboard.writeText(`${text} ${link}`); }
  };
  return (
    <div className="stack">
      <ErrorBox error={err} />
      <p className="muted small">Each player gets one attempt. Scores stay hidden until you both play. Battles expire after 48 hours.</p>
      {friends.length ? <div><b>Challenge a friend</b>{friends.map((f) => (
        <div key={f.username} className="spread" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
          <div className="row"><Avatar name={f.display_name} avatar={f.avatar} /><span>{f.display_name} <span className="faint small">@{f.username}</span></span></div>
          <button className="btn sm" onClick={() => create(f.username)}>Challenge</button>
        </div>))}</div> : <p className="small muted">No friends yet — share an invite link instead.</p>}
      <div className="divider" />
      {!link ? <button className="btn secondary" style={{ width: '100%' }} onClick={() => create()}>🔗 Create an invite link</button> : (
        <div className="stack">
          <input className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
          <div className="row"><button className="btn" onClick={share}>Share link</button>{battleId && <Link className="btn secondary" href={`/battles/${battleId}`} onClick={onDone}>Play my turn</Link>}</div>
        </div>)}
    </div>
  );
}
