// Test harness: real Postgres (ballose_test), real app, HTTP via fastify.inject.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ballose:ballose@localhost:5432/ballose_test';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'Admin-Test-Pass-1';
process.env.DISABLE_SCHEDULER = 'true';
process.env.PAYMENT_PROVIDERS = 'sandbox';
process.env.STORAGE_DIR = '/tmp/ballose-test-storage';

import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let poolRef: any;

export async function setup() {
  const { pool } = await import('../src/db/pool.js');
  poolRef = pool;
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const { seed } = await import('../src/db/seed.js');
  const log = console.log; console.log = () => {};
  await seed();
  console.log = log;
  const { buildApp } = await import('../src/app.js');
  app = await buildApp({ logger: false });
  await app.ready();
  return app;
}

export async function teardown() {
  await app?.close();
  await poolRef?.end();
}

export async function db<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await poolRef.query(sql, params)).rows;
}

export interface Res { status: number; body: any }
export async function call(method: string, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Res> {
  const r = await app.inject({
    method: method as any, url: `/v1${url}`,
    headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
    payload: opts.body as any,
  });
  let body: any = r.body;
  try { body = JSON.parse(r.body); } catch { /* text */ }
  return { status: r.statusCode, body };
}

let n = 0;
export async function register(over: Record<string, unknown> = {}) {
  n++;
  const username = (over.username as string) ?? `player${n}_${Date.now() % 100000}`;
  const r = await call('POST', '/auth/register', { body: { email: `${username}@t.local`, username, password: 'correct-horse-9', birthYear: 1995, country: 'ET', acceptTerms: true, ...over } });
  if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.body)}`);
  return { token: r.body.accessToken as string, refresh: r.body.refreshToken as string, user: r.body.user, username };
}

export async function login(loginName: string, password: string) {
  const r = await call('POST', '/auth/login', { body: { login: loginName, password } });
  return r.body.accessToken as string;
}

export async function adminToken() { return login('admin@test.local', 'Admin-Test-Pass-1'); }

/** Starts a session and back-dates it so plausibility checks pass, then finishes it. */
export async function play(token: string | undefined, gameId: string, score: number, opts: { seconds?: number; context?: string; contextId?: string } = {}) {
  const s = await call('POST', '/sessions', { token, body: { gameId, context: opts.context ?? 'free', contextId: opts.contextId } });
  if (s.status !== 201) return s;
  const secs = opts.seconds ?? 60;
  await db(`UPDATE play_sessions SET started_at = now() - make_interval(secs => $2) WHERE id=$1`, [s.body.sessionId, secs]);
  return call('POST', `/sessions/${s.body.sessionId}/finish`, { token, body: { nonce: s.body.nonce, score, clientMs: secs * 1000 - 500 } });
}

export async function gameId(slug: string) {
  return (await db<{ id: string }>('SELECT id FROM games WHERE slug=$1', [slug]))[0].id;
}
