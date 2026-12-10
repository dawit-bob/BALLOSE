# Database schema

PostgreSQL 16. Migrations: `apps/api/migrations/*.sql`, applied in order by `src/db/migrate.ts` (tracked in `schema_migrations`).

## Domains & tables
| Domain | Tables |
|---|---|
| Tenancy | `tenants` (domains, branding, features, curated `game_ids`) |
| Identity | `users`, `refresh_tokens`, `organizations`, `org_members` |
| Catalog | `games` (generated `search` tsvector, anti-cheat bounds, licence), `game_versions`, `game_ratings`, `favorites` |
| Play | `play_sessions` (status valid/flagged/rejected), `cloud_saves` |
| Progression | `xp_ledger` (unique per user+reason+ref, so awards are idempotent), `badges`, `user_badges`, `missions`, `user_missions`, `streaks` |
| Daily Arena | `daily_challenges`, `daily_results` |
| Social | `friendships`, `blocks`, `activity`, `messages`, `notifications`, `reports` |
| Competition | `battles`, `teams`, `team_members`, `tournaments` (CHECK: real-world prize ⇒ legal review + eligibility), `tournament_entries`, `tournament_matches`, `disputes` |
| Live & create | `quizzes`, `quiz_questions`, `quiz_attempts`, `live_shows`, `live_show_registrations`, `live_show_answers`, `seasonal_events` |
| Business | `campaigns`, `campaign_leads` (consent text snapshot, withdrawal), `ad_placements` |
| Commerce | `plans`, `plan_prices`, `subscriptions`, `payments`, `invoices`, `store_items`, `user_items`, `revenue_ledger`, `licensing_agreements` |
| Ops | `ai_generations`, `analytics_events`, `audit_logs`, `system_settings`, `support_tickets` |

## Relationships (core)
```
tenants 1─* users 1─* play_sessions *─1 games *─1 organizations(developer)
users 1─* xp_ledger, user_badges, user_missions, streaks
users *─* users (friendships, blocks) ; battles(challenger, opponent, game)
teams 1─* team_members *─1 users ; tournaments 1─* tournament_entries *─1 users (team_id?)
quizzes 1─* quiz_questions ; live_shows *─1 quizzes ; campaigns *─1 organizations(business)
subscriptions 1─* payments ; organizations 1─* invoices, revenue_ledger, licensing_agreements
```
Money is stored as integer minor units plus an ISO currency. All timestamps are `timestamptz`; DATE values are returned as strings so they can't shift with time zones.
