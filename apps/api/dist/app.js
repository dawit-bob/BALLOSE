import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { STORAGE_DIR } from './lib/storage.js';
import { config } from './config.js';
import { errorHandler } from './lib/http.js';
import { verifyAccessToken } from './lib/auth.js';
import { one } from './db/pool.js';
import authRoutes from './modules/auth.js';
import userRoutes from './modules/users.js';
import gameRoutes from './modules/games.js';
import sessionRoutes from './modules/sessions.js';
import leaderboardRoutes from './modules/leaderboards.js';
import dailyRoutes from './modules/daily.js';
import passportRoutes from './modules/passport.js';
import socialRoutes from './modules/social.js';
import battleRoutes from './modules/battles.js';
import teamRoutes from './modules/teams.js';
import tournamentRoutes from './modules/tournaments.js';
import quizRoutes from './modules/quizzes.js';
import liveShowRoutes from './modules/liveshows.js';
import aiRoutes from './modules/ai.js';
import developerRoutes from './modules/developer.js';
import businessRoutes from './modules/business.js';
import paymentRoutes from './modules/payments.js';
import adminRoutes from './modules/admin.js';
import analyticsRoutes from './modules/analytics.js';
import platformRoutes from './modules/platform.js';
const tenantCache = new Map();
async function resolveTenant(slugOrHost) {
    const hit = tenantCache.get(slugOrHost);
    if (hit && Date.now() - hit.at < 60_000)
        return hit.id;
    const t = await one(`SELECT id FROM tenants WHERE status <> 'suspended' AND (slug=$1 OR $1 = ANY(domains)) LIMIT 1`, [slugOrHost]);
    if (t)
        tenantCache.set(slugOrHost, { id: t.id, at: Date.now() });
    return t?.id;
}
export async function buildApp(opts = {}) {
    const app = Fastify({
        logger: opts.logger ?? !config.isTest,
        trustProxy: true,
        bodyLimit: 1_000_000,
    });
    app.setErrorHandler(errorHandler);
    await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
    await app.register(cors, { origin: config.isProd ? config.corsOrigins : true, credentials: true });
    await app.register(rateLimit, {
        max: config.isTest ? 100000 : 300,
        timeWindow: '1 minute',
        keyGenerator: (req) => req.user?.id ?? req.ip,
    });
    await app.register(websocket);
    app.decorateRequest('user', undefined);
    app.decorateRequest('tenantId', '');
    app.addHook('onRequest', async (req, reply) => {
        // Tenant: explicit header (white-label front ends) → Host header → default tenant
        const hdr = req.headers['x-tenant']?.trim();
        const host = req.headers['x-forwarded-host'] ?? req.headers.host?.split(':')[0];
        const tid = (hdr && (await resolveTenant(hdr))) || (host && (await resolveTenant(host))) || (await resolveTenant(config.defaultTenant));
        if (!tid)
            return reply.status(503).send({ error: { code: 'no_tenant', message: 'Platform not initialised (run migrations + seed)' } });
        req.tenantId = tid;
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) {
            try {
                req.user = verifyAccessToken(auth.slice(7));
            }
            catch {
                return reply.status(401).send({ error: { code: 'token_invalid', message: 'Access token invalid or expired' } });
            }
        }
    });
    // Uploaded third-party game builds. In production serve these from a separate cookieless origin / CDN (see docs/security.md).
    mkdirSync(path.join(STORAGE_DIR, 'builds'), { recursive: true });
    await app.register(fastifyStatic, {
        root: path.join(STORAGE_DIR, 'builds'), prefix: '/builds/', decorateReply: false, index: false,
        setHeaders: (res) => {
            res.header('Content-Security-Policy', "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; connect-src 'self'; frame-ancestors *");
            res.header('X-Content-Type-Options', 'nosniff');
            res.header('Cross-Origin-Resource-Policy', 'cross-origin');
        },
    });
    app.get('/health', async () => ({ ok: true, service: 'ballose-api', time: new Date().toISOString() }));
    const v1 = async (api) => {
        await api.register(authRoutes);
        await api.register(userRoutes);
        await api.register(gameRoutes);
        await api.register(sessionRoutes);
        await api.register(leaderboardRoutes);
        await api.register(dailyRoutes);
        await api.register(passportRoutes);
        await api.register(socialRoutes);
        await api.register(battleRoutes);
        await api.register(teamRoutes);
        await api.register(tournamentRoutes);
        await api.register(quizRoutes);
        await api.register(liveShowRoutes);
        await api.register(aiRoutes);
        await api.register(developerRoutes);
        await api.register(businessRoutes);
        await api.register(paymentRoutes);
        await api.register(adminRoutes);
        await api.register(analyticsRoutes);
        await api.register(platformRoutes);
    };
    await app.register(v1, { prefix: '/v1' });
    return app;
}
//# sourceMappingURL=app.js.map