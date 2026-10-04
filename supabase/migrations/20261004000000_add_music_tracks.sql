-- Optional daily listening moments. Legacy music recommendations remain untouched.
alter table public.contenuti_giornalieri
  add column if not exists music_tracks jsonb;

alter table public.contenuti_giornalieri
  add constraint contenuti_giornalieri_music_tracks_array
  check (music_tracks is null or case
    when jsonb_typeof(music_tracks) = 'array' then jsonb_array_length(music_tracks) <= 32
    else false end);

comment on column public.contenuti_giornalieri.music_tracks is
  'Ordered home audio moments. NULL uses the existing local jazz track; [] explicitly disables home music. No backfill required.';
