alter table if exists public.contenuti_giornalieri
  add column if not exists annotation_mode text not null default 'off',
  add column if not exists annotations jsonb not null default '{"auto": [], "manual": []}'::jsonb;

alter table if exists public.contenuti_giornalieri
  drop constraint if exists contenuti_giornalieri_annotation_mode_check;

alter table if exists public.contenuti_giornalieri
  add constraint contenuti_giornalieri_annotation_mode_check
  check (annotation_mode in ('off', 'auto', 'manual'));
