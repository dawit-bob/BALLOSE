-- Ballose core schema
-- Conventions: uuid PKs, timestamptz, money as integer minor units (cents) + ISO currency.

-- citext gives case-insensitive emails/usernames. Some shared hosts lack the extension; fall back to plain text
-- (the API stores emails and usernames lowercase, so behaviour is the same).
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS citext;
EXCEPTION WHEN OTHERS THEN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'citext') THEN
    CREATE DOMAIN citext AS text;
  END IF;
END $$;

-- array_to_string is STABLE; this wrapper is safe to mark IMMUTABLE for text[] and lets us index tags in a generated column.
CREATE OR REPLACE FUNCTION immutable_array_to_string(text[], text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT array_to_string($1, $2) $$;

-- ───────────── Tenancy (white-label) ─────────────
CREATE TABLE tenants (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          text UNIQUE NOT NULL,
  name          text NOT NULL,
  domains       text[] NOT NULL DEFAULT '{}',
  branding      jsonb NOT NULL DEFAULT '{}'::jsonb,   -- colors, logo, fonts
  features      jsonb NOT NULL DEFAULT '{}'::jsonb,   -- feature flags per tenant
  game_ids      uuid[],                               -- NULL = full catalog
  plan_code     text,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','trial')),
  owner_org_id  uuid,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Users & auth ─────────────
CREATE TABLE users (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid NOT NULL REFERENCES tenants(id),
  email                 citext NOT NULL,
  username              citext NOT NULL,
  display_name          text NOT NULL,
  password_hash         text NOT NULL,
  role                  text NOT NULL DEFAULT 'player'
                        CHECK (role IN ('player','creator','developer','business','moderator','admin','superadmin')),
  birth_year            int,
  is_minor              boolean NOT NULL DEFAULT false,
  parental_email        citext,
  parental_consent_at   timestamptz,
  country               text,
  locale                text NOT NULL DEFAULT 'en',
  bio                   text,
  avatar                jsonb NOT NULL DEFAULT '{}'::jsonb,
  xp                    int NOT NULL DEFAULT 0,
  level                 int NOT NULL DEFAULT 1,
  is_premium            boolean NOT NULL DEFAULT false,
  privacy               jsonb NOT NULL DEFAULT '{"profile":"public","activity":"friends","messages":"friends"}'::jsonb,
  mfa_secret            text,
  mfa_enabled           boolean NOT NULL DEFAULT false,
  status                text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  marketing_consent     boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  last_seen_at          timestamptz,
  UNIQUE (tenant_id, email),
  UNIQUE (tenant_id, username)
);
CREATE INDEX users_xp_idx ON users (tenant_id, xp DESC);

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Organizations (developers, businesses) ─────────────
CREATE TABLE organizations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL REFERENCES tenants(id),
  kind                text NOT NULL CHECK (kind IN ('developer','business')),
  name                text NOT NULL,
  website             text,
  country             text,
  verified            boolean NOT NULL DEFAULT false,
  revenue_share_pct   numeric(5,2) NOT NULL DEFAULT 50.00,
  payout_method       jsonb NOT NULL DEFAULT '{}'::jsonb,  -- reference only, never raw bank/card data
  created_by          uuid NOT NULL REFERENCES users(id),
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE org_members (
  org_id   uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role     text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  PRIMARY KEY (org_id, user_id)
);

-- ───────────── Games ─────────────
CREATE TABLE games (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                  text UNIQUE NOT NULL,
  title                 text NOT NULL,
  short_description     text NOT NULL DEFAULT '',
  description           text NOT NULL DEFAULT '',
  instructions          text NOT NULL DEFAULT '',
  category              text NOT NULL,
  tags                  text[] NOT NULL DEFAULT '{}',
  difficulty            text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  age_rating            text NOT NULL DEFAULT 'E' CHECK (age_rating IN ('E','E10','T','M')),
  devices               text[] NOT NULL DEFAULT '{desktop,mobile}',
  orientation           text NOT NULL DEFAULT 'any',
  cover_url             text,
  preview_url           text,
  entry_url             text NOT NULL,
  developer_org_id      uuid REFERENCES organizations(id),
  developer_name        text NOT NULL DEFAULT 'Ballose Studio',
  license_type          text NOT NULL DEFAULT 'original' CHECK (license_type IN ('original','licensed','marketplace')),
  license_ref           text,           -- contract / licence identifier; required for licensed games
  status                text NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft','in_review','published','rejected','archived')),
  featured              boolean NOT NULL DEFAULT false,
  supports_multiplayer  boolean NOT NULL DEFAULT false,
  supports_battles      boolean NOT NULL DEFAULT true,
  score_direction       text NOT NULL DEFAULT 'desc' CHECK (score_direction IN ('desc','asc')),
  max_score_per_second  numeric NOT NULL DEFAULT 1000,  -- anti-cheat plausibility bound
  min_session_ms        int NOT NULL DEFAULT 3000,
  max_score             bigint,
  load_size_kb          int,
  play_count            bigint NOT NULL DEFAULT 0,
  rating_avg            numeric(3,2) NOT NULL DEFAULT 0,
  rating_count          int NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  published_at          timestamptz,
  search                tsvector GENERATED ALWAYS AS (
                          setweight(to_tsvector('simple', coalesce(title,'')), 'A') ||
                          setweight(to_tsvector('simple', immutable_array_to_string(tags,' ')), 'B') ||
                          setweight(to_tsvector('simple', coalesce(short_description,'')), 'C')
                        ) STORED,
  CONSTRAINT licensed_needs_ref CHECK (license_type <> 'licensed' OR license_ref IS NOT NULL)
);
CREATE INDEX games_search_idx ON games USING gin (search);
CREATE INDEX games_status_cat_idx ON games (status, category);

CREATE TABLE game_versions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id       uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  version       text NOT NULL,
  entry_url     text NOT NULL,
  changelog     text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'in_review' CHECK (status IN ('in_review','approved','rejected','live','superseded')),
  review_notes  text,
  submitted_by  uuid REFERENCES users(id),
  reviewed_by   uuid REFERENCES users(id),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_at   timestamptz,
  UNIQUE (game_id, version)
);

CREATE TABLE game_ratings (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  stars       int NOT NULL CHECK (stars BETWEEN 1 AND 5),
  review      text,
  status      text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);

CREATE TABLE favorites (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);

-- ───────────── Play sessions & scores ─────────────
CREATE TABLE play_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  game_id       uuid NOT NULL REFERENCES games(id),
  context       text NOT NULL DEFAULT 'free' CHECK (context IN ('free','daily','battle','tournament','team','campaign')),
  context_id    uuid,
  nonce         text NOT NULL,
  started_at    timestamptz NOT NULL DEFAULT now(),
  ended_at      timestamptz,
  score         bigint,
  client_ms     int,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open','valid','flagged','rejected','expired')),
  flag_reason   text,
  device        text,
  country       text
);
CREATE INDEX sessions_lb_idx ON play_sessions (game_id, status, ended_at DESC);
CREATE INDEX sessions_user_idx ON play_sessions (user_id, ended_at DESC);
CREATE INDEX sessions_ctx_idx ON play_sessions (context, context_id);

CREATE TABLE cloud_saves (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id     uuid NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  data        jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, game_id)
);

-- ───────────── Progression: Gaming Passport ─────────────
CREATE TABLE xp_ledger (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      int NOT NULL,
  reason      text NOT NULL,
  ref_id      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, reason, ref_id)       -- idempotency: same award can't be granted twice
);

CREATE TABLE badges (
  code         text PRIMARY KEY,
  name         text NOT NULL,
  description  text NOT NULL,
  icon         text NOT NULL,
  tier         text NOT NULL DEFAULT 'bronze',
  criteria     jsonb NOT NULL DEFAULT '{}'::jsonb,
  seasonal     boolean NOT NULL DEFAULT false
);
CREATE TABLE user_badges (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_code  text NOT NULL REFERENCES badges(code),
  earned_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge_code)
);

CREATE TABLE missions (
  code         text PRIMARY KEY,
  title        text NOT NULL,
  description  text NOT NULL,
  metric       text NOT NULL,     -- plays, distinct_games, battles_won, daily_completed, quiz_correct, friends
  target       int NOT NULL,
  xp_reward    int NOT NULL,
  period       text NOT NULL CHECK (period IN ('daily','weekly','once')),
  active       boolean NOT NULL DEFAULT true
);
CREATE TABLE user_missions (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mission_code  text NOT NULL REFERENCES missions(code),
  period_key    text NOT NULL,
  progress      int NOT NULL DEFAULT 0,
  completed_at  timestamptz,
  PRIMARY KEY (user_id, mission_code, period_key)
);

CREATE TABLE streaks (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current    int NOT NULL DEFAULT 0,
  longest    int NOT NULL DEFAULT 0,
  last_date  date
);

-- ───────────── Daily Arena ─────────────
CREATE TABLE daily_challenges (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  day           date NOT NULL,
  slot          int NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('skill','puzzle','trivia','timed','surprise')),
  game_id       uuid REFERENCES games(id),
  quiz_id       uuid,
  title         text NOT NULL,
  description   text NOT NULL,
  target_score  bigint,
  xp_reward     int NOT NULL DEFAULT 50,
  opens_at      timestamptz,
  closes_at     timestamptz,
  sponsor_campaign_id uuid,
  UNIQUE (tenant_id, day, slot)
);
CREATE TABLE daily_results (
  challenge_id  uuid NOT NULL REFERENCES daily_challenges(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  best_score    bigint NOT NULL,
  completed     boolean NOT NULL DEFAULT false,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id)
);

-- ───────────── Social ─────────────
CREATE TABLE friendships (
  requester_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);
CREATE TABLE blocks (
  blocker_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id  uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE TABLE activity (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  visibility  text NOT NULL DEFAULT 'friends' CHECK (visibility IN ('public','friends','private')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_user_idx ON activity (user_id, created_at DESC);

CREATE TABLE messages (
  id           bigserial PRIMARY KEY,
  sender_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body         text NOT NULL,
  flagged      boolean NOT NULL DEFAULT false,
  read_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_pair_idx ON messages (LEAST(sender_id, recipient_id), GREATEST(sender_id, recipient_id), created_at DESC);

CREATE TABLE notifications (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id  uuid NOT NULL REFERENCES users(id),
  target_type  text NOT NULL CHECK (target_type IN ('user','game','review','quiz','message','team')),
  target_id    text NOT NULL,
  reason       text NOT NULL,
  details      text,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  resolved_by  uuid REFERENCES users(id),
  resolution   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz
);

-- ───────────── Battles (Battle a Friend) ─────────────
CREATE TABLE battles (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenants(id),
  game_id          uuid NOT NULL REFERENCES games(id),
  challenger_id    uuid NOT NULL REFERENCES users(id),
  opponent_id      uuid REFERENCES users(id),          -- NULL until a link invite is accepted
  invite_code      text UNIQUE NOT NULL,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','completed','declined','expired')),
  challenger_score bigint,
  opponent_score   bigint,
  winner_id        uuid REFERENCES users(id),
  rematch_of       uuid REFERENCES battles(id),
  expires_at       timestamptz NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  completed_at     timestamptz
);
CREATE INDEX battles_users_idx ON battles (challenger_id, opponent_id);

-- ───────────── Teams ─────────────
CREATE TABLE teams (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants(id),
  name         text NOT NULL,
  tag          text NOT NULL,
  description  text NOT NULL DEFAULT '',
  is_public    boolean NOT NULL DEFAULT true,
  owner_id     uuid NOT NULL REFERENCES users(id),
  points       bigint NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, tag)
);
CREATE TABLE team_members (
  team_id    uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       text NOT NULL DEFAULT 'member' CHECK (role IN ('captain','officer','member','invited')),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

-- ───────────── Competitions & tournaments ─────────────
CREATE TABLE tournaments (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES tenants(id),
  title                text NOT NULL,
  description          text NOT NULL DEFAULT '',
  game_id              uuid NOT NULL REFERENCES games(id),
  format               text NOT NULL CHECK (format IN ('leaderboard','knockout','league')),
  cadence              text NOT NULL DEFAULT 'one_off' CHECK (cadence IN ('daily','weekly','monthly','one_off','seasonal')),
  team_based           boolean NOT NULL DEFAULT false,
  visibility           text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private')),
  join_code            text,
  region               text,
  max_participants     int,
  attempts_allowed     int,                -- NULL = unlimited during window
  starts_at            timestamptz NOT NULL,
  ends_at              timestamptz NOT NULL,
  status               text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('draft','scheduled','live','finished','cancelled')),
  rules                text NOT NULL,
  prize_type           text NOT NULL DEFAULT 'none' CHECK (prize_type IN ('none','cosmetic','xp','real_world')),
  prize_description    text,
  eligibility          text,
  legal_reviewed       boolean NOT NULL DEFAULT false,
  sponsor_campaign_id  uuid,
  created_by           uuid NOT NULL REFERENCES users(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CONSTRAINT real_prize_needs_review CHECK (prize_type <> 'real_world' OR (legal_reviewed AND eligibility IS NOT NULL))
);
CREATE TABLE tournament_entries (
  tournament_id  uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team_id        uuid REFERENCES teams(id),
  best_score     bigint,
  attempts       int NOT NULL DEFAULT 0,
  disqualified   boolean NOT NULL DEFAULT false,
  joined_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, user_id)
);
CREATE TABLE tournament_matches (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id  uuid NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round          int NOT NULL,
  slot           int NOT NULL,
  a_user         uuid REFERENCES users(id),
  b_user         uuid REFERENCES users(id),
  a_score        bigint,
  b_score        bigint,
  winner_id      uuid REFERENCES users(id),
  UNIQUE (tournament_id, round, slot)
);
CREATE TABLE disputes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id  uuid REFERENCES tournaments(id),
  session_id     uuid REFERENCES play_sessions(id),
  user_id        uuid NOT NULL REFERENCES users(id),
  reason         text NOT NULL,
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','rejected')),
  resolution     text,
  resolved_by    uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Quizzes: Creator Arena + Live Game Shows ─────────────
CREATE TABLE quizzes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id),
  creator_id    uuid NOT NULL REFERENCES users(id),
  title         text NOT NULL,
  description   text NOT NULL DEFAULT '',
  category      text NOT NULL DEFAULT 'general',
  language      text NOT NULL DEFAULT 'en',
  age_rating    text NOT NULL DEFAULT 'E',
  kind          text NOT NULL DEFAULT 'quiz' CHECK (kind IN ('quiz','poll','puzzle')),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved','rejected')),
  ai_generated  boolean NOT NULL DEFAULT false,
  review_notes  text,
  play_count    int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE quiz_questions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id        uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  position       int NOT NULL,
  prompt         text NOT NULL,
  choices        jsonb NOT NULL,          -- ["A","B","C","D"]
  correct_index  int,                     -- NULL for polls
  explanation    text,
  time_limit_s   int NOT NULL DEFAULT 20,
  UNIQUE (quiz_id, position)
);
CREATE TABLE quiz_attempts (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id      uuid NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  correct      int NOT NULL,
  total        int NOT NULL,
  score        int NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE live_shows (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES tenants(id),
  title                text NOT NULL,
  description          text NOT NULL DEFAULT '',
  host_id              uuid NOT NULL REFERENCES users(id),
  quiz_id              uuid NOT NULL REFERENCES quizzes(id),
  ai_host              boolean NOT NULL DEFAULT false,
  scheduled_at         timestamptz NOT NULL,
  status               text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','live','ended','cancelled')),
  current_position     int,
  question_opened_at   timestamptz,
  sponsor_campaign_id  uuid,
  created_at           timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE live_show_registrations (
  show_id     uuid NOT NULL REFERENCES live_shows(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (show_id, user_id)
);
CREATE TABLE live_show_answers (
  show_id      uuid NOT NULL REFERENCES live_shows(id) ON DELETE CASCADE,
  question_id  uuid NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  choice       int NOT NULL,
  correct      boolean,
  points       int NOT NULL DEFAULT 0,
  answered_ms  int NOT NULL,
  PRIMARY KEY (show_id, question_id, user_id)
);

-- ───────────── Seasonal events ─────────────
CREATE TABLE seasonal_events (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            uuid NOT NULL REFERENCES tenants(id),
  slug                 text NOT NULL,
  title                text NOT NULL,
  theme                jsonb NOT NULL DEFAULT '{}'::jsonb,
  description          text NOT NULL DEFAULT '',
  game_ids             uuid[] NOT NULL DEFAULT '{}',
  badge_code           text REFERENCES badges(code),
  starts_at            timestamptz NOT NULL,
  ends_at              timestamptz NOT NULL,
  sponsor_campaign_id  uuid,
  UNIQUE (tenant_id, slug)
);

-- ───────────── Business: campaigns & ads ─────────────
CREATE TABLE campaigns (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants(id),
  org_id         uuid NOT NULL REFERENCES organizations(id),
  name           text NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('branded_game','sponsored_tournament','sponsored_show','sponsored_challenge','quiz_campaign','seasonal_sponsorship','display_ads')),
  status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_review','scheduled','active','paused','completed','rejected')),
  budget_cents   bigint NOT NULL DEFAULT 0,
  spent_cents    bigint NOT NULL DEFAULT 0,
  currency       text NOT NULL DEFAULT 'USD',
  starts_at      timestamptz,
  ends_at        timestamptz,
  branding       jsonb NOT NULL DEFAULT '{}'::jsonb,
  game_id        uuid REFERENCES games(id),
  quiz_id        uuid REFERENCES quizzes(id),
  landing_url    text,
  consent_text   text,         -- shown before collecting any lead data
  lead_fields    text[] NOT NULL DEFAULT '{}',
  review_notes   text,
  created_by     uuid NOT NULL REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE campaign_leads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  uuid NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  fields       jsonb NOT NULL,
  consent_text text NOT NULL,
  consented_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz
);

CREATE TABLE ad_placements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id),
  slot        text NOT NULL,      -- home_banner, pregame_video, rewarded, sidebar
  kind        text NOT NULL CHECK (kind IN ('display','video','rewarded','sponsored_placement')),
  provider    text NOT NULL DEFAULT 'house',
  config      jsonb NOT NULL DEFAULT '{}'::jsonb,
  campaign_id uuid REFERENCES campaigns(id),
  enabled     boolean NOT NULL DEFAULT true,
  frequency_cap_per_hour int NOT NULL DEFAULT 4,
  UNIQUE (tenant_id, slot)
);

-- ───────────── Commerce: plans, subscriptions, payments ─────────────
CREATE TABLE plans (
  code         text PRIMARY KEY,
  name         text NOT NULL,
  audience     text NOT NULL CHECK (audience IN ('player','business','enterprise')),
  interval     text NOT NULL CHECK (interval IN ('month','year','custom','none')),
  features     jsonb NOT NULL DEFAULT '[]'::jsonb,
  active       boolean NOT NULL DEFAULT true,
  sort         int NOT NULL DEFAULT 0
);
CREATE TABLE plan_prices (
  plan_code     text NOT NULL REFERENCES plans(code),
  currency      text NOT NULL,
  amount_minor  bigint NOT NULL,
  PRIMARY KEY (plan_code, currency)
);
CREATE TABLE subscriptions (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid REFERENCES users(id),
  org_id               uuid REFERENCES organizations(id),
  plan_code            text NOT NULL REFERENCES plans(code),
  currency             text NOT NULL,
  amount_minor         bigint NOT NULL,
  provider             text NOT NULL,
  provider_ref         text,
  status               text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','past_due','cancelled','expired')),
  current_period_end   timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (user_id IS NOT NULL OR org_id IS NOT NULL)
);
CREATE TABLE payments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id  uuid REFERENCES subscriptions(id),
  user_id          uuid REFERENCES users(id),
  org_id           uuid REFERENCES organizations(id),
  purpose          text NOT NULL,        -- subscription, store_item, invoice, campaign
  purpose_ref      text,
  amount_minor     bigint NOT NULL,
  currency         text NOT NULL,
  provider         text NOT NULL,
  provider_ref     text UNIQUE,
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','failed','refunded','partially_refunded')),
  refunded_minor   bigint NOT NULL DEFAULT 0,
  checkout_url     text,
  raw_event        jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE invoices (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number       text UNIQUE NOT NULL,
  org_id       uuid NOT NULL REFERENCES organizations(id),
  currency     text NOT NULL,
  lines        jsonb NOT NULL,
  total_minor  bigint NOT NULL,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('draft','open','paid','void')),
  due_at       timestamptz NOT NULL,
  paid_at      timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- Cosmetic store (no pay-to-win: items are cosmetic only)
CREATE TABLE store_items (
  code          text PRIMARY KEY,
  name          text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('avatar','frame','theme','title','emote')),
  asset         jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_minor   bigint,          -- NULL = not purchasable with money
  currency      text,
  unlock_level  int,             -- earnable through play
  premium_only  boolean NOT NULL DEFAULT false,
  seasonal_event text,
  active        boolean NOT NULL DEFAULT true
);
CREATE TABLE user_items (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_code    text NOT NULL REFERENCES store_items(code),
  source       text NOT NULL CHECK (source IN ('purchase','level','badge','event','premium','grant')),
  equipped     boolean NOT NULL DEFAULT false,
  acquired_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, item_code)
);

-- Developer revenue share
CREATE TABLE revenue_ledger (
  id              bigserial PRIMARY KEY,
  org_id          uuid NOT NULL REFERENCES organizations(id),
  game_id         uuid REFERENCES games(id),
  period          text NOT NULL,         -- YYYY-MM
  source          text NOT NULL CHECK (source IN ('ads','subscription_pool','license','campaign')),
  gross_minor     bigint NOT NULL,
  share_pct       numeric(5,2) NOT NULL,
  developer_minor bigint NOT NULL,
  currency        text NOT NULL DEFAULT 'USD',
  status          text NOT NULL DEFAULT 'accrued' CHECK (status IN ('accrued','approved','paid')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, game_id, period, source)
);
CREATE TABLE licensing_agreements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organizations(id),
  game_id       uuid REFERENCES games(id),
  kind          text NOT NULL CHECK (kind IN ('revenue_share','flat_license','exclusive','non_exclusive')),
  terms         jsonb NOT NULL DEFAULT '{}'::jsonb,
  document_url  text,
  starts_at     date NOT NULL,
  ends_at       date,
  status        text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','signed','expired','terminated')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ───────────── AI ─────────────
CREATE TABLE ai_generations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES users(id),
  kind        text NOT NULL,      -- trivia, host_line, recommendation, moderation
  input       jsonb NOT NULL,
  output      jsonb,
  provider    text NOT NULL,
  status      text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','approved','rejected','auto_approved','failed')),
  safety      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Analytics, audit, config ─────────────
CREATE TABLE analytics_events (
  id          bigserial PRIMARY KEY,
  ts          timestamptz NOT NULL DEFAULT now(),
  tenant_id   uuid,
  user_id     uuid,
  anon_id     text,
  name        text NOT NULL,
  game_id     uuid,
  campaign_id uuid,
  props       jsonb NOT NULL DEFAULT '{}'::jsonb,
  country     text,
  device      text
);
CREATE INDEX analytics_name_ts_idx ON analytics_events (name, ts DESC);
CREATE INDEX analytics_ts_idx ON analytics_events (ts DESC);

CREATE TABLE audit_logs (
  id           bigserial PRIMARY KEY,
  ts           timestamptz NOT NULL DEFAULT now(),
  actor_id     uuid,
  action       text NOT NULL,
  target_type  text,
  target_id    text,
  meta         jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip           text
);
CREATE INDEX audit_ts_idx ON audit_logs (ts DESC);

CREATE TABLE system_settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE support_tickets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES users(id),
  email       citext,
  subject     text NOT NULL,
  body        text NOT NULL,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','resolved')),
  assignee_id uuid REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
