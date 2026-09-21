alter table if exists public.site_settings
  add column if not exists seasonal_artwork_config jsonb not null default '{}'::jsonb;

do $$
begin
  if to_regclass('public.site_settings') is not null and not exists (
    select 1
    from pg_constraint
    where conname = 'site_settings_seasonal_artwork_config_object'
      and conrelid = to_regclass('public.site_settings')
  ) then
    alter table public.site_settings
      add constraint site_settings_seasonal_artwork_config_object
      check (jsonb_typeof(seasonal_artwork_config) = 'object');
  end if;
end
$$;
