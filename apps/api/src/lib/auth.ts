import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { one, q } from '../db/pool.js';
import { forbidden, unauthorized } from './http.js';

export type Role = 'player' | 'creator' | 'developer' | 'business' | 'moderator' | 'admin' | 'superadmin';

export interface AuthUser {
  id: string;
  tenantId: string;
  role: Role;
  username: string;
  isMinor: boolean;
  isPremium: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
    tenantId: string;
  }
}

/** Staff roles may do everything lower staff roles can. Product roles (creator/developer/business) are capabilities, not a ladder. */
const STAFF_RANK: Record<string, number> = { moderator: 1, admin: 2, superadmin: 3 };

export function hasRole(user: AuthUser, roles: Role[]): boolean {
  if (roles.includes(user.role)) return true;
  const rank = STAFF_RANK[user.role] ?? 0;
  // admins/superadmins can act in any product role; moderators only in moderator scope
  if (rank >= 2) return true;
  return roles.some((r) => STAFF_RANK[r] !== undefined && rank >= STAFF_RANK[r]);
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 11);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export function signAccessToken(u: AuthUser): string {
  return jwt.sign(
    { sub: u.id, tid: u.tenantId, role: u.role, un: u.username, minor: u.isMinor, prem: u.isPremium },
    config.jwtSecret,
    { expiresIn: config.accessTokenTtl as any, issuer: 'ballose' },
  );
}

export function verifyAccessToken(token: string): AuthUser {
  const p = jwt.verify(token, config.jwtSecret, { issuer: 'ballose' }) as any;
  return { id: p.sub, tenantId: p.tid, role: p.role, username: p.un, isMinor: !!p.minor, isPremium: !!p.prem };
}

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export async function issueRefreshToken(userId: string): Promise<string> {
  const token = randomToken(48);
  await q(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1,$2, now() + ($3 || ' days')::interval)`,
    [userId, sha256(token), String(config.refreshTokenDays)]);
  return token;
}

/** Rotates a refresh token: the old one is revoked; reuse of a revoked token revokes the whole family for safety. */
export async function rotateRefreshToken(token: string): Promise<{ userId: string; token: string }> {
  const row = await one<{ id: string; user_id: string; revoked_at: Date | null; expires_at: Date }>(
    'SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash=$1', [sha256(token)]);
  if (!row) throw unauthorized('Invalid refresh token');
  if (row.revoked_at) {
    await q('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [row.user_id]);
    throw unauthorized('Refresh token reuse detected; please sign in again');
  }
  if (new Date(row.expires_at) < new Date()) throw unauthorized('Refresh token expired');
  await q('UPDATE refresh_tokens SET revoked_at=now() WHERE id=$1', [row.id]);
  return { userId: row.user_id, token: await issueRefreshToken(row.user_id) };
}

export async function loadAuthUser(userId: string): Promise<AuthUser> {
  const u = await one<any>('SELECT id, tenant_id, role, username, is_minor, is_premium, status FROM users WHERE id=$1', [userId]);
  if (!u || u.status !== 'active') throw unauthorized('Account unavailable');
  return { id: u.id, tenantId: u.tenant_id, role: u.role, username: u.username, isMinor: u.is_minor, isPremium: u.is_premium };
}

export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

export function requireRole(req: FastifyRequest, ...roles: Role[]): AuthUser {
  const u = requireUser(req);
  if (!hasRole(u, roles)) throw forbidden();
  return u;
}

// ───────── TOTP (RFC 6238) for privileged-account MFA ─────────
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  let bits = 0, value = 0; const out: number[] = [];
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const i = B32.indexOf(c); if (i < 0) continue;
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export function totp(secret: string, at = Date.now(), step = 30): string {
  const counter = Math.floor(at / 1000 / step);
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
  return code;
}
export function verifyTotp(secret: string, code: string): boolean {
  const now = Date.now();
  return [-1, 0, 1].some((w) => {
    const expected = totp(secret, now + w * 30_000);
    return expected.length === code.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(code));
  });
}
export const newTotpSecret = () => base32Encode(crypto.randomBytes(20));
