-- Splat Points Leaderboard: initial schema
-- See PRD Part 6 (Data Model) for field-by-field rationale.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- athletes: one row per unique email address. The global workout log lives
-- here regardless of how many competitions the athlete belongs to.
-- ---------------------------------------------------------------------------
create table athletes (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  email_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_athletes_email on athletes (email);

-- ---------------------------------------------------------------------------
-- competitions: a named group + schedule. Timezone is locked at creation
-- (D9) because it determines window boundaries deterministically.
-- ---------------------------------------------------------------------------
create table competitions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  organizer_email text not null,
  timezone text not null default 'America/New_York',
  schedule text not null check (schedule in ('weekly', 'fixed')),
  fixed_starts_at date,
  fixed_ends_at date,
  digest_time text, -- "HH:MM" local to `timezone`; null = digest off
  created_at timestamptz not null default now(),
  constraint fixed_dates_required_for_fixed_schedule check (
    schedule <> 'fixed' or (fixed_starts_at is not null and fixed_ends_at is not null)
  )
);

create index idx_competitions_slug on competitions (slug);
create index idx_competitions_organizer_email on competitions (organizer_email);

-- ---------------------------------------------------------------------------
-- competition_windows: one row per scoring window. Weekly competitions get
-- a new row every ISO week (Mon-Sun in competition tz); fixed competitions
-- get exactly one.
-- ---------------------------------------------------------------------------
create table competition_windows (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  label text not null,
  status text not null default 'upcoming' check (status in ('upcoming', 'active', 'closed')),
  wrapup_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_competition_windows_competition_id on competition_windows (competition_id);
create index idx_competition_windows_status on competition_windows (status);
create index idx_competition_windows_bounds on competition_windows (competition_id, starts_at, ends_at);

-- ---------------------------------------------------------------------------
-- memberships: an athlete's participation in a competition. Soft-deleted via
-- `active` on QUIT; the athlete's workout log is untouched (D6/D11).
-- ---------------------------------------------------------------------------
create table memberships (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions (id) on delete cascade,
  athlete_id uuid not null references athletes (id) on delete cascade,
  display_name text not null,
  digest_opt_out boolean not null default false,
  active boolean not null default true,
  joined_at timestamptz not null default now(),
  unique (competition_id, athlete_id)
);

create index idx_memberships_competition_id on memberships (competition_id);
create index idx_memberships_athlete_id on memberships (athlete_id);

-- ---------------------------------------------------------------------------
-- workouts: the global, append-only log. Never competition-scoped, never
-- editable (D11: no organizer or member can alter recorded workouts).
-- ---------------------------------------------------------------------------
create table workouts (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references athletes (id) on delete cascade,
  splats integer not null check (splats >= 0 and splats <= 45),
  workout_at timestamptz not null,
  email_fingerprint text not null,
  raw_email_ref text, -- purged after 30 days; see docs/PRIVACY.md
  created_at timestamptz not null default now(),
  unique (athlete_id, email_fingerprint)
);

create index idx_workouts_athlete_id on workouts (athlete_id);
create index idx_workouts_workout_at on workouts (workout_at);
create index idx_workouts_athlete_window on workouts (athlete_id, workout_at);

-- ---------------------------------------------------------------------------
-- magic_links: stateless, non-expiring dashboard auth (D4). Validation is a
-- straight token lookup; last_used_at is bookkeeping only.
-- ---------------------------------------------------------------------------
create table magic_links (
  id uuid primary key default gen_random_uuid(),
  athlete_email text not null,
  token text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index idx_magic_links_athlete_email on magic_links (athlete_email);
create index idx_magic_links_token on magic_links (token);

-- ---------------------------------------------------------------------------
-- email_verifications: required only for new athletes who join via the web
-- join form (existing/email-submitting athletes are auto-verified).
-- ---------------------------------------------------------------------------
create table email_verifications (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references athletes (id) on delete cascade,
  competition_id uuid not null references competitions (id) on delete cascade,
  verification_token text not null unique,
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_email_verifications_token on email_verifications (verification_token);
create index idx_email_verifications_athlete_id on email_verifications (athlete_id);

-- ---------------------------------------------------------------------------
-- digest_ledger: prevents the daily-digest cron from double-sending under
-- retries. One row per (competition_window, calendar date in competition tz).
-- ---------------------------------------------------------------------------
create table digest_ledger (
  id uuid primary key default gen_random_uuid(),
  competition_window_id uuid not null references competition_windows (id) on delete cascade,
  send_date date not null,
  sent_at timestamptz not null default now(),
  unique (competition_window_id, send_date)
);

-- ---------------------------------------------------------------------------
-- inbound_message_ledger: idempotency guard against Mailgun webhook retries,
-- keyed on the provider's message id (independent of workout fingerprinting,
-- which guards against duplicate *content* rather than duplicate *delivery*).
-- ---------------------------------------------------------------------------
create table inbound_message_ledger (
  id uuid primary key default gen_random_uuid(),
  provider_message_id text not null unique,
  processed_at timestamptz not null default now()
);
