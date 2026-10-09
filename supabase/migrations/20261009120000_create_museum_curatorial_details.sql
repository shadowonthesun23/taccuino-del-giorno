create table if not exists public.museum_curatorial_details (
  id uuid primary key,
  artwork_id text not null check (artwork_id ~ '^[a-z0-9][a-z0-9-]{2,127}$'),
  title text not null check (char_length(btrim(title)) between 1 and 180),
  note text not null check (char_length(btrim(note)) between 1 and 6000),
  evidence_type text not null check (evidence_type in ('documented', 'visual')),
  sources jsonb not null check (
    case when jsonb_typeof(sources) = 'array'
      then jsonb_array_length(sources) between 1 and 12
      else false end
  ),
  focus jsonb not null check (
    case when jsonb_typeof(focus) = 'object'
      and jsonb_typeof(focus -> 'focusX') = 'number'
      and jsonb_typeof(focus -> 'focusY') = 'number'
      and jsonb_typeof(focus -> 'radiusX') = 'number'
      and jsonb_typeof(focus -> 'radiusY') = 'number'
      then (focus ->> 'focusX')::numeric between 0 and 1
        and (focus ->> 'focusY')::numeric between 0 and 1
        and (focus ->> 'radiusX')::numeric > 0 and (focus ->> 'radiusX')::numeric <= 0.5
        and (focus ->> 'radiusY')::numeric > 0 and (focus ->> 'radiusY')::numeric <= 0.5
      else false end
  ),
  iris_radii jsonb check (
    iris_radii is null or case when jsonb_typeof(iris_radii) = 'object'
      and jsonb_typeof(iris_radii -> 'radiusX') = 'number'
      and jsonb_typeof(iris_radii -> 'radiusY') = 'number'
      then (iris_radii ->> 'radiusX')::numeric > 0 and (iris_radii ->> 'radiusX')::numeric <= 0.5
        and (iris_radii ->> 'radiusY')::numeric > 0 and (iris_radii ->> 'radiusY')::numeric <= 0.5
        and (iris_radii ->> 'radiusX')::numeric <= (focus ->> 'radiusX')::numeric
        and (iris_radii ->> 'radiusY')::numeric <= (focus ->> 'radiusY')::numeric
      else false end
  ),
  translations jsonb not null default '{}'::jsonb check (jsonb_typeof(translations) = 'object'),
  reference_image jsonb not null check (
    case when jsonb_typeof(reference_image) = 'object'
      and jsonb_typeof(reference_image -> 'src') = 'string'
      and jsonb_typeof(reference_image -> 'width') = 'number'
      and jsonb_typeof(reference_image -> 'height') = 'number'
      then char_length(reference_image ->> 'src') between 1 and 2048
        and (reference_image ->> 'width')::integer between 1 and 100000
        and (reference_image ->> 'height')::integer between 1 and 100000
        and (not (reference_image ? 'sha256') or (
          jsonb_typeof(reference_image -> 'sha256') = 'string'
          and (reference_image ->> 'sha256') ~* '^[a-f0-9]{64}$'
        ))
      else false end
  ),
  status text not null default 'draft' check (status in ('draft', 'review', 'published', 'rejected')),
  is_primary boolean not null default true,
  origin text not null default 'manual' check (origin in ('manual', 'json', 'automated', 'legacy')),
  content_class text not null default 'documented' check (content_class in ('documented', 'descriptive', 'insufficient_sources')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint museum_curatorial_published_has_sources check (status <> 'published' or content_class <> 'insufficient_sources')
);

comment on table public.museum_curatorial_details is
  'Curatorial observations keyed by the existing seasonal artwork id; artwork_id intentionally has no duplicate artwork catalog table.';
comment on column public.museum_curatorial_details.reference_image is
  'Image URL and intrinsic pixel size used for focal measurements; optional sha256 identifies immutable image bytes when known.';

create index if not exists museum_curatorial_details_artwork_idx
  on public.museum_curatorial_details (artwork_id, updated_at desc);
create index if not exists museum_curatorial_details_status_idx
  on public.museum_curatorial_details (status, updated_at desc);
create unique index if not exists museum_curatorial_one_primary_active_per_artwork
  on public.museum_curatorial_details (artwork_id)
  where status = 'published' and is_primary;

alter table public.museum_curatorial_details enable row level security;
revoke all on table public.museum_curatorial_details from public, anon, authenticated;
grant select, insert, update on table public.museum_curatorial_details to service_role;

-- The editor calls this only after its existing user/session/origin checks.
-- One RPC call is one PostgreSQL transaction, including the temporary demotion
-- needed when a confirmed import transfers the primary detail for an artwork.
create or replace function public.import_museum_curatorial_details(p_rows jsonb, p_actor uuid)
returns setof public.museum_curatorial_details
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows) > 500 then
    raise exception 'Invalid curatorial detail batch';
  end if;

  update public.museum_curatorial_details as current_detail
    set status = 'draft', updated_at = now()
    where current_detail.id in (
      select submitted.id
      from jsonb_to_recordset(p_rows) as submitted(id uuid)
    );

  return query
    insert into public.museum_curatorial_details (
      id, artwork_id, title, note, evidence_type, sources, focus, iris_radii,
      translations, reference_image, status, is_primary, origin, content_class,
      created_by, updated_by, updated_at
    )
    select submitted.id, submitted.artwork_id, submitted.title, submitted.note,
      submitted.evidence_type, submitted.sources, submitted.focus, submitted.iris_radii,
      coalesce(submitted.translations, '{}'::jsonb), submitted.reference_image,
      submitted.status, submitted.is_primary, submitted.origin, submitted.content_class,
      p_actor, p_actor, now()
    from jsonb_to_recordset(p_rows) as submitted(
      id uuid, artwork_id text, title text, note text, evidence_type text,
      sources jsonb, focus jsonb, iris_radii jsonb, translations jsonb,
      reference_image jsonb, status text, is_primary boolean, origin text, content_class text
    )
    on conflict (id) do update set
      artwork_id = excluded.artwork_id,
      title = excluded.title,
      note = excluded.note,
      evidence_type = excluded.evidence_type,
      sources = excluded.sources,
      focus = excluded.focus,
      iris_radii = excluded.iris_radii,
      translations = excluded.translations,
      reference_image = excluded.reference_image,
      status = excluded.status,
      is_primary = excluded.is_primary,
      origin = excluded.origin,
      content_class = excluded.content_class,
      updated_by = excluded.updated_by,
      updated_at = now()
    returning *;
end;
$$;

revoke all on function public.import_museum_curatorial_details(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.import_museum_curatorial_details(jsonb, uuid) to service_role;
