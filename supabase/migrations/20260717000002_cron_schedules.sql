-- Schedules the daily-digest and window-wrapup Edge Functions via pg_cron +
-- pg_net (PRD Part 10, Phase 3). Both functions are cheap/idempotent no-ops
-- when nothing is due, so a tight 5-minute cadence is fine (see NFR:
-- "digests within 5 min of schedule").
--
-- SETUP REQUIRED before these jobs will actually reach the functions:
-- run once, after deploying, from the SQL editor (never commit real values):
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<service-role-key>', 'service_role_key');
-- (Vault secrets, not `supabase secrets set` — those are for the Edge
-- Function runtime's own env vars, a separate store from this DB-side vault.)

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'daily-digest-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/daily-digest',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

select cron.schedule(
  'window-wrapup-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/window-wrapup',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);
