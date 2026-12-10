'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { useT, LANGS, type Lang } from '../lib/i18n';
import { api, trackEvent } from '../lib/api';
import { Avatar } from './ui';

export function Nav() {
  const { me, logout, isStaff } = useAuth();
  const { t, lang, setLang } = useT();
  const path = usePathname();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [unread, setUnread] = useState(0);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    try { const th = (localStorage.getItem('bal_theme') as any) ?? 'dark'; setTheme(th); document.documentElement.dataset.theme = th; } catch { /* */ }
  }, []);
  useEffect(() => { trackEvent('page_view', { path }); setMenu(false); }, [path]);
  useEffect(() => {
    if (!me) return;
    const load = () => api('/me/notifications').then((r) => setUnread(r.unread)).catch(() => undefined);
    load(); const i = setInterval(load, 60000); return () => clearInterval(i);
  }, [me]);

  const toggleTheme = () => { const th = theme === 'dark' ? 'light' : 'dark'; setTheme(th); document.documentElement.dataset.theme = th; try { localStorage.setItem('bal_theme', th); } catch { /* */ } };
  const links: [string, string][] = [['/', t('home')], ['/games', t('games')], ['/arena', t('arena')], ['/tournaments', t('tournaments')], ['/shows', t('shows')], ['/battles', t('battles')], ['/leaderboards', t('leaderboards')]];
  const active = (h: string) => (h === '/' ? path === '/' : path.startsWith(h));

  return (
    <>
      <nav className="nav"><div className="container nav-inner">
        <Link href="/" className="logo"><span className="logo-mark">B</span><span>Ballose</span></Link>
        <div className="nav-links">{links.map(([h, l]) => <Link key={h} href={h} className={active(h) ? 'active' : ''}>{l}</Link>)}</div>
        <form className="nav-right" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { trackEvent('search', { q: q.slice(0, 60) }); router.push(`/games?q=${encodeURIComponent(q.trim())}`); } }}>
          <input className="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search games" />
        </form>
        <div className="nav-right">
          <button className="btn ghost sm" onClick={toggleTheme} aria-label="Toggle theme">{theme === 'dark' ? '☀️' : '🌙'}</button>
          {me ? (
            <div style={{ position: 'relative' }}>
              <button className="btn ghost sm badge-dot" data-count={unread} onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu}>
                <Avatar name={me.displayName} avatar={me.avatar} /><span className="small" style={{ fontWeight: 800 }}>Lv {me.progress.level}</span>
              </button>
              {menu && (
                <div className="card" role="menu" style={{ position: 'absolute', right: 0, top: 48, width: 240, padding: 8, boxShadow: 'var(--shadow)' }}>
                  <div style={{ padding: '8px 10px' }}><b>{me.displayName}</b><div className="small muted">@{me.username}{me.isPremium ? ' · ⭐ Premium' : ''}</div></div>
                  {[['/passport', '🎫 ' + t('passport')], ['/teams', '🛡️ ' + t('teams')], ['/create', '✍️ ' + t('create')], ['/notifications', `🔔 Notifications${unread ? ` (${unread})` : ''}`], ['/friends', '👥 ' + t('friends')], [`/u/${me.username}`, '👤 Profile'], ['/store', '🛍️ ' + t('store')], ['/premium', '⭐ ' + t('premium')], ['/settings', '⚙️ ' + t('settings')],
                    ...(['developer', 'admin', 'superadmin'].includes(me.role) ? [['/developer', '🛠️ Developer portal']] : []), ...(['business', 'admin', 'superadmin'].includes(me.role) ? [['/business', '💼 Business portal']] : []),
                    ...(isStaff ? [['/admin', '🛡️ Admin']] : [])].map(([h, l]) => <Link key={h} href={h} className="btn ghost sm" style={{ justifyContent: 'flex-start', width: '100%' }}>{l}</Link>)}
                  <select className="select" style={{ margin: '6px 0' }} value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>
                  <button className="btn secondary sm" style={{ width: '100%' }} onClick={async () => { await logout(); router.push('/'); }}>{t('signout')}</button>
                </div>
              )}
            </div>
          ) : (
            <><Link href="/login" className="btn ghost sm">{t('signin')}</Link><Link href="/register" className="btn sm">{t('signup')}</Link></>
          )}
        </div>
      </div></nav>
      <div className="mobile-tabs">
        {[['/', '🏠', t('home')], ['/games', '🎮', t('games')], ['/arena', '🏟️', t('arena')], ['/battles', '⚔️', t('battles')], [me ? '/passport' : '/login', '🎫', me ? t('passport') : t('signin')]].map(([h, i, l]) =>
          <Link key={h} href={h} className={active(h) ? 'active' : ''}><span>{i}</span>{l}</Link>)}
      </div>
    </>
  );
}

export function Footer() {
  return <footer className="footer"><div className="container footer-grid">
    <div><div className="logo" style={{ fontSize: 18 }}><span className="logo-mark">B</span>Ballose</div><p className="small">Play. Compete. Connect.<br />© {new Date().getFullYear()} Ballose</p></div>
    <div><b>Play</b><Link href="/games">All games</Link><Link href="/arena">Daily Arena</Link><Link href="/tournaments">Tournaments</Link><Link href="/shows">Live shows</Link><Link href="/quizzes">Quizzes</Link></div>
    <div><b>Community</b><Link href="/leaderboards">Leaderboards</Link><Link href="/teams">Teams</Link><Link href="/create">Creator Arena</Link><Link href="/premium">Premium</Link></div>
    <div><b>Partners</b><Link href="/developers">For developers</Link><Link href="/for-business">For business</Link><Link href="/business">Business portal</Link><Link href="/developer">Developer portal</Link></div>
    <div><b>Help</b><Link href="/support">Support</Link><Link href="/legal/terms">Terms</Link><Link href="/legal/privacy">Privacy</Link><Link href="/legal/safety">Safety & parents</Link><Link href="/legal/competition-rules">Competition rules</Link></div>
  </div></footer>;
}
