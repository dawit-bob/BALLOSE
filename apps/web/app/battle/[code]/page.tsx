'use client';
import Link from 'next/link';
import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from '../../../lib/hooks';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { Avatar, Loading, ErrorBox } from '../../../components/ui';

export default function Invite({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { me } = useAuth();
  const router = useRouter();
  const { data: b, error } = useApi<any>(`/battles/invite/${code}`);
  const [err, setErr] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!b) return <Loading h={300} />;
  const accept = async () => { try { const r = await api(`/battles/invite/${code}/accept`, { body: {} }); router.push(`/play/${b.game_slug}?battle=${r.id}`); } catch (e: any) { setErr(e.message); } };
  return (
    <div className="card pad-lg center" style={{ maxWidth: 520, margin: '30px auto' }}>
      <img src={b.cover_url} alt="" style={{ borderRadius: 14, width: '100%', aspectRatio: '16/9', objectFit: 'cover' }} />
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: -36 }}><Avatar name={b.challenger_name} avatar={b.challenger_avatar} size="lg" /></div>
      <h1 style={{ marginTop: 10 }}>{b.challenger_name} challenges you!</h1>
      <p className="muted">Game: <b>{b.game_title}</b>. One attempt each — scores are revealed when you've both played.</p>
      <ErrorBox error={err} />
      {b.status === 'expired' || b.status === 'completed' ? <p className="alert">This battle is {b.status}.</p> : me ? <button className="btn lg" onClick={accept}>⚔️ Accept & play</button>
        : <div className="row" style={{ justifyContent: 'center' }}><Link href={`/register`} className="btn lg">Join free to accept</Link><Link href={`/login?next=/battle/${code}`} className="btn lg secondary">Sign in</Link></div>}
    </div>
  );
}
