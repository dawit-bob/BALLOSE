'use client';
import Link from 'next/link';
import { useApi } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { useT } from '../lib/i18n';
import { GameRow, Section, Empty } from '../components/ui';
import { AdSlot } from '../components/AdSlot';
import { CATEGORY_ICONS, until } from '../lib/format';

export default function Home() {
  const { data } = useApi<any>('/home');
  const { me } = useAuth();
  const { t } = useT();
  const hero = data?.featured?.[0];
  return (
    <>
      <div className="hero">
        <div>
          {me ? <div className="chip" style={{ marginBottom: 12 }}>👋 Welcome back, {me.displayName} · Level {me.progress.level}</div> : <div className="chip" style={{ marginBottom: 12 }}>🎮 Free · No downloads</div>}
          <h1>{t('heroTitle')}</h1>
          <p>{t('heroText')}</p>
          <div className="row wrap">
            <Link href={hero ? `/play/${hero.slug}` : '/games'} className="btn lg">▶ {t('playNow')}{hero ? `: ${hero.title}` : ''}</Link>
            <Link href="/arena" className="btn lg secondary">🏟️ {t('arena')}</Link>
          </div>
          {data?.personal?.pendingBattles ? <p className="small" style={{ marginTop: 14 }}><Link href="/battles" style={{ color: 'var(--accent)', fontWeight: 700 }}>⚔️ {data.personal.pendingBattles} battle{data.personal.pendingBattles > 1 ? 's' : ''} waiting for you →</Link></p> : null}
        </div>
        <Link href={hero ? `/games/${hero.slug}` : '/games'} className="hero-art">{hero?.cover_url ? <img src={hero.cover_url} alt={hero.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div className="skeleton" style={{ height: '100%' }} />}</Link>
      </div>

      {data?.seasonalEvents?.length ? data.seasonalEvents.map((e: any) => (
        <div key={e.slug} className="card section" style={{ background: `linear-gradient(120deg, ${e.theme?.primary ?? '#7c5cff'}, ${e.theme?.accent ?? '#22d3ee'})`, color: '#fff', border: 0 }}>
          <div className="spread"><div><h2>🎉 {e.title}</h2><p style={{ margin: '6px 0 0', opacity: .9 }}>{e.description}</p></div><Link href={`/events/${e.slug}`} className="btn secondary">Explore</Link></div>
        </div>)) : null}

      <Section title={`🏟️ ${t('arena')}`} href="/arena">
        {!data ? <div className="skeleton" style={{ height: 110 }} /> : (
          <div className="grid cols-4">{data.daily.map((c: any) => (
            <Link key={c.id} href={c.kind === 'trivia' ? '/arena' : `/play/${c.game_slug}?daily=${c.id}`} className="card" style={{ padding: 14 }}>
              <div className="spread"><span className="chip">{c.kind}</span><span className="chip good">+{c.xp_reward} XP</span></div>
              <h3 style={{ marginTop: 10 }}>{c.title}</h3>
            </Link>))}
          </div>)}
      </Section>

      {me && data?.personal?.continuePlaying?.length ? <Section title="Continue playing"><GameRow games={data.personal.continuePlaying} /></Section> : null}
      {me && data?.personal ? <Section title="✨ Recommended for you"><GameRow games={data.personal.recommended} /></Section> : null}
      <Section title="⭐ Featured" href="/games"><GameRow games={data?.featured} /></Section>

      <div className="grid cols-2 section">
        <div className="card">
          <div className="section-head"><h2>🔴 Live events</h2><Link href="/shows">All shows →</Link></div>
          {!data ? null : data.liveShows.length ? data.liveShows.map((s: any) => (
            <Link key={s.id} href={`/shows/${s.id}`} className="spread" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <div><b>{s.title}</b><div className="small muted">Hosted by {s.host}</div></div>
              {s.status === 'live' ? <span className="chip live">LIVE</span> : <span className="chip">{until(s.scheduled_at)}</span>}
            </Link>)) : <Empty>No shows scheduled.</Empty>}
        </div>
        <div className="card">
          <div className="section-head"><h2>🏆 Popular competitions</h2><Link href="/tournaments">All →</Link></div>
          {!data ? null : data.tournaments.length ? data.tournaments.map((tt: any) => (
            <Link key={tt.id} href={`/tournaments/${tt.id}`} className="spread" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <div><b>{tt.title}</b><div className="small muted">{tt.game_title} · {tt.participants} players</div></div>
              <span className={`chip ${tt.status === 'live' ? 'good' : ''}`}>{tt.status === 'live' ? `ends ${until(tt.ends_at)}` : `starts ${until(tt.starts_at)}`}</span>
            </Link>)) : <Empty>No competitions right now.</Empty>}
        </div>
      </div>

      <Section title="🔥 Trending now" href="/games?sort=trending"><GameRow games={data?.trending} /></Section>
      <AdSlot slot="home_banner" />
      <Section title="⚔️ Battle-ready & multiplayer" href="/battles"><GameRow games={data?.multiplayer} /></Section>
      <Section title="🆕 New releases" href="/games?sort=new"><GameRow games={data?.newReleases} /></Section>
      <Section title="Browse by category">
        <div className="row wrap">{data?.categories?.map((c: any) => <Link key={c.category} href={`/games?category=${c.category}`} className="chip" style={{ padding: '10px 16px', fontSize: 14 }}>{CATEGORY_ICONS[c.category] ?? '🎮'} {c.category} <span className="faint">{c.games}</span></Link>)}</div>
      </Section>
    </>
  );
}
