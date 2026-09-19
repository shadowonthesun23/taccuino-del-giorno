alter table if exists public.site_settings
  add column if not exists generation_automation_enabled boolean not null default true;

alter table if exists public.contenuti_giornalieri
  add column if not exists generation_mode text not null default 'automatic';

do $$
begin
  if to_regclass('public.contenuti_giornalieri') is not null and not exists (
    select 1
    from pg_constraint
    where conname = 'contenuti_giornalieri_generation_mode_check'
      and conrelid = to_regclass('public.contenuti_giornalieri')
  ) then
    alter table public.contenuti_giornalieri
      add constraint contenuti_giornalieri_generation_mode_check
      check (generation_mode in ('automatic', 'manual'));
  end if;
end
$$;
