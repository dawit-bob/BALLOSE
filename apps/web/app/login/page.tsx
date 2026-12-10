'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../../lib/auth';
import { ErrorBox } from '../../components/ui';

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get('next') ?? '/';
  const [f, setF] = useState({ login: '', password: '', mfaCode: '' });
  const [mfa, setMfa] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try {
      const r = await login(f.login, f.password, mfa ? f.mfaCode : undefined);
      if (r.mfaRequired) setMfa(true); else router.push(next.startsWith('/') ? next : '/');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card pad-lg" style={{ maxWidth: 440, margin: '40px auto' }}>
      <h1>Welcome back</h1><p className="muted">Sign in to save scores, battle friends and climb the leaderboards.</p>
      <form onSubmit={submit}>
        <ErrorBox error={err} />
        <label className="label" htmlFor="login">Email or username</label>
        <input id="login" className="input" autoComplete="username" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} required />
        <label className="label" htmlFor="pw">Password</label>
        <input id="pw" type="password" className="input" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        {mfa && <><label className="label" htmlFor="mfa">6-digit authentication code</label><input id="mfa" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.mfaCode} onChange={(e) => setF({ ...f, mfaCode: e.target.value })} autoFocus /></>}
        <button className="btn lg" style={{ width: '100%', marginTop: 18 }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="small muted center" style={{ marginTop: 16 }}>New here? <Link href="/register" style={{ color: 'var(--accent)', fontWeight: 700 }}>Create a free account</Link></p>
    </div>
  );
}
export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
