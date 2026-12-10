'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '../../../lib/api';
import { ErrorBox, Loading } from '../../../components/ui';

function Join() {
  const code = useSearchParams().get('code') ?? '';
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api(`/tournaments/by-code/${encodeURIComponent(code)}`).then((t) => router.replace(`/tournaments/${t.id}?code=${code}`)).catch(() => setErr('No open tournament matches that code.')); }, [code, router]);
  return err ? <ErrorBox error={err} /> : <Loading h={200} />;
}
export default function Page() { return <Suspense><Join /></Suspense>; }
