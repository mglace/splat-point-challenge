# Splat Points Leaderboard

Friendly Orangetheory competition tracking for friend groups. Athletes
forward workout summary emails to `submit@{APP_DOMAIN}`; everything else —
creating a competition, joining one, settings, standings — happens on the
web.

- **Product spec**: see the original PRD handoff for the full model
  (workout log + time-windowed competition views), decisions (D1–D12), and
  acceptance criteria.
- **Setup / deployment**: [`docs/SETUP.md`](docs/SETUP.md) — what's
  implemented, what's not deployed, and what to do about it.

## Layout

```
app/                    Next.js App Router (dashboard, create/join, standings, server actions)
lib/                    Next.js-side helpers (auth, env, Supabase clients) — thin wrappers
                         over the shared logic below so both runtimes use one implementation
supabase/migrations/    Postgres schema + get_standings()/competitions_for_workout() functions
supabase/functions/     Deno Edge Functions: submit-email, daily-digest, window-wrapup
supabase/functions/_shared/  Runtime-agnostic core logic (parser, templates, windows, Mailgun
                             client, fingerprinting) — imported by both the Edge Functions
                             and, via lib/, the Next.js app; also what tests/ exercises directly
tests/                   Vitest suite for everything in _shared/ plus lib/qr, lib/slug
```

## Quick start

```
npm install
npm test
npm run typecheck
npm run build
```

Nothing is deployed — see `docs/SETUP.md` for wiring up real Supabase,
Mailgun, and hosting.
