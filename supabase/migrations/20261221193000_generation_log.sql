-- Persistent log of automatic/editorial day generation outcomes.
-- Vercel Hobby runtime logs expire after ~1 hour; this table keeps evidence.
-- Until this migration is applied in Supabase, the generate route appends
-- entries (capped at 60) to site_settings.seasonal_artwork_config.generationLog.
-- Cron schedules are UTC in vercel.json: "5 0 * * *" = 01:05 CET (02:05 CEST),
-- "5 8 * * *" = 09:05 CET (10:05 CEST), i.e. after the Gemini free-tier
-- daily quota reset (midnight Pacific = 09:00 CET / 09:00 CEST approx.).
create table if not exists public.generation_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  data date,
  source text not null check (source in ('cron', 'editor')),
  outcome text not null check (outcome in ('success', 'failure', 'skipped')),
  model text,
  error text,
  duration_ms integer
);

alter table public.generation_log enable row level security;
-- No public policies: only the service role (used by /api/generate) writes/reads.
