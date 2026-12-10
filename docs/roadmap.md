# Roadmap, launch plan & open items

## Where things stand (v0.1)
The 8-phase blueprint has been built through phase 6 in code: core platform, entertainment engine, commercial platform, AI and advanced experiences. Phases 7 and 8 have their foundations in place (PWA, Capacitor shells, Docker, CI, tests), but they need accounts and real-world validation that only the operator can provide.

## Before public launch: needs your action
| Item | Why | Owner |
|---|---|---|
| Production secrets (`JWT_SECRET`, DB, etc.) and hosting | Required to run | Ops |
| Payment provider accounts: **Chapa** (ETB / telebirr / CBE Birr), **Stripe** (cards) and keys + webhook secrets | Real payments; sandbox is test-only | Finance |
| Anthropic API key (optional) | LLM-quality AI host & trivia; local fallback works without it | Product |
| Email provider (e.g. SES, Postmark) | Email verification, password reset, parental-consent emails, receipts | Eng (code hooks needed) |
| Legal review of Terms, Privacy, Competition rules, Safety pages in each launch market; DPIA for minors | Compliance | Legal |
| Native-speaker review of Amharic, Swahili, French UI strings | Quality | Localization |
| Google Play & Apple developer accounts; in-app billing via StoreKit / Play Billing (e.g. RevenueCat) for Premium and cosmetics in store builds | Store policy | Mobile |
| External penetration test + load test | Security & scale | Eng |
| Ad network partnership (if beyond house/sponsor ads) | Ad revenue | BD |

## Recommended launch sequence
1. **Months 0–2, soft launch (Ethiopia):** web/PWA, 22 games, Daily Arena, leaderboards, Passport, battles. Goals: D1 ≥ 30%, D7 ≥ 12%, 4+ sessions per DAU.
2. **Months 2–4, social and live:** weekly live trivia shows, team leagues, Creator Arena onboarding of 20 local creators.
3. **Months 3–6, monetisation and B2B pilots:** Premium in ETB via Chapa, one telecom white-label pilot, two sponsored-event pilots.
4. **Months 6–9, platform:** open the developer marketplace to 10 invited studios; business portal self-serve.
5. **Months 9–12, scale:** Kenya (M-Pesa, Swahili), store apps, AI personalisation, additional white-label partners.

## Engineering backlog (prioritised)
1. httpOnly-cookie BFF for refresh tokens; separate cookieless origin for `/builds`.
2. Email flows (verification, reset, parental consent with verifiable confirmation).
3. M-Pesa (Daraja) and Flutterwave payment providers; recurring billing via provider subscriptions.
4. Redis: leaderboard cache, distributed rate limits, live-show pub/sub (multi-instance).
5. Replay-based score validation for prize tournaments.
6. League round-robin scheduling; real-time multiplayer rooms (WebSocket game state) for 2-player games.
7. Game portfolio: from 22 to 40 originals (Phaser/PixiJS for richer titles), plus gameplay preview videos.
8. Collaborative-filtering recommendations once there's enough play data.
9. Push notifications (web push + Capacitor) for battles, shows and streak reminders.
10. Analytics warehouse export (CDC to BigQuery/ClickHouse).
