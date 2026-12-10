'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Loading, ErrorBox, useToast } from '../../../components/ui';

export default function Campaign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me } = useAuth();
  const toast = useToast();
  const { data: c, error } = useApi<any>(`/campaigns/${id}`);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState(false);
  if (error) return <ErrorBox error={error} />;
  if (!c) return <Loading h={300} />;
  const b = c.branding ?? {};
  return (
    <div className="card pad-lg" style={{ maxWidth: 720, margin: '0 auto', background: `linear-gradient(140deg, ${b.primaryColor ?? '#7c5cff'}, ${b.secondaryColor ?? '#22d3ee'})`, color: '#fff', border: 0 }}>
      <div className="tiny" style={{ opacity: .8, letterSpacing: 2 }}>SPONSORED BY {String(b.brandName ?? c.name).toUpperCase()}</div>
      <h1 style={{ marginTop: 8 }}>{c.name}</h1>
      {b.tagline && <p style={{ fontSize: 18, opacity: .95 }}>{b.tagline}</p>}
      <div className="row wrap" style={{ marginTop: 14 }}>
        {c.game_slug && <Link href={`/play/${c.game_slug}?campaign=${c.id}`} className="btn lg" style={{ background: '#fff', color: '#111' }} onClick={() => api(`/campaigns/${c.id}/click`, { body: {} }).catch(() => undefined)}>▶ Play {c.game_title}</Link>}
        {c.quiz_id && <Link href={`/quizzes/${c.quiz_id}`} className="btn lg" style={{ background: '#fff', color: '#111' }}>❓ Take the quiz</Link>}
        {c.landing_url && <a href={c.landing_url} target="_blank" rel="noopener noreferrer sponsored" className="btn lg secondary" onClick={() => api(`/campaigns/${c.id}/click`, { body: {} }).catch(() => undefined)}>Visit {b.brandName ?? 'sponsor'} ↗</a>}
      </div>
      {c.lead_fields?.length > 0 && me && !me.isMinor && (done ? <div className="alert ok" style={{ marginTop: 20 }}>Thanks! You can withdraw consent any time in Settings → Your data.</div> :
        <div className="card" style={{ marginTop: 22, color: 'var(--text)' }}>
          <h3>Stay in touch with {b.brandName ?? 'the sponsor'} (optional)</h3>
          {c.lead_fields.map((f: string) => <div key={f}><label className="label">{f}</label><input className="input" value={fields[f] ?? ''} onChange={(e) => setFields({ ...fields, [f]: e.target.value })} /></div>)}
          <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> {c.consent_text}</label>
          <button className="btn" disabled={!consent} onClick={async () => { try { await api(`/campaigns/${c.id}/lead`, { body: { consent: true, fields } }); setDone(true); } catch (e: any) { toast(e.message); } }}>Submit</button>
        </div>)}
    </div>
  );
}
