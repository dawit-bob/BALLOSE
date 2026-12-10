'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { Loading } from './ui';

export function RequireAuth({ children, roles }: { children: ReactNode; roles?: string[] }) {
  const { me, ready } = useAuth();
  const path = usePathname();
  if (!ready) return <Loading h={300} />;
  if (!me) return (
    <div className="card pad-lg center" style={{ maxWidth: 480, margin: '40px auto' }}>
      <h2>Sign in to continue</h2><p className="muted">You need a free Ballose account for this page.</p>
      <div className="row" style={{ justifyContent: 'center' }}><Link href={`/login?next=${encodeURIComponent(path)}`} className="btn">Sign in</Link><Link href="/register" className="btn secondary">Create account</Link></div>
    </div>);
  if (roles && !roles.includes(me.role) && !['admin', 'superadmin'].includes(me.role)) return <div className="card pad-lg center" style={{ maxWidth: 520, margin: '40px auto' }}><h2>Not available</h2><p className="muted">Your account doesn't have access to this area.</p></div>;
  return <>{children}</>;
}
