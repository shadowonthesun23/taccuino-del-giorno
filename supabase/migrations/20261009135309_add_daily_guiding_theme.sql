-- Apply before releasing application code that selects or saves tema_guida.
-- Version matches the migration applied through the Supabase connector.
-- Existing days remain untouched: no default and no backfill.
alter table public.contenuti_giornalieri
  add column if not exists tema_guida text;

comment on column public.contenuti_giornalieri.tema_guida is
  'Optional original editorial title, derived from the authentic daily quote and figure; not a quotation.';
