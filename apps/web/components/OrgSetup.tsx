'use client';
import { useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ErrorBox } from './ui';

export function OrgSetup({ kind, onDone }: { kind: 'developer' | 'business'; onDone: () => void }) {
  const { logout } = useAuth();
  const [f, setF] = useState({ name: '', website: '', country: '' });
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (done) return <div className="card pad-lg center" style={{ maxWidth: 520, margin: '30px auto' }}><h2>✅ Organization created</h2><p className="muted">Sign in again to activate your new {kind} access.</p><button className="btn" onClick={async () => { await logout(); window.location.href = `/login?next=/${kind}`; }}>Sign in again</button></div>;
  return <div className="card pad-lg" style={{ maxWidth: 560, margin: '30px auto' }}>
    <h1>{kind === 'developer' ? '🛠️ Become a Ballose developer' : '💼 Set up your business account'}</h1>
    <p className="muted">{kind === 'developer' ? 'Publish HTML5 games to Ballose players worldwide and earn a share of ad and subscription revenue.' : 'Launch branded games, sponsored tournaments, live shows and quiz campaigns.'}</p>
    <ErrorBox error={err} />
    <label className="label">{kind === 'developer' ? 'Studio name' : 'Company name'}</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
    <label className="label">Website (optional)</label><input className="input" placeholder="https://" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
    <label className="label">Country code (optional)</label><input className="input" maxLength={2} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value.toUpperCase() })} />
    <button className="btn" style={{ marginTop: 14 }} onClick={async () => { try { await api('/orgs', { body: { kind, name: f.name, website: f.website || undefined, country: f.country || undefined } }); setDone(true); onDone(); } catch (e: any) { setErr(e.message); } }}>Create organization</button>
  </div>;
}
