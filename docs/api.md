# API reference

Base URL: `https://<api-host>/v1` (the web app proxies `/v1/*` on its own origin). JSON in/out. Errors look like:

```json
{ "error": { "code": "bad_request", "message": "Validation failed", "details": [{ "path": "email", "message": "Invalid email" }] } }
```

**Auth:** `Authorization: Bearer <accessToken>` (15 min). Refresh with `POST /auth/refresh {refreshToken}` → new pair (rotation; reuse is detected).
**Tenant:** resolved from `X-Tenant: <slug>` header, else Host header, else the default tenant.
**Pagination:** `?limit=&offset=` where supported (max 100).
**Rate limits:** 300 req/min per user/IP by default; auth 10/min; AI 10/hour. `429` on excess.

## Common flows

### Register & play
```http
POST /v1/auth/register  {"email","username","password","birthYear":1998,"country":"ET","acceptTerms":true}
→ 201 {"accessToken","refreshToken","user":{...}}

POST /v1/sessions  {"gameId":"<uuid>","context":"free|daily|battle|tournament|campaign","contextId":"<uuid?>"}
→ 201 {"sessionId","nonce","startedAt"}

POST /v1/sessions/:id/finish  {"nonce","score":1234,"clientMs":61000}
→ {"status":"valid|flagged|rejected","reason?","xpGained","streak","personalBest","newBadges":[],"daily?","battle?","tournament?"}
```

### Payments
```http
GET  /v1/plans?currency=ETB&audience=player       → plans + enabled providers for that currency
POST /v1/checkout/subscription {"planCode","currency","provider"} → {"paymentId","checkoutUrl"}
POST /v1/webhooks/:provider   (raw JSON, provider-signed) → fulfils idempotently
```

### Live show WebSocket
`GET /v1/shows/:id/ws?token=<accessToken>` (token optional: spectators).
Server → client: `state`, `host`, `audience`, `answers`, `reveal`, `ended`, `react`, `answer_ack`, `error`.
Client → server: `{"type":"answer","choice":2}`, `{"type":"react","emoji":"🔥"}`, host: `{"type":"control","action":"start|next|reveal|end"}`.

### Game SDK (inside the iframe)
See [games-and-sdk.md](games-and-sdk.md).

## All endpoints (174)

### admin

- `GET /v1/admin/overview`
- `GET /v1/admin/users`
- `PATCH /v1/admin/users/:id`
- `GET /v1/admin/games`
- `POST /v1/admin/games`
- `PATCH /v1/admin/games/:id`
- `POST /v1/admin/versions/:id/review`
- `GET /v1/admin/quizzes`
- `POST /v1/admin/quizzes/:id/review`
- `GET /v1/admin/campaigns`
- `POST /v1/admin/campaigns/:id/review`
- `GET /v1/admin/reports`
- `POST /v1/admin/reports/:id/resolve`
- `GET /v1/admin/fraud`
- `POST /v1/admin/sessions/:id/review`
- `GET /v1/admin/disputes`
- `POST /v1/admin/disputes/:id/resolve`
- `GET /v1/admin/orgs`
- `PATCH /v1/admin/orgs/:id`
- `POST /v1/admin/agreements`
- `POST /v1/admin/revenue/accrue`
- `GET /v1/admin/revenue`
- `POST /v1/admin/revenue/:id/status`
- `POST /v1/admin/invoices`
- `GET /v1/admin/payments`
- `GET /v1/admin/tenants`
- `POST /v1/admin/tenants`
- `PATCH /v1/admin/tenants/:id`
- `GET /v1/admin/ads`
- `PUT /v1/admin/ads/:slot`
- `POST /v1/admin/events`
- `POST /v1/admin/badges`
- `POST /v1/admin/missions`
- `GET /v1/admin/settings`
- `PUT /v1/admin/settings/:key`
- `GET /v1/admin/audit`
- `GET /v1/admin/support`
- `PATCH /v1/admin/support/:id`

### ai

- `POST /v1/ai/trivia`
- `GET /v1/ai/suggest`
- `GET /v1/ai/explain/:slug`

### analytics

- `POST /v1/events`
- `GET /v1/admin/analytics`

### auth

- `POST /v1/auth/register`
- `POST /v1/auth/login`
- `POST /v1/auth/refresh`
- `POST /v1/auth/logout`
- `GET /v1/auth/me`
- `POST /v1/auth/password`
- `POST /v1/auth/mfa/setup`
- `POST /v1/auth/mfa/enable`
- `GET /v1/auth/export`
- `DELETE /v1/auth/account`

### battles

- `POST /v1/battles`
- `GET /v1/battles/invite/:code`
- `POST /v1/battles/invite/:code/accept`
- `POST /v1/battles/:id/decline`
- `GET /v1/battles`
- `GET /v1/battles/:id`
- `GET /v1/battles/head-to-head/:username`

### business

- `GET /v1/biz/campaigns`
- `POST /v1/biz/campaigns`
- `PATCH /v1/biz/campaigns/:id`
- `POST /v1/biz/campaigns/:id/:action`
- `GET /v1/biz/campaigns/:id/analytics`
- `GET /v1/biz/campaigns/:id/leads.csv`
- `GET /v1/biz/invoices`
- `GET /v1/partner/tenants`
- `PATCH /v1/partner/tenants/:id`
- `GET /v1/campaigns/:id`
- `POST /v1/campaigns/:id/click`
- `POST /v1/campaigns/:id/lead`
- `DELETE /v1/campaigns/:id/lead`

### daily

- `GET /v1/daily`
- `GET /v1/daily/:id/leaderboard`
- `GET /v1/me/streak`

### developer

- `POST /v1/orgs`
- `GET /v1/me/orgs`
- `GET /v1/dev/games`
- `POST /v1/dev/games`
- `PATCH /v1/dev/games/:id`
- `POST /v1/dev/games/:id/versions`
- `POST /v1/dev/games/:id/builds`
- `GET /v1/dev/games/:id/stats`
- `GET /v1/dev/revenue`
- `GET /v1/dev/agreements`
- `PUT /v1/dev/payout-method`

### games

- `GET /v1/games`
- `GET /v1/games/categories`
- `GET /v1/games/:slug`
- `POST /v1/games/:id/favorite`
- `DELETE /v1/games/:id/favorite`
- `POST /v1/games/:id/rate`
- `GET /v1/games/:id/reviews`
- `GET /v1/me/favorites`
- `GET /v1/me/continue`
- `GET /v1/me/recommendations`

### leaderboards

- `GET /v1/leaderboards/games/:gameId`
- `GET /v1/leaderboards/players`
- `GET /v1/leaderboards/countries`
- `GET /v1/leaderboards/teams`

### liveshows

- `GET /v1/shows`
- `POST /v1/shows`
- `GET /v1/shows/:id`
- `POST /v1/shows/:id/register`
- `POST /v1/shows/:id/control`
- `POST /v1/shows/:id/answer`
- `GET /v1/shows/:id/ws`

### passport

- `GET /v1/me/passport`
- `GET /v1/badges`
- `GET /v1/store`
- `POST /v1/me/items/:code/equip`

### payments

- `GET /v1/plans`
- `POST /v1/checkout/subscription`
- `POST /v1/checkout/item`
- `POST /v1/checkout/invoice/:id`
- `GET /v1/payments/:id`
- `GET /v1/me/billing`
- `POST /v1/me/subscriptions/:id/cancel`
- `POST /v1/webhooks/:provider`
- `POST /v1/payments/sandbox/:id/complete`
- `POST /v1/admin/payments/:id/refund`

### platform

- `GET /v1/tenant`
- `GET /v1/home`
- `GET /v1/events/seasonal`
- `GET /v1/ads/:slot`
- `POST /v1/ads/rewarded/complete`
- `POST /v1/support`

### quizzes

- `GET /v1/quizzes`
- `GET /v1/quizzes/:id`
- `POST /v1/quizzes/:id/attempts`
- `GET /v1/me/quizzes`
- `POST /v1/quizzes`
- `PUT /v1/quizzes/:id`
- `POST /v1/quizzes/:id/submit`
- `DELETE /v1/quizzes/:id`

### sessions

- `POST /v1/sessions`
- `POST /v1/sessions/:id/finish`
- `GET /v1/saves/:gameId`
- `PUT /v1/saves/:gameId`

### social

- `GET /v1/friends`
- `POST /v1/friends/request`
- `POST /v1/friends/accept`
- `DELETE /v1/friends/:username`
- `POST /v1/blocks`
- `DELETE /v1/blocks/:username`
- `GET /v1/feed`
- `POST /v1/share`
- `GET /v1/messages/:username`
- `POST /v1/messages/:username`
- `POST /v1/reports`

### teams

- `GET /v1/teams`
- `GET /v1/me/teams`
- `POST /v1/teams`
- `GET /v1/teams/:id`
- `POST /v1/teams/:id/join`
- `POST /v1/teams/:id/invite`
- `POST /v1/teams/:id/leave`
- `POST /v1/teams/:id/members/:username/role`

### tournaments

- `GET /v1/tournaments`
- `POST /v1/tournaments`
- `GET /v1/tournaments/by-code/:code`
- `GET /v1/tournaments/:id`
- `POST /v1/tournaments/:id/join`
- `POST /v1/tournaments/:id/disputes`
- `POST /v1/tournaments/:id/start`
- `POST /v1/tournaments/:id/advance`
- `POST /v1/tournaments/:id/finish`
- `POST /v1/tournaments/:id/disqualify`

### users

- `GET /v1/users/:username`
- `PATCH /v1/me`
- `GET /v1/me/notifications`
- `POST /v1/me/notifications/read`
- `GET /v1/users`
