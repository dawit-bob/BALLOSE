# Architecture

## Overview

```
          ┌──────────────┐     HTTPS      ┌───────────────────────────┐
 Players ─▶  Web / PWA   │ ─── /v1/* ───▶ │  API (Fastify, Node 22)   │──▶ PostgreSQL 16
 Android ─▶ (Next.js 16) │ ◀── WS ─────── │  modular monolith          │──▶ Object storage (builds)
 iOS     ─▶ Capacitor    │                │  scheduler (advisory lock) │──▶ Payment providers / AI API
          └──────┬───────┘                └───────────────────────────┘
                 │ <iframe sandbox>
          ┌──────▼───────┐  postMessage (ballose.v1)
          │  Game + SDK  │  ← games never see tokens; the shell owns sessions
          └──────────────┘
```

## Key decisions (ADR summary)

| # | Decision | Alternatives considered | Why |
|---|---|---|---|
| 1 | **Modular monolith** (one API process, one module per domain) | Microservices | The brief warns against premature microservices. Modules (`src/modules/*`) share one DB and deploy as one unit; any module can later be split out behind the same routes. |
| 2 | **Fastify + Zod** instead of NestJS | NestJS, Express | The brief allows "NestJS or equivalent". Fastify is faster with far less boilerplate; each domain is an encapsulated plugin, which is the same modularity Nest modules give. |
| 3 | **PostgreSQL + raw SQL migrations** | Prisma, TypeORM | Transparent SQL, generated columns for search, CHECK constraints that encode business rules (e.g. a real-world prize can't exist without legal review), no binary engine downloads. |
| 4 | **Leaderboards from the sessions table** with indexes | Redis sorted sets | Correct and simple at launch scale; queries use `(game_id, status, ended_at)` indexes. Add Redis sorted sets as a cache once there are about 1M sessions a day (see Scaling). |
| 5 | **Games in sandboxed iframes + postMessage SDK** | Direct embedding | Third-party code gets an opaque origin (`sandbox="allow-scripts"`, no `allow-same-origin`), so it can't read tokens, cookies or the parent DOM. |
| 6 | **Server-authoritative sessions & plausibility checks** | Signed client scores | Any secret shipped to the browser can be extracted. Sessions are issued server-side, timed on the server clock and checked against per-game bounds. See security.md. |
| 7 | **Multi-tenancy by `tenant_id`** column, resolved from `X-Tenant` header or Host | DB-per-tenant | White-label partners share infrastructure; tenant scoping is applied in every tenant-owned query. |
| 8 | **Next.js App Router, client-rendered pages + REST** | SSR everything | Most screens are personalised. SEO landing pages (/games, /developers, /for-business, /legal) can move to server rendering incrementally. |
| 9 | **Capacitor** for mobile | React Native rewrite | One codebase, same-day parity; native plugins for push and billing. |
| 10 | **Provider-agnostic payments** with hosted checkouts | Direct card handling | No card data touches Ballose (reduces PCI scope to SAQ-A). Mobile money via Chapa (ET); add M-Pesa/Flutterwave by implementing `PaymentProvider`. |
| 11 | **AI behind an interface with a local fallback** | Hard dependency on one LLM | Works offline and in tests; all AI output is validated and human-reviewed before players see it. |

## API modules

`auth, users, games, sessions, leaderboards, daily, passport, social, battles, teams, tournaments, quizzes, liveshows, ai, developer, business, payments, admin, analytics, platform` plus libs: `anticheat, progression, payments, storage, ai, social, audit` and `jobs/scheduler`.

## Request lifecycle
1. `onRequest`: resolve tenant (header → host → default), verify JWT if present.
2. Route handler: validate input with Zod (`parse`), authorise (`requireUser`/`requireRole`), run SQL.
3. Errors are mapped centrally (`lib/http.ts`): validation → 400, unique violation → 409, check/FK violation → 400, others → 500 (logged).

## Play session flow
```
Game ──gameStart──▶ Shell ──POST /sessions──▶ API (session id + nonce, server start time)
Game ──gameOver(score)──▶ Shell ──POST /sessions/:id/finish {nonce, score, clientMs}──▶ API
API: judgeSession() → valid | flagged | rejected → XP, streak, missions, badges, daily/battle/tournament hooks
Shell ──verdict──▶ Game (shows "+10 XP" / "score not counted")
```

## Real-time
Live shows use WebSockets (`/v1/shows/:id/ws`). Authoritative state (current question, answers, points) lives in Postgres, so a restart can resume. Rooms are in process memory; for more than one API instance, add a Redis pub/sub fan-out in `broadcast()` or pin show traffic to one instance.

## Scheduler
Runs every minute under a Postgres advisory lock (one instance at a time). It starts and finishes tournaments (awarding XP and badges), rolls recurring cups forward, expires battles and abandoned sessions, ends subscriptions, sends renewal reminders, and activates or completes campaigns.

## Scaling path
- Stateless API → horizontal scaling behind a load balancer. Sticky sessions only for live-show WebSockets until Redis fan-out exists.
- Read replicas for leaderboards/analytics; move `analytics_events` to a warehouse (BigQuery/ClickHouse) via CDC once it passes about 100M rows.
- Redis: leaderboard cache (sorted sets), rate-limit store, pub/sub for live shows.
- CDN for `/games`, `/sdk` and `/builds`, served from a separate cookieless domain.
