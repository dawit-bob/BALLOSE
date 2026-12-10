'use client';
import Link from 'next/link';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi } from '../../lib/hooks';
import { api } from '../../lib/api';
import { Avatar, Progress, Stat, Loading, useToast } from '../../components/ui';
import { RequireAuth } from '../../components/RequireAuth';
import { ago, num } from '../../lib/format';

const REASONS: Record<string, string> = { play: 'Played a game', daily: 'Daily challenge', mission: 'Mission complete', battle: 'Battle', quiz: 'Quiz', streak: 'Streak bonus', tournament: 'Tournament prize', live_show: 'Live show', rewarded_ad: 'Bonus reward' };

function Passport() {
  const welcome = useSearchParams().get('welcome');
  const { data, reload } = useApi<any>('/me/passport');
  const toast = useToast();
  if (!data) return <Loading h={500} />;
  const owned = new Set(data.badges.map((b: any) => b.code));
  const equip = async (code: string) => { await api(`/me/items/${code}/equip`, { body: {} }); toast('Equipped!'); reload(); };
  return (
    <>
      {welcome && <div className="alert ok" style={{ marginBottom: 16 }}>🎉 Welcome to Ballose! This is your Gaming Passport — every game you play builds your level, badges and profile. <Link href="/arena" style={{ fontWeight: 800 }}>Start with today's Daily Arena →</Link></div>}
      <div className="card pad-lg" style={{ background: 'radial-gradient(700px 300px at 0% 0%, rgba(124,92,255,.45), transparent), var(--card)' }}>
        <div className="row wrap" style={{ gap: 20 }}>
          <Avatar name={data.player.displayName} avatar={data.player.avatar} size="lg" />
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="tiny faint" style={{ letterSpacing: 2 }}>BALLOSE GAMING PASSPORT</div>
            <h1>{data.player.displayName} {data.player.isPremium && <span className="chip warn">⭐ Premium</span>}</h1>
            <div className="spread small muted" style={{ margin: '10px 0 6px' }}><span>Level <b style={{ color: 'var(--text)', fontSize: 20 }}>{data.progress.level}</b></span><span>{num(data.progress.xp)} / {num(data.progress.nextLevelAt)} XP</span></div>
            <Progress pct={data.progress.pct} />
          </div>
        </div>
      </div>
      <div className="grid cols-4 section">
        <Stat k="Games played" v={num(data.stats.plays)} /><Stat k="Different games" v={num(data.stats.distinct_games)} />
        <Stat k="Battles won" v={num(data.stats.battles_won)} /><Stat k="Daily streak" v={`🔥 ${data.streak.current}`} sub={`Best ${data.streak.longest}`} />
      </div>
      <div className="grid cols-2 section" style={{ alignItems: 'start' }}>
        <div className="card"><h2>🎯 Missions</h2>
          {(['daily', 'weekly', 'once'] as const).map((p) => <div key={p}><div className="tiny faint" style={{ margin: '14px 0 6px', letterSpacing: 1 }}>{p.toUpperCase()}</div>
            {data.missions.filter((m: any) => m.period === p).map((m: any) => <div key={m.code} style={{ padding: '8px 0' }}>
              <div className="spread"><span><b>{m.title}</b> <span className="small muted">{m.description}</span></span><span className={`chip ${m.completed ? 'good' : ''}`}>{m.completed ? '✓' : `+${m.xp_reward} XP`}</span></div>
              <div style={{ marginTop: 6 }}><Progress pct={Math.min(1, m.progress / m.target)} /></div><div className="tiny faint" style={{ marginTop: 2 }}>{Math.min(m.progress, m.target)}/{m.target}</div>
            </div>)}</div>)}
        </div>
        <div className="stack">
          <div className="card"><h2>🏅 Badges <span className="faint small">{data.badges.length}/{data.allBadges.length}</span></h2>
            <div className="grid cols-4" style={{ marginTop: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(92px,1fr))' }}>
              {data.allBadges.map((b: any) => <div key={b.code} title={`${b.name}: ${b.description}`} className="center" style={{ opacity: owned.has(b.code) ? 1 : 0.3, filter: owned.has(b.code) ? 'none' : 'grayscale(1)' }}>
                <div style={{ fontSize: 34 }}>{b.icon}</div><div className="tiny" style={{ fontWeight: 700 }}>{b.name}</div></div>)}
            </div></div>
          <div className="card"><h2>✨ Recent XP</h2>
            {data.recentXp.length ? data.recentXp.map((x: any, i: number) => <div key={i} className="spread small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}><span>{REASONS[x.reason] ?? x.reason}</span><span><b style={{ color: 'var(--good)' }}>+{x.amount}</b> <span className="faint">{ago(x.created_at)}</span></span></div>) : <p className="muted small">Play a game to earn your first XP.</p>}
          </div>
        </div>
      </div>
      <div className="card section"><div className="spread"><h2>🎨 Collection</h2><Link href="/store" className="small" style={{ color: 'var(--accent)' }}>Store →</Link></div>
        <div className="grid cols-4" style={{ marginTop: 12 }}>{data.items.map((it: any) => <div key={it.code} className="card" style={{ background: 'var(--card2)', padding: 12 }}>
          <div style={{ fontSize: 28 }}>{it.asset.emoji ?? (it.kind === 'frame' ? '🖼️' : it.kind === 'theme' ? '🎨' : it.kind === 'title' ? '🏷️' : '✨')}</div>
          <b>{it.name}</b><div className="tiny faint">{it.kind} · {it.source}</div>
          <button className="btn sm secondary" style={{ marginTop: 8 }} disabled={it.equipped} onClick={() => equip(it.code)}>{it.equipped ? 'Equipped' : 'Equip'}</button></div>)}</div>
        {data.nextUnlocks.length ? <p className="small muted" style={{ marginTop: 12 }}>Next unlocks: {data.nextUnlocks.map((n: any) => `${n.name} (Lv ${n.unlock_level})`).join(' · ')}</p> : null}
      </div>
    </>
  );
}
export default function PassportPage() { return <RequireAuth><Suspense><Passport /></Suspense></RequireAuth>; }
