# Security & compliance

## Implemented controls
| Control | Where |
|---|---|
| Password hashing (bcrypt cost 11), min length 10 | `lib/auth.ts`, `modules/auth.ts` |
| Short-lived JWT access tokens (15 min) + rotating refresh tokens stored as SHA-256 hashes; reuse of a revoked token revokes the whole family | `lib/auth.ts` |
| TOTP MFA (RFC 6238); **required for staff** when `NODE_ENV=production` or `ENFORCE_STAFF_MFA=true` | `lib/auth.ts`, `modules/admin.ts` |
| Role-based access: player, creator, developer, business, moderator, admin, superadmin; staff hierarchy; superadmin-only tenant & settings management | `hasRole`, `requireRole` |
| Input validation on every endpoint (Zod), parameterised SQL only | all modules |
| Rate limiting (global 300/min/user-or-IP; stricter on auth, AI, messaging) | `app.ts`, routes |
| Helmet security headers; strict frame-ancestors; X-Frame-Options DENY for the app shell | `app.ts`, `next.config.mjs` |
| Game sandboxing: `<iframe sandbox="allow-scripts allow-pointer-lock">` (opaque origin), message source checks, CSP on first-party games | `play/[slug]`, games build |
| Build upload validation: zip only, `index.html` required, extension allowlist, path-traversal rejection, 2,000 files / 100 MB limits | `lib/storage.ts` |
| Server-side score validation & fraud queue | `lib/anticheat.ts` |
| Webhook signature verification (HMAC, timestamp tolerance for Stripe), amount reconciliation, idempotent fulfilment, Chapa verify-API double check | `lib/payments.ts`, `modules/payments.ts` |
| No raw card/bank data stored; payout methods store provider references only (numbers rejected) | payments, developer |
| CSV formula-injection protection on lead exports | `modules/business.ts` |
| Audit log for every privileged action | `lib/audit.ts` |
| Privacy rights: export (JSON), deletion (anonymisation keeping financial integrity), consent withdrawal for sponsor leads | `modules/auth.ts`, `business.ts` |

## Anti-cheat model
Browser games run on the player's device, so the client can't be trusted. Defences, in order:
1. Every score needs a server-issued session (nonce, server start time, owner).
2. `judgeSession`: rejects scores that are non-integer or negative, sessions that are too short or expired, client time longer than server time, and scores above the maximum. It flags an implausible score rate (per-game `max_score_per_second`), session floods, and statistical outliers (above 5× the game's p99).
3. Time-scored games (lower is better) must claim a time that matches the session length.
4. Flagged sessions never count, and they appear in the admin anti-cheat queue for a human decision.
5. Battles and tournaments add attempt limits and one-attempt rules; ties go to the earliest score.
6. **Roadmap:** deterministic replay validation for high-stakes (prize) tournaments, where the game submits an input log and the server re-simulates it.

## Child safety (designed for COPPA, GDPR-K, the UK Age Appropriate Design Code)
- Year of birth is collected at signup. Under 13 needs a parent email; parental consent is recorded by staff (an automated email verification flow is on the roadmap).
- Under-18 defaults: private profile, DMs disabled (enforced server-side), hidden from search, adults can't send them friend or team requests, no personalised, rewarded or third-party ads, no lead capture, purchases need recorded parental consent, no real-world-prize tournaments.
- Content screening (profanity, phone numbers, emails, off-platform handles); `child_safety` reports sort first in moderation.

## Known gaps before production (tracked in roadmap.md)
- Move refresh tokens to an httpOnly, SameSite cookie behind a backend-for-frontend (today it's in localStorage, mitigated by CSP and no third-party scripts).
- Serve `/builds` from a separate cookieless domain or CDN.
- Email verification and password-reset email (needs an email provider).
- Use a production-grade moderation classifier instead of the keyword filter.
- Commission an external penetration test and a load test.
- Have lawyers in each launch market review all legal pages (`/legal/*` are drafts).

## Compliance checklist (needs legal review)
GDPR / UK GDPR (lawful bases, DPIA for minors, records of processing, DPA with processors) · COPPA (verifiable parental consent) · Ethiopia Personal Data Protection Proclamation 1321/2024 · Kenya DPA 2019 · Nigeria NDPA 2023 · consumer law for subscriptions and auto-renewal · sweepstakes and skill-contest law for any real-world prizes (enforced in the schema: `real_prize_needs_review`) · app store policies (in-app purchases, Families policy) · advertising standards (sponsored labels are shown in the UI).
