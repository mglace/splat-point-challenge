# Setup & Deployment

This repo is a full scaffold: schema, parser, email templates, the submit@
ingestion function, the digest/wrap-up cron functions, and the Next.js web
app are all implemented and tested. Nothing has been deployed anywhere —
there's no live Supabase project, Mailgun account, or Vercel deployment
behind this. This doc is what's needed to turn the scaffold into a running
product.

## 1. Domain

Every template, link, and DNS record below assumes a placeholder,
`splats.example.com`, read from the `APP_DOMAIN` env var (`.env.example`).
Once a real domain is registered:

- Set `APP_DOMAIN` (Vercel) and the `APP_DOMAIN` Edge Function secret
  (Supabase) to the real value.
- Point `splats.{domain}` at Vercel (web) and configure Mailgun's inbound
  route for `submit@splats.{domain}` (below) — same hostname serves both.

## 2. Supabase

1. Create a project, then run the migrations in `supabase/migrations/` in
   order (via `supabase db push` or the SQL editor). They create the full
   schema plus the `get_standings` / `competitions_for_workout` functions
   that are the single source of truth for scoring.
2. Deploy the three Edge Functions: `submit-email`, `daily-digest`,
   `window-wrapup` (`supabase functions deploy <name>`). They share code via
   `supabase/functions/_shared/` and `supabase/functions/import_map.json`.
3. Set function secrets (`supabase secrets set KEY=value`):
   `APP_DOMAIN`, `MAILGUN_API_KEY`, `MAILGUN_DOMAIN`, `MAILGUN_SENDER`,
   `MAILGUN_WEBHOOK_SIGNING_KEY`, `PHYSICAL_MAILING_ADDRESS`.
   (`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are auto-injected — don't
   set those yourself.)
4. Set up the cron schedules: `supabase/migrations/20260717000002_cron_schedules.sql`
   schedules `daily-digest` and `window-wrapup` every 5 minutes via
   pg_cron + pg_net, but needs two **Vault** secrets created once from the
   SQL editor after deploying (these are a different store than the
   `supabase secrets` above, and must never be committed):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<service-role-key>', 'service_role_key');
   ```
5. `submit-email` has `verify_jwt = false` (Mailgun can't produce a
   Supabase JWT; the function verifies Mailgun's own webhook signature
   instead). `daily-digest` and `window-wrapup` keep the default
   `verify_jwt = true` so only pg_cron's service-role Bearer token can
   invoke them.

## 3. Mailgun

1. Add and verify the sending domain (`splats.{domain}`): TXT records for
   SPF and DKIM, plus a DMARC record — required before any real send and
   before the inbound route will accept mail addressed to that domain.
2. Create an inbound Route: match recipient `submit@splats.{domain}`,
   action "forward to a URL" → the deployed `submit-email` function URL
   (`https://<project-ref>.supabase.co/functions/v1/submit-email`).
   Mailgun POSTs as `multipart/form-data` with a `body-mime` field (the raw
   RFC822 message) — that's what `parseInboundEmail` expects.
3. Copy the account's webhook signing key into
   `MAILGUN_WEBHOOK_SIGNING_KEY` (step 2.3 above) — every inbound POST is
   verified against it before anything is written to the database.
4. Set `MAILGUN_SENDER` to a verified from-address on the domain (e.g.
   `Splat Points <noreply@splats.{domain}>`).

## 4. Vercel (or any Next.js host)

Set the env vars from `.env.example`
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `APP_DOMAIN`, `MAILGUN_*`,
`PHYSICAL_MAILING_ADDRESS`) and deploy. `npm run build` has been verified
to compile cleanly (Turbopack, Next 16 / React 19).

## 5. Running the test suite

```
npm install
npm test        # vitest — parser, templates, windows, mailgun, qr, slug
npm run typecheck
npm run build
```

The parser is tested against **synthetic fixtures** (`tests/fixtures/*.eml`)
built to match Gmail/Apple Mail/Outlook's real forwarding quirks (quote
prefixes, forward banners, header blocks), not captured real OTF emails —
this environment had no access to real inbound samples or live Mailgun/
Supabase credentials. Before relying on this in production, forward a
handful of real OTF workout emails from each client through the deployed
function and confirm they parse; patch `supabase/functions/_shared/extract.ts`
for any real-world format this didn't anticipate.

`supabase/functions/**` (Deno) is excluded from the repo's `tsc` project
and from Deno's own type checker — no Deno CLI was available in this
environment to run `deno check` or `supabase functions serve` locally. The
business logic in `_shared/` (parsing, templates, windows, fingerprinting,
Mailgun client) is fully covered by the Node/vitest suite since it's
runtime-agnostic by design; the three `index.ts` handlers are thin
orchestration over that logic and were manually reviewed plus spot-checked
with an ad hoc strict `tsc` pass, but have not run inside an actual Deno
runtime.

## Known gaps / deliberate scope decisions

- **Raw email retention**: the data model has `workouts.raw_email_ref`
  (PRD: "purged after 30 days for privacy"). This scaffold stores Mailgun's
  provider message ID there, not the actual raw MIME body — there's no
  Supabase Storage upload, so there's nothing to purge. If parse-failure
  debugging at scale later requires inspecting real raw bodies, add a
  `raw-emails` Storage bucket, upload on ingest, and a small purge cron
  keyed off `workouts.created_at`.
- **First-time organizer bootstrap**: the PRD's `/create-competition` is
  "authenticated via magic link" with no other entry point, which leaves no
  way for someone who has never forwarded a workout to ever get one. Added
  a minimal "email me a link" form on `/create-competition` for that case
  (`requestCreateCompetitionLinkAction`) — not one of the PRD's 9 catalogued
  templates, just enough to make the product bootstrappable end to end.
- **Standings realtime**: workouts are a global log, not competition-scoped,
  so there's no cheap server-side filter to subscribe on per competition.
  The standings page subscribes broadly to `workouts` INSERTs and triggers a
  full page refresh — fine at the stated scale (NFR: ≤200 members/
  competition) but not a targeted push.
- **"Closed window" scoring**: standings are always derived fresh from
  timestamp bounds (D6), so a late-arriving in-window workout is still
  mathematically included in any future standings query even after the
  wrap-up email announced a "final" total. The confirmation email's
  "already closed" note is read as a communication courtesy (the *email*
  won't be resent), not a promise that the number is frozen — freezing it
  would require a stored-totals mechanism the PRD explicitly rules out.
- Next.js 14.2.x had unpatched CVEs at the time of writing; this scaffold
  is on Next 16 / React 19 instead (started fresh, no reason to inherit
  last year's major). One remaining `npm audit` advisory is Next's own
  internally-bundled `postcss` copy, present across every published Next
  version per the advisory's own range — nothing actionable on our end.
