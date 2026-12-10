'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useT, LANGS, type Lang } from '../../lib/i18n';
import { ErrorBox, Tabs, useToast, Avatar } from '../../components/ui';
import { RequireAuth } from '../../components/RequireAuth';

function Settings() {
  const { me, reload, logout } = useAuth();
  const { lang, setLang } = useT();
  const toast = useToast();
  const router = useRouter();
  const [tab, setTab] = useState<'profile' | 'privacy' | 'security' | 'data'>('profile');
  const [p, setP] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mfa, setMfa] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [delPw, setDelPw] = useState('');
  useEffect(() => { if (me) setP({ displayName: me.displayName, bio: me.bio ?? '', avatar: { color: me.avatar?.color ?? '#7c5cff', emoji: me.avatar?.emoji ?? '' }, privacy: me.privacy, marketingConsent: me.marketingConsent }); }, [me]);
  if (!me || !p) return null;
  const save = async (body: any) => { setErr(null); try { await api('/me', { method: 'PATCH', body }); await reload(); toast('Saved'); } catch (e: any) { setErr(e.message); } };
  return (
    <>
      <div className="page-head"><h1>Settings</h1></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'profile', label: 'Profile' }, { id: 'privacy', label: 'Privacy & safety' }, { id: 'security', label: 'Security' }, { id: 'data', label: 'Your data' }]} />
      <ErrorBox error={err} />
      {tab === 'profile' && <div className="card" style={{ maxWidth: 620 }}>
        <div className="row"><Avatar name={p.displayName} avatar={p.avatar} size="lg" /><div className="muted small">Pick a colour and an emoji for your avatar. More avatars unlock as you level up.</div></div>
        <label className="label">Display name</label><input className="input" value={p.displayName} maxLength={40} onChange={(e) => setP({ ...p, displayName: e.target.value })} />
        <label className="label">Bio</label><textarea className="textarea" maxLength={280} value={p.bio} onChange={(e) => setP({ ...p, bio: e.target.value })} />
        <div className="field-row">
          <div><label className="label">Avatar colour</label><input type="color" className="input" style={{ height: 44 }} value={p.avatar.color} onChange={(e) => setP({ ...p, avatar: { ...p.avatar, color: e.target.value } })} /></div>
          <div><label className="label">Avatar emoji</label><select className="select" value={p.avatar.emoji} onChange={(e) => setP({ ...p, avatar: { ...p.avatar, emoji: e.target.value } })}><option value="">Initial</option>{['😎', '🦁', '🐯', '🦊', '🐼', '🚀', '⚽', '🏀', '🎮', '👑', '🌟', '🔥', '☕', '🎧'].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div><label className="label">Language</label><select className="select" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
        </div>
        <button className="btn" style={{ marginTop: 16 }} onClick={() => save({ displayName: p.displayName, bio: p.bio, avatar: { color: p.avatar.color, ...(p.avatar.emoji ? { emoji: p.avatar.emoji } : {}) }, locale: lang })}>Save profile</button>
      </div>}
      {tab === 'privacy' && <div className="card" style={{ maxWidth: 620 }}>
        {me.isMinor && <div className="alert">🛡️ Your account has extra protections because you're under 18. Some options are locked.</div>}
        <label className="label">Who can see my profile</label>
        <select className="select" value={p.privacy.profile} onChange={(e) => setP({ ...p, privacy: { ...p.privacy, profile: e.target.value } })}><option value="public" disabled={me.isMinor}>Everyone</option><option value="friends">Friends only</option><option value="private">Only me</option></select>
        <label className="label">Who can see my activity</label>
        <select className="select" value={p.privacy.activity} onChange={(e) => setP({ ...p, privacy: { ...p.privacy, activity: e.target.value } })}><option value="public">Everyone</option><option value="friends">Friends only</option><option value="private">Only me</option></select>
        <label className="label">Direct messages</label>
        <select className="select" value={p.privacy.messages} disabled={me.isMinor} onChange={(e) => setP({ ...p, privacy: { ...p.privacy, messages: e.target.value } })}><option value="friends">Friends can message me</option><option value="none">Nobody</option></select>
        {!me.isMinor && <label className="check"><input type="checkbox" checked={p.marketingConsent} onChange={(e) => setP({ ...p, marketingConsent: e.target.checked })} /> Email me about events and new games</label>}
        <button className="btn" style={{ marginTop: 12 }} onClick={() => save({ privacy: p.privacy, marketingConsent: p.marketingConsent })}>Save privacy settings</button>
      </div>}
      {tab === 'security' && <div className="grid cols-2" style={{ maxWidth: 1000 }}>
        <div className="card"><h3>Change password</h3>
          <label className="label">Current password</label><input type="password" className="input" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
          <label className="label">New password</label><input type="password" className="input" autoComplete="new-password" minLength={10} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
          <button className="btn" style={{ marginTop: 12 }} onClick={async () => { try { await api('/auth/password', { body: pw }); toast('Password changed. Other devices were signed out.'); setPw({ currentPassword: '', newPassword: '' }); } catch (e: any) { setErr(e.message); } }}>Update password</button>
        </div>
        <div className="card"><h3>Two-factor authentication</h3>
          {me.mfaEnabled ? <p className="alert ok">✅ Enabled</p> : !mfa ? <><p className="muted small">Protect your account with an authenticator app. Required for staff accounts.</p><button className="btn secondary" onClick={async () => setMfa(await api('/auth/mfa/setup', { body: {} }))}>Set up 2FA</button></> : <>
            <p className="small muted">Add this key to your authenticator app (Google Authenticator, Authy, 1Password…), then enter the 6-digit code.</p>
            <code style={{ display: 'block', wordBreak: 'break-all', padding: 10, background: 'var(--bg2)', borderRadius: 10 }}>{mfa.secret}</code>
            <label className="label">Code</label><input className="input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="btn" style={{ marginTop: 10 }} onClick={async () => { try { await api('/auth/mfa/enable', { body: { code } }); await reload(); toast('2FA enabled'); } catch (e: any) { setErr(e.message); } }}>Verify & enable</button></>}
        </div>
      </div>}
      {tab === 'data' && <div className="grid cols-2" style={{ maxWidth: 1000 }}>
        <div className="card"><h3>Download your data</h3><p className="muted small">Get a copy of your profile, play history, XP, badges, friends, payments and campaign consents.</p>
          <button className="btn secondary" onClick={async () => { const d = await api('/auth/export'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })); a.download = `ballose-data-${me.username}.json`; a.click(); }}>Download JSON</button></div>
        <div className="card"><h3>Delete account</h3><p className="muted small">This permanently removes your profile, friends, messages and saves. Leaderboard entries are anonymised. This cannot be undone.</p>
          <label className="label">Confirm with your password</label><input type="password" className="input" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
          <button className="btn danger" style={{ marginTop: 10 }} disabled={!delPw} onClick={async () => { if (!confirm('Delete your Ballose account permanently?')) return; try { await api('/auth/account', { method: 'DELETE', body: { password: delPw } }); await logout(); router.push('/'); } catch (e: any) { setErr(e.message); } }}>Delete my account</button></div>
      </div>}
    </>
  );
}
export default function SettingsPage() { return <RequireAuth><Settings /></RequireAuth>; }
