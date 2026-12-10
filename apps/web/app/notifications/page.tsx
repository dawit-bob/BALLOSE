'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { RequireAuth } from '../../components/RequireAuth';
import { Empty } from '../../components/ui';
import { ago } from '../../lib/format';

function describe(n: any): [string, string | null] {
  const p = n.payload ?? {};
  switch (n.kind) {
    case 'friend_request': return [`@${p.username} sent you a friend request`, '/friends'];
    case 'friend_accepted': return [`@${p.username} accepted your friend request`, `/u/${p.username}`];
    case 'battle_challenge': return [`@${p.from} challenged you to ${p.game}`, `/battles/${p.battleId}`];
    case 'battle_your_turn': return [`Your turn in ${p.game}`, `/battles/${p.battleId}`];
    case 'battle_result': return [p.draw ? `Battle in ${p.game} ended in a draw` : p.won ? `You won the battle in ${p.game}!` : `You lost the battle in ${p.game}`, `/battles/${p.battleId}`];
    case 'battle_accepted': return [`@${p.by} accepted your battle`, `/battles/${p.battleId}`];
    case 'level_up': return [`Level up! You're now level ${p.level}`, '/passport'];
    case 'badge': return [`New badge: ${p.name ?? p.code}`, '/passport'];
    case 'mission_complete': return [`Mission complete: ${p.title} (+${p.xp} XP)`, '/passport'];
    case 'team_invite': return [`@${p.from} invited you to ${p.team}`, `/teams/${p.teamId}`];
    case 'tournament_result': return [`You finished #${p.rank} in ${p.title}`, `/tournaments/${p.tournamentId}`];
    case 'show_live': return [`${p.title} is live now!`, `/shows/${p.showId}`];
    case 'quiz_review': return [`Your quiz “${p.title}” was ${p.decision === 'approve' ? 'approved 🎉' : 'not approved'}${p.notes ? `: ${p.notes}` : ''}`, '/create'];
    case 'game_review': return [`${p.game} v${p.version} was ${p.decision === 'approve' ? 'approved' : 'rejected'}`, '/developer'];
    case 'campaign_review': return [`Campaign “${p.name}” is now ${p.status}`, '/business'];
    case 'premium_active': return ['Premium is active — enjoy ad-free play!', '/premium'];
    case 'renewal_reminder': return ['Your Premium renews in 3 days', '/premium'];
    case 'moderation_warning': return [`A moderator sent you a warning: ${p.notes}`, null];
    case 'support_reply': return [`Support replied about “${p.subject}”: ${p.reply}`, null];
    default: return [n.kind.replace(/_/g, ' '), null];
  }
}

function Notifications() {
  const { data } = useApi<any>('/me/notifications');
  useEffect(() => { if (data?.unread) api('/me/notifications/read', { body: {} }).catch(() => undefined); }, [data?.unread]);
  return <><div className="page-head"><h1>🔔 Notifications</h1></div>
    {data?.items.length ? <div className="card">{data.items.map((n: any) => { const [text, href] = describe(n); const body = <div className="spread" style={{ padding: '12px 0', borderBottom: '1px solid var(--line)', fontWeight: n.read_at ? 400 : 700 }}><span>{text}</span><span className="faint small">{ago(n.created_at)}</span></div>; return href ? <Link key={n.id} href={href}>{body}</Link> : <div key={n.id}>{body}</div>; })}</div> : <Empty>You're all caught up.</Empty>}</>;
}
export default function Page() { return <RequireAuth><Notifications /></RequireAuth>; }
