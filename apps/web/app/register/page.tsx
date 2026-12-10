'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth';
import { ErrorBox } from '../../components/ui';

const YEAR = new Date().getFullYear();

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [f, setF] = useState({ email: '', username: '', password: '', birthYear: '', country: '', parentalEmail: '', marketingConsent: false, acceptTerms: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const age = f.birthYear ? YEAR - Number(f.birthYear) : null;
  const child = age !== null && age < 13;
  const minor = age !== null && age < 18;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      await register({ email: f.email, username: f.username, password: f.password, birthYear: Number(f.birthYear), country: f.country || undefined,
        parentalEmail: f.parentalEmail || undefined, marketingConsent: minor ? false : f.marketingConsent, acceptTerms: f.acceptTerms });
      router.push('/passport?welcome=1');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card pad-lg" style={{ maxWidth: 520, margin: '30px auto' }}>
      <h1>Join Ballose</h1><p className="muted">Free forever. Save your scores, earn XP and badges, and battle friends.</p>
      <form onSubmit={submit}>
        <ErrorBox error={err} />
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" className="input" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <label className="label" htmlFor="username">Username</label>
        <input id="username" className="input" autoComplete="username" pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers or underscores" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required />
        <label className="label" htmlFor="password">Password</label>
        <input id="password" type="password" className="input" autoComplete="new-password" minLength={10} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        <div className="small faint" style={{ marginTop: 4 }}>At least 10 characters.</div>
        <div className="field-row">
          <div><label className="label" htmlFor="by">Year of birth</label>
            <select id="by" className="select" value={f.birthYear} onChange={(e) => setF({ ...f, birthYear: e.target.value })} required><option value="">Select…</option>{Array.from({ length: 95 }, (_, i) => YEAR - 5 - i).map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
          <div><label className="label" htmlFor="cc">Country (optional)</label>
            <select id="cc" className="select" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}><option value="">—</option>{[['ET', 'Ethiopia'], ['KE', 'Kenya'], ['NG', 'Nigeria'], ['GH', 'Ghana'], ['ZA', 'South Africa'], ['EG', 'Egypt'], ['TZ', 'Tanzania'], ['UG', 'Uganda'], ['RW', 'Rwanda'], ['US', 'United States'], ['GB', 'United Kingdom'], ['FR', 'France'], ['DE', 'Germany'], ['IN', 'India'], ['BR', 'Brazil'], ['AE', 'UAE'], ['SA', 'Saudi Arabia']].map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></div>
        </div>
        {child && <><label className="label" htmlFor="pe">Parent or guardian email</label><input id="pe" type="email" className="input" value={f.parentalEmail} onChange={(e) => setF({ ...f, parentalEmail: e.target.value })} required />
          <div className="small faint" style={{ marginTop: 4 }}>Players under 13 need a parent or guardian. We'll ask them to approve the account.</div></>}
        {minor && <div className="alert" style={{ marginTop: 12 }}>🛡️ Players under 18 get extra protection: private profile, no direct messages, no personalised ads, and purchases need a parent's approval.</div>}
        {!minor && <label className="check"><input type="checkbox" checked={f.marketingConsent} onChange={(e) => setF({ ...f, marketingConsent: e.target.checked })} /> Send me news about events and new games (optional)</label>}
        <label className="check"><input type="checkbox" checked={f.acceptTerms} onChange={(e) => setF({ ...f, acceptTerms: e.target.checked })} required /> I agree to the <Link href="/legal/terms" style={{ color: 'var(--accent)' }}>Terms</Link> and <Link href="/legal/privacy" style={{ color: 'var(--accent)' }}>Privacy Policy</Link>.</label>
        <button className="btn lg" style={{ width: '100%', marginTop: 8 }} disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="small muted center" style={{ marginTop: 16 }}>Already have an account? <Link href="/login" style={{ color: 'var(--accent)', fontWeight: 700 }}>Sign in</Link></p>
    </div>
  );
}
