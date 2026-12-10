# Product requirements & feature specification

## Vision
PLAY + COMPETE + CONNECT + CREATE + DISCOVER + EARN RECOGNITION: an entertainment destination people want to visit every day, and a platform businesses and developers want to build on.

## Personas
Casual player (5-minute breaks, mobile) · Competitive player (leaderboards, tournaments) · Social player (friends, teams, battles) · Family / young player (safe defaults) · Creator (quizzes, shows) · Game developer (distribution, revenue) · Business marketer (campaigns, leads) · Enterprise partner (white-label) · Moderator / admin.

## Feature status
✅ implemented and tested · 🟡 implemented, needs external setup (keys, legal or store accounts) · 🔜 roadmap

### Player experience
| Feature | Status | Notes |
|---|---|---|
| Catalog: categories, tags, search, filters (difficulty, device), sorts (popular, trending, new, rating) | ✅ | Postgres full-text search |
| Game detail: cover, description, instructions, difficulty, devices, age rating, developer, rating/reviews, play count, favourite, related, load size | ✅ | Gameplay preview video field present (`preview_url`), studio videos 🔜 |
| Sandboxed game player, fullscreen, pause on hide, guest play | ✅ | |
| Home: featured, trending, continue playing, recommended, Daily Arena, live events, multiplayer, new releases, competitions, seasonal, categories | ✅ | |
| Personalised recommendations | ✅ | Content-based (category/tag affinity) |
| Accounts, profiles, avatars, privacy settings, dark/light themes, 4 UI languages | ✅ | Translations need native review |
| PWA (installable, offline shell, cached games) | ✅ | |
| Android / iOS apps | 🟡 | Capacitor shells; need store accounts and in-app billing |

### Signature experiences
| Feature | Status |
|---|---|
| Daily Arena: 5 daily challenges (skill, puzzle, trivia, timed, hidden surprise), daily rankings, streaks, refresh countdown | ✅ |
| Battle a Friend: friend or invite link, private rooms via code, hidden scores, rematch, head-to-head history, 48h expiry | ✅ |
| Live Game Shows: scheduling, registration, WebSocket rounds, host controls, speed scoring, audience reactions, spectator mode, leaderboards, polls, sponsored shows, AI host commentary | ✅ |
| Creator Arena: quiz/poll/puzzle builder, moderation workflow, creator analytics, level gate | ✅ |
| Gaming Passport: XP, levels, badges, missions (daily/weekly/once), cosmetic unlocks | ✅ |
| Team Battles: teams, invites, roles, team tournaments (best 3 scores), team points & rankings, achievements | ✅ |
| AI Game Host: trivia generation with validation + human review, game explanations, show commentary, "5 minutes free" suggestions | ✅ (🟡 LLM key optional) |
| Seasonal events with themed games | ✅ |
| Global Entertainment Arena (country rankings) | ✅ |

### Competitions
Daily, weekly, monthly, seasonal and one-off tournaments ✅ · leaderboard / knockout / league formats ✅ (league round-robin scheduling 🔜) · global, regional and friends leaderboards ✅ · anti-cheat, score validation, suspicious activity queue, disputes ✅ · transparent prize eligibility ✅.

### Platform & business
Developer portal ✅ · Business portal ✅ · White-label tenants + partner portal ✅ · Admin control center ✅ · Payments (sandbox ✅, Stripe 🟡, Chapa 🟡) · Analytics dashboards ✅ · Audit logs ✅ · Support tickets ✅.

## Acceptance criteria (demonstrated by `apps/api/test/platform.test.ts`)
43 automated end-to-end tests covering auth and refresh rotation, MFA, minors' protections, privacy export and deletion, catalog, sessions and anti-cheat, Daily Arena, battles, teams, safety and moderation, tournaments (attempt limits, knockout), Creator Arena, AI drafting, live shows, payments (plans, checkout, webhook signatures, refunds), developer builds and revenue share, business campaigns and leads, admin, white-label tenancy and analytics.
