'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ErrorBox } from '../../components/ui';

const FAQ: [string, string][] = [
  ['Is Ballose free?', 'Yes. Every game, the Daily Arena, battles and tournaments are free. Premium removes ads and adds cosmetics — it never gives a gameplay advantage.'],
  ['Why wasn’t my score counted?', 'Scores are verified on our servers. Very short sessions, impossible scoring rates or connection problems can stop a score counting. Flagged scores are reviewed by a person.'],
  ['Can I win money?', 'XP, badges and items have no cash value. Some sponsored tournaments may offer prizes — each has published rules, eligibility and is legally reviewed.'],
  ['How do I keep my child safe?', 'Under-18 accounts have private profiles, no direct messages and no personalised ads, and adults can’t send them friend requests. Purchases need a parent’s approval.'],
  ['How do I delete my account?', 'Settings → Your data → Delete account. You can also download a copy of your data there.'],
];

function SupportForm() {
  const { me } = useAuth();
  const topic = useSearchParams().get('topic');
  const [f, setF] = useState({ email: '', subject: topic === 'enterprise' ? 'Enterprise / white-label enquiry' : '', body: '' });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  return (
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
      <div className="card"><h2>Frequently asked</h2>{FAQ.map(([q, a]) => <details key={q} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}><summary style={{ fontWeight: 700, cursor: 'pointer' }}>{q}</summary><p className="muted small">{a}</p></details>)}</div>
      <div className="card"><h2>Contact us</h2><ErrorBox error={err} />{ok ? <div className="alert ok">{ok}</div> : <>
        {!me && <><label className="label">Your email</label><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></>}
        <label className="label">Subject</label><input className="input" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        <label className="label">How can we help?</label><textarea className="textarea" style={{ minHeight: 140 }} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        <button className="btn" style={{ marginTop: 12 }} onClick={async () => { try { const r = await api('/support', { body: { ...f, email: f.email || undefined } }); setOk(r.message); } catch (e: any) { setErr(e.message); } }}>Send</button></>}</div>
    </div>
  );
}
export default function Support() { return <><div className="page-head"><h1>🎧 Help & support</h1></div><Suspense><SupportForm /></Suspense></>; }
