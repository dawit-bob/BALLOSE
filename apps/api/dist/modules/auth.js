import { z } from 'zod';
import { one, q, tx } from '../db/pool.js';
import { badRequest, conflict, forbidden, parse, unauthorized } from '../lib/http.js';
import { hashPassword, verifyPassword, signAccessToken, issueRefreshToken, rotateRefreshToken, loadAuthUser, requireUser, newTotpSecret, verifyTotp, sha256, } from '../lib/auth.js';
import { audit, track } from '../lib/audit.js';
import { config } from '../config.js';
import { levelProgress } from '../lib/progression.js';
const registerSchema = z.object({
    email: z.string().email().max(254),
    username: z.string().min(3).max(24).regex(/^[a-zA-Z0-9_]+$/, 'Letters, numbers and underscores only'),
    password: z.string().min(10, 'Use at least 10 characters').max(200),
    displayName: z.string().min(1).max(40).optional(),
    birthYear: z.number().int().min(1900).max(new Date().getFullYear()),
    country: z.string().length(2).optional(),
    locale: z.string().max(10).optional(),
    parentalEmail: z.string().email().optional(),
    marketingConsent: z.boolean().optional(),
    acceptTerms: z.literal(true, { message: 'You must accept the terms' }),
});
const STAFF = ['moderator', 'admin', 'superadmin'];
async function tokensFor(userId) {
    const u = await loadAuthUser(userId);
    return { accessToken: signAccessToken(u), refreshToken: await issueRefreshToken(userId), user: await meView(userId) };
}
export async function meView(userId) {
    const u = await one(`SELECT id, email, username, display_name, role, is_minor, is_premium, country, locale, bio, avatar, xp, level,
            privacy, mfa_enabled, marketing_consent, created_at, parental_consent_at
     FROM users WHERE id=$1`, [userId]);
    if (!u)
        return null;
    return {
        id: u.id, email: u.email, username: u.username, displayName: u.display_name, role: u.role,
        isMinor: u.is_minor, isPremium: u.is_premium, country: u.country, locale: u.locale, bio: u.bio, avatar: u.avatar,
        progress: levelProgress(u.xp), privacy: u.privacy, mfaEnabled: u.mfa_enabled, marketingConsent: u.marketing_consent,
        parentalConsentPending: u.is_minor && !u.parental_consent_at, createdAt: u.created_at,
    };
}
export default async function authRoutes(app) {
    const strict = { config: { rateLimit: { max: config.isTest ? 10000 : 10, timeWindow: '1 minute' } } };
    app.post('/auth/register', strict, async (req, reply) => {
        const b = parse(registerSchema, req.body);
        // Stored lowercase so uniqueness and lookups are case-insensitive even without the citext extension
        b.email = b.email.toLowerCase();
        b.username = b.username.toLowerCase();
        const age = new Date().getFullYear() - b.birthYear;
        const isMinor = age < 18;
        if (age < config.minAgeWithoutConsent && !b.parentalEmail) {
            throw badRequest(`Players under ${config.minAgeWithoutConsent} need a parent or guardian email for consent`);
        }
        const exists = await one('SELECT 1 FROM users WHERE tenant_id=$1 AND (email=lower($2) OR username=lower($3))', [req.tenantId, b.email, b.username]);
        if (exists)
            throw conflict('Email or username already in use');
        const hash = await hashPassword(b.password);
        const user = await one(`INSERT INTO users (tenant_id, email, username, display_name, password_hash, birth_year, is_minor, parental_email, country, locale, marketing_consent, privacy)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [req.tenantId, b.email, b.username, b.displayName ?? b.username, hash, b.birthYear, isMinor, b.parentalEmail ?? null,
            b.country?.toUpperCase() ?? null, b.locale ?? 'en', isMinor ? false : !!b.marketingConsent,
            // Minors get the most protective defaults: private profile, no direct messages.
            JSON.stringify(isMinor ? { profile: 'friends', activity: 'friends', messages: 'none' } : { profile: 'public', activity: 'friends', messages: 'friends' })]);
        // Starter cosmetics
        await q(`INSERT INTO user_items (user_id, item_code, source) SELECT $1, code, 'grant' FROM store_items WHERE unlock_level = 1 ON CONFLICT DO NOTHING`, [user.id]);
        await track('signup', { tenantId: req.tenantId, userId: user.id, country: b.country });
        reply.status(201);
        return tokensFor(user.id);
    });
    app.post('/auth/login', strict, async (req) => {
        const b = parse(z.object({ login: z.string().min(1), password: z.string().min(1), mfaCode: z.string().optional() }), req.body);
        const u = await one('SELECT id, password_hash, status, role, mfa_enabled, mfa_secret FROM users WHERE tenant_id=$1 AND (email=lower($2) OR username=lower($2))', [req.tenantId, b.login]);
        // Same error whether the user exists or not
        if (!u || !(await verifyPassword(b.password, u.password_hash)))
            throw unauthorized('Incorrect login or password');
        if (u.status !== 'active')
            throw forbidden('This account is not active');
        if (u.mfa_enabled) {
            if (!b.mfaCode)
                return { mfaRequired: true };
            if (!verifyTotp(u.mfa_secret, b.mfaCode))
                throw unauthorized('Invalid authentication code');
        }
        await q('UPDATE users SET last_seen_at=now() WHERE id=$1', [u.id]);
        await track('login', { tenantId: req.tenantId, userId: u.id });
        const out = await tokensFor(u.id);
        return { ...out, mfaRecommended: STAFF.includes(u.role) && !u.mfa_enabled };
    });
    app.post('/auth/refresh', async (req) => {
        const b = parse(z.object({ refreshToken: z.string().min(10) }), req.body);
        const { userId, token } = await rotateRefreshToken(b.refreshToken);
        const u = await loadAuthUser(userId);
        return { accessToken: signAccessToken(u), refreshToken: token };
    });
    app.post('/auth/logout', async (req) => {
        const b = parse(z.object({ refreshToken: z.string().optional() }), req.body ?? {});
        if (b.refreshToken)
            await q('UPDATE refresh_tokens SET revoked_at=now() WHERE token_hash=$1', [sha256(b.refreshToken)]);
        return { ok: true };
    });
    app.get('/auth/me', async (req) => {
        const u = requireUser(req);
        return meView(u.id);
    });
    app.post('/auth/password', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({ currentPassword: z.string(), newPassword: z.string().min(10).max(200) }), req.body);
        const row = await one('SELECT password_hash FROM users WHERE id=$1', [u.id]);
        if (!(await verifyPassword(b.currentPassword, row.password_hash)))
            throw unauthorized('Current password is incorrect');
        await q('UPDATE users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(b.newPassword)]);
        await q('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [u.id]);
        await audit(req, 'auth.password_changed', 'user', u.id);
        return { ok: true };
    });
    // ── MFA (TOTP). Required for staff before using admin endpoints in production. ──
    app.post('/auth/mfa/setup', async (req) => {
        const u = requireUser(req);
        const secret = newTotpSecret();
        await q('UPDATE users SET mfa_secret=$2, mfa_enabled=false WHERE id=$1', [u.id, secret]);
        return { secret, otpauthUrl: `otpauth://totp/Ballose:${encodeURIComponent(u.username)}?secret=${secret}&issuer=Ballose` };
    });
    app.post('/auth/mfa/enable', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({ code: z.string().length(6) }), req.body);
        const row = await one('SELECT mfa_secret FROM users WHERE id=$1', [u.id]);
        if (!row?.mfa_secret || !verifyTotp(row.mfa_secret, b.code))
            throw badRequest('Invalid code');
        await q('UPDATE users SET mfa_enabled=true WHERE id=$1', [u.id]);
        await audit(req, 'auth.mfa_enabled', 'user', u.id);
        return { ok: true };
    });
    // ── Privacy rights: export and deletion ──
    app.get('/auth/export', async (req) => {
        const u = requireUser(req);
        const [profile, sessions, xp, badges, friends, payments, leads] = await Promise.all([
            meView(u.id),
            q('SELECT game_id, context, started_at, ended_at, score, status FROM play_sessions WHERE user_id=$1 ORDER BY started_at DESC LIMIT 5000', [u.id]),
            q('SELECT amount, reason, ref_id, created_at FROM xp_ledger WHERE user_id=$1', [u.id]),
            q('SELECT badge_code, earned_at FROM user_badges WHERE user_id=$1', [u.id]),
            q('SELECT requester_id, addressee_id, status, created_at FROM friendships WHERE requester_id=$1 OR addressee_id=$1', [u.id]),
            q('SELECT purpose, amount_minor, currency, provider, status, created_at FROM payments WHERE user_id=$1', [u.id]),
            q('SELECT campaign_id, fields, consent_text, consented_at, withdrawn_at FROM campaign_leads WHERE user_id=$1', [u.id]),
        ]);
        await audit(req, 'privacy.export', 'user', u.id);
        return { exportedAt: new Date().toISOString(), profile, sessions, xp, badges, friends, payments, campaignConsents: leads };
    });
    app.delete('/auth/account', async (req) => {
        const u = requireUser(req);
        const b = parse(z.object({ password: z.string() }), req.body);
        const row = await one('SELECT password_hash FROM users WHERE id=$1', [u.id]);
        if (!(await verifyPassword(b.password, row.password_hash)))
            throw unauthorized('Password is incorrect');
        // Anonymise rather than hard-delete so financial records and leaderboards stay consistent.
        await tx(async (c) => {
            const anon = `deleted_${u.id.slice(0, 8)}`;
            await c.query(`UPDATE users SET status='deleted', email=$2, username=$3, display_name='Deleted player', password_hash='!',
                     bio=NULL, avatar='{}', parental_email=NULL, mfa_secret=NULL, country=NULL WHERE id=$1`, [u.id, `${anon}@deleted.invalid`, anon]);
            await c.query('DELETE FROM messages WHERE sender_id=$1 OR recipient_id=$1', [u.id]);
            await c.query('DELETE FROM friendships WHERE requester_id=$1 OR addressee_id=$1', [u.id]);
            await c.query('DELETE FROM activity WHERE user_id=$1', [u.id]);
            await c.query('DELETE FROM cloud_saves WHERE user_id=$1', [u.id]);
            await c.query('UPDATE campaign_leads SET fields=\'{}\', withdrawn_at=now() WHERE user_id=$1', [u.id]);
            await c.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1', [u.id]);
        });
        await audit(req, 'privacy.account_deleted', 'user', u.id);
        return { ok: true };
    });
}
//# sourceMappingURL=auth.js.map