const env = process.env;
function required(name, fallback) {
    const v = env[name] ?? fallback;
    if (v === undefined || v === '')
        throw new Error(`Missing required env var ${name}`);
    return v;
}
const isProd = env.NODE_ENV === 'production';
export const config = {
    env: env.NODE_ENV ?? 'development',
    isProd,
    isTest: env.NODE_ENV === 'test',
    port: Number(env.PORT ?? 4000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: required('DATABASE_URL', isProd ? undefined : 'postgres://ballose:ballose@localhost:5432/ballose'),
    // In production these MUST be set; dev defaults exist only so the app boots locally.
    jwtSecret: required('JWT_SECRET', isProd ? undefined : 'dev-only-insecure-jwt-secret-change-me'),
    sessionSigningSecret: required('SESSION_SIGNING_SECRET', isProd ? undefined : 'dev-only-session-secret'),
    accessTokenTtl: env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTokenDays: Number(env.REFRESH_TOKEN_DAYS ?? 30),
    corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
    publicWebUrl: env.PUBLIC_WEB_URL ?? 'http://localhost:3000',
    publicApiUrl: env.PUBLIC_API_URL ?? 'http://localhost:4000',
    gamesBaseUrl: env.GAMES_BASE_URL ?? '/games',
    defaultTenant: env.DEFAULT_TENANT ?? 'ballose',
    // Minimum age to register without parental consent (COPPA = 13 in the US, GDPR-K 13–16 by country).
    minAgeWithoutConsent: Number(env.MIN_AGE_WITHOUT_CONSENT ?? 13),
    ai: {
        provider: env.AI_PROVIDER ?? (env.ANTHROPIC_API_KEY ? 'anthropic' : 'local'),
        anthropicKey: env.ANTHROPIC_API_KEY,
        model: env.AI_MODEL ?? 'claude-sonnet-5-5',
    },
    payments: {
        // Comma-separated list of enabled providers. 'sandbox' is a fully working test provider for dev/demo.
        enabled: (env.PAYMENT_PROVIDERS ?? (isProd ? '' : 'sandbox')).split(',').filter(Boolean),
        stripeSecret: env.STRIPE_SECRET_KEY,
        stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
        chapaSecret: env.CHAPA_SECRET_KEY,
        chapaWebhookSecret: env.CHAPA_WEBHOOK_SECRET,
        sandboxWebhookSecret: env.SANDBOX_WEBHOOK_SECRET ?? 'sandbox-webhook-secret',
    },
};
//# sourceMappingURL=config.js.map