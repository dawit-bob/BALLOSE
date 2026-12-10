'use client';
/**
 * API client. REST calls go to /v1/* which Next rewrites to the API (same origin → no CORS, cookies optional).
 * Access token is kept in memory; the refresh token is kept in localStorage so sessions survive reloads.
 * See docs/security.md for the planned move to an httpOnly-cookie backend-for-frontend.
 */
export const API_WS = (process.env.NEXT_PUBLIC_API_WS_URL ?? '').replace(/\/$/, '');

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

export function setTokens(access: string | null, refresh?: string | null) {
  accessToken = access;
  try {
    if (refresh !== undefined) { if (refresh) localStorage.setItem('bal_rt', refresh); else localStorage.removeItem('bal_rt'); }
  } catch { /* private mode */ }
  listeners.forEach((l) => l());
}
export function getAccessToken() { return accessToken; }
export function onAuthChange(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
function storedRefresh() { try { return localStorage.getItem('bal_rt'); } catch { return null; } }

export async function refreshSession(): Promise<boolean> {
  const rt = storedRefresh();
  if (!rt) return false;
  if (!refreshing) {
    refreshing = (async () => {
      const r = await fetch('/v1/auth/refresh', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) });
      if (!r.ok) { setTokens(null, null); return false; }
      const d = await r.json();
      setTokens(d.accessToken, d.refreshToken);
      return true;
    })().finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  }
  return refreshing;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: boolean; form?: FormData } = {}): Promise<T> {
  const doFetch = () => fetch(`/v1${path}`, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  let r = await doFetch();
  if (r.status === 401 && storedRefresh()) {
    if (await refreshSession()) r = await doFetch();
  }
  if (opts.raw) return r as any;
  const text = await r.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!r.ok) {
    const err = data?.error;
    const detail = Array.isArray(err?.details) ? ': ' + err.details.map((d: any) => d.message ?? d).join(', ') : '';
    throw new ApiError(r.status, (err?.message ?? `Request failed (${r.status})`) + (err?.message === 'Validation failed' ? detail : ''), err?.details);
  }
  return data as T;
}

let anon: string | null = null;
export function anonId() {
  if (anon) return anon;
  try { anon = localStorage.getItem('bal_anon') ?? crypto.randomUUID(); localStorage.setItem('bal_anon', anon); } catch { anon = 'anon'; }
  return anon;
}
export function trackEvent(name: string, props: Record<string, string | number | boolean> = {}, extra: { gameId?: string; campaignId?: string } = {}) {
  const device = typeof window !== 'undefined' && window.innerWidth < 760 ? 'mobile' : 'desktop';
  api('/events', { body: { anonId: anonId(), device, events: [{ name, props, ...extra }] } }).catch(() => undefined);
}
