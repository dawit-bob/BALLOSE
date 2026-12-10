# Ballose

**Play. Compete. Connect.** Ballose is an entertainment platform that combines instant HTML5 games, daily challenges, competitions, live game shows, social play, and a business and developer ecosystem.

> Status: working platform (v0.1). API, web app/PWA, 22 original games, player features, developer/business/admin portals and payments (sandbox + Stripe + Chapa adapters) are implemented and covered by an end-to-end test suite. See [docs/roadmap.md](docs/roadmap.md) for what is production-ready versus what still needs accounts, keys, or legal review.

## What's inside

| Area | Highlights |
|---|---|
| **Play** | 22 original games (arcade, puzzle, sports, trivia, simulation, party, board), catalog with search & filters, sandboxed game player, cloud saves, ratings, favourites, personalised recommendations |
| **Daily Arena** | 5 fresh challenges a day (skill, puzzle, trivia, timed, hidden surprise), daily rankings, streaks |
| **Gaming Passport** | XP & levels, 18 badges, daily/weekly missions, cosmetic unlocks, XP ledger with idempotent awards |
| **Compete** | Leaderboards (daily/weekly/all-time; global/country/friends), Global Arena country ranking, tournaments (leaderboard, knockout brackets, team), recurring cups, disputes |
| **Connect** | Friends, activity feed, Battle a Friend (direct or invite link, hidden scores, rematch, head-to-head), teams with roles and points, safe messaging |
| **Live & create** | Live Game Shows over WebSockets (host controls, timed answers, speed scoring, reactions, AI host), Creator Arena quiz builder with moderation, AI trivia drafting (human-reviewed) |
| **Business** | Business portal: branded/sponsored campaigns, review workflow, consent-based lead capture, analytics, CSV export, invoices; white-label tenants with own domain, branding, catalog and feature flags |
| **Developers** | Developer portal: game submission, zip build upload (validated), versioning, review, stats, revenue-share ledger, payout references, Ballose SDK |
| **Money** | Plans with local-currency pricing (USD, ETB, KES, EUR), subscriptions, cosmetic store, provider abstraction (sandbox, Stripe, Chapa for telebirr/CBE Birr), signed webhooks, refunds, house ads with frequency caps, rewarded ads |
| **Trust & safety** | Server-side score validation & fraud queue, minors' protections, content filter, reports & moderation, MFA for staff, audit log, data export & account deletion, rate limiting |
| **Admin** | Control center: KPIs, DAU/MAU, retention cohorts, revenue, top games, users, game review, content review, campaigns, reports, anti-cheat, finance, tenants, audit log, support |

## Architecture

```
apps/api      Fastify + TypeScript + PostgreSQL (modular monolith, REST + WebSockets)
apps/web      Next.js 16 (App Router) web app + PWA, all portals
apps/mobile   Capacitor shells for Android / iOS
packages/sdk  Ballose Game SDK (postMessage bridge for sandboxed games)
packages/games  Original game portfolio + shared mini-engine + build script
docs/         Product, architecture, API, security, business, operations docs
```

Details: [docs/architecture.md](docs/architecture.md).

## Quick start

Requirements: Node 22+, PostgreSQL 16 (or Docker).

```bash
npm install
cp .env.example .env            # set JWT_SECRET etc.
createdb ballose                # or: docker compose up db
npm run db:seed                 # migrations + games, badges, plans, quizzes; prints admin password
SEED_DEMO=true npm run db:seed  # optional demo players (demo environments only)
npm run dev:api                 # http://localhost:4000
npm run dev:web                 # http://localhost:3000
```

Or run everything: `docker compose up --build`.

## Tests

```bash
createdb ballose_test
npm test          # 43 end-to-end API tests against a real Postgres
npm run typecheck
```

## Documentation

- [Product requirements & feature spec](docs/product-requirements.md)
- [Architecture & decisions](docs/architecture.md)
- [API reference](docs/api.md)
- [Database schema](docs/database.md)
- [Security & compliance](docs/security.md)
- [Business model & financial model](docs/business-model.md)
- [Market & competitor analysis](docs/market-research.md)
- [Game portfolio & SDK guide](docs/games-and-sdk.md)
- [Deployment & operations](docs/deployment.md)
- [Roadmap, launch plan & open items](docs/roadmap.md)
- [Localization](docs/localization.md)

## Licence & content

All 22 games in `packages/games` are original Ballose works. No third-party game is included. Third-party games enter only through the developer marketplace (with rights confirmation and review) or under a signed licence recorded in `licensing_agreements`. Ballose is not affiliated with MarketJS, Poki, CrazyGames, GameDistribution or any other platform mentioned in the research docs.
