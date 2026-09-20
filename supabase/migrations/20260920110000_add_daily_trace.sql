alter table if exists public.contenuti_giornalieri
  add column if not exists traccia_giorno jsonb;
