# Deployment & operations

## Reference production topology
- **Web**: Next.js standalone container (`apps/web/Dockerfile`) behind a CDN. Cache `/games/*`, `/sdk/*`, `/_next/static/*` long-term.
- **API**: 2+ stateless containers (`apps/api/Dockerfile`), `AUTO_MIGRATE=true` on one instance or run `node dist/db/migrate.js` as a release step. The scheduler is safe to run on every instance (advisory lock).
- **PostgreSQL 16**: managed service, point-in-time recovery on, daily snapshots kept 30 days, read replica for analytics.
- **Object storage**: replace `lib/storage.ts → writeObject` with S3/R2/GCS; serve builds from `builds.<domain>` (no cookies).
- **WebSockets**: route `/v1/shows/*/ws` with sticky sessions until Redis pub/sub is added.
- Suitable hosts: any container platform (Fly.io, Render, Railway, AWS ECS/Fargate, GCP Cloud Run with min instances ≥1 for WebSockets). For East African latency, prefer a region in or near Africa (e.g. Johannesburg, Cape Town) or Europe with an edge CDN.

## Production: cPanel (HahuCloud) — https://ballose.elbasgateway.com
| Piece | Where |
|---|---|
| Website | Node.js app, root `~/ballose/web/apps/web`, startup `server.js`, domain `ballose.elbasgateway.com` |
| API | Node.js app, root `~/ballose/apps/api`, startup `app.cjs`, domain `ballose-api.elbasgateway.com` |
| Database | PostgreSQL 13 `elbasgat_ballose`, user `elbasgat_balapp` (citext not installed → fallback in migration 001) |
| Settings & secrets | `~/ballose.env` (chmod 600) — DB URL, JWT secrets, admin password; read by `env.cjs` |
| Code | `~/ballose` is a clone of the prebuilt `deploy` branch (built by `scripts/build-cpanel-bundle.sh`) |
| Node | 22 (CloudLinux `cloudlinux-selector`), Passenger; WebSockets verified working |

**Update to a new version**
1. Locally: `scripts/build-cpanel-bundle.sh` (builds and pushes the `deploy` branch).
2. cPanel Terminal: `cd ~/ballose && git pull && cd apps/api && /opt/alt/alt-nodejs22/root/usr/bin/node seed.cjs`
3. Restart: `cloudlinux-selector restart --json --interpreter nodejs --app-root ballose/apps/api` and the same for `ballose/web/apps/web` (or the Restart buttons in *Setup Node.js App*).

**Keep-alive (recommended):** Passenger stops idle apps, which pauses the in-process scheduler (tournaments, battle expiry, subscriptions). Add a cPanel cron job every 5 minutes: `curl -s -o /dev/null https://ballose-api.elbasgateway.com/health`.

## Backup copy (Render)
A second copy runs on Render at https://ballose-web.onrender.com (free tier).
[`render.yaml`](../render.yaml) defines the API, web app and a PostgreSQL database. Open
`https://render.com/deploy?repo=https://github.com/dawit-bob/BALLOSE`, approve the blueprint, and wait for both services to go live.
The API seeds the catalog and demo data on start. The superadmin is `admin@ballose.local`; its password is the generated `ADMIN_PASSWORD` value under the ballose-api service's Environment tab.
If Render assigns different hostnames than `ballose-api.onrender.com` / `ballose-web.onrender.com`, update `API_URL`, `NEXT_PUBLIC_API_WS_URL`, `PUBLIC_WEB_URL`, `PUBLIC_API_URL` and `CORS_ORIGINS`, then redeploy.
Free tier: services sleep when idle, the free database expires after 30 days, and payments run in sandbox (test) mode.

## Environment
See `.env.example`. Production must set `NODE_ENV=production`, `JWT_SECRET`, `SESSION_SIGNING_SECRET`, `DATABASE_URL`, `CORS_ORIGINS`, `PUBLIC_WEB_URL`, `PUBLIC_API_URL`, and must **not** include `sandbox` in `PAYMENT_PROVIDERS`.

## Release checklist
1. CI green (typecheck, 43 API tests, web build, game syntax checks).
2. Database backup taken; migrations applied.
3. `npm run db:seed` (idempotent; updates catalog, badges, plans).
4. Smoke test: `/health`, sign up, play a game, Daily Arena, sandbox payment in staging.
5. Watch error rate, p95 latency, flagged-session rate and payment webhook failures for 30 minutes.

## Monitoring (recommended)
Structured JSON logs (pino) → log platform · uptime check on `/health` · alerts: 5xx above 1%, p95 above 800 ms, webhook signature failures, flagged sessions above 5% of sessions, DB CPU above 70%.

## Disaster recovery
RPO ≤ 5 min (PITR), RTO ≤ 1 h: restore the latest snapshot to a new instance, point `DATABASE_URL` at it, redeploy the API. Builds storage is versioned in the bucket.

## Operational runbooks
- **Cheating spike:** Admin → Anti-cheat. Review flagged sessions; tighten a game's `max_score_per_second` (Admin → Games, or PATCH `/admin/games/:id`); disqualify in tournaments.
- **Child-safety report:** it sorts first in Reports. Suspend immediately if credible, preserve evidence (the audit log keeps actions), and escalate per local law.
- **Payment dispute/refund:** Admin → Finance → Refund (provider refund for Stripe; manual flag for Chapa after refunding in the Chapa dashboard).
- **Monthly developer payouts:** Admin → Finance → Accrue with the month's ad revenue and subscription pool, review, approve, pay through the provider, then mark paid.
