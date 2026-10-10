-- A single read-only statement gives the backup one MVCC snapshot across both
-- persisted data sources. Actor UUIDs and Storage objects are intentionally omitted.
create or replace function public.get_day_atlas_seasonal_artwork_backup_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'configRowFound', exists (
      select 1 from public.site_settings where id = 'global'
    ),
    'seasonalArtworkConfig', (
      select settings.seasonal_artwork_config
      from public.site_settings as settings
      where settings.id = 'global'
    ),
    'snapshotAt', transaction_timestamp(),
    'curatorialCount', (
      select count(*)::integer from public.museum_curatorial_details
    ),
    'curatorialRecords', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', detail.id,
          'artworkId', detail.artwork_id,
          'title', detail.title,
          'note', detail.note,
          'evidenceType', detail.evidence_type,
          'sources', detail.sources,
          'focus', detail.focus,
          'irisRadii', detail.iris_radii,
          'referenceImage', detail.reference_image,
          'translations', detail.translations,
          'status', detail.status,
          'isPrimary', detail.is_primary,
          'origin', detail.origin,
          'contentClass', detail.content_class,
          'createdAt', detail.created_at,
          'updatedAt', detail.updated_at
        ) order by detail.updated_at desc, detail.id
      )
      from public.museum_curatorial_details as detail
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_day_atlas_seasonal_artwork_backup_snapshot() from public, anon, authenticated;
grant execute on function public.get_day_atlas_seasonal_artwork_backup_snapshot() to service_role;

-- The Editor authorizes before calling this service-role-only RPC. The table
-- lock prevents a curator write from changing the verified count mid-removal.
create or replace function public.remove_seasonal_uploaded_artwork(
  p_artwork_id text,
  p_expected_detail_count integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_config jsonb;
  v_artwork jsonb;
  v_period_group record;
  v_periods jsonb;
  v_next_periods jsonb;
  v_next_period_list jsonb;
  v_current_detail_count integer;
  v_deleted_detail_count integer;
begin
  if p_artwork_id is null or p_artwork_id !~ '^seasonal-[a-z0-9][a-z0-9-]{2,127}$'
    or p_expected_detail_count is null or p_expected_detail_count < 0 then
    raise exception 'Invalid seasonal artwork removal request';
  end if;

  select settings.seasonal_artwork_config
    into v_config
    from public.site_settings as settings
    where settings.id = 'global'
    for update;

  if not found then
    raise exception 'Seasonal artwork settings are unavailable';
  end if;

  v_artwork := v_config -> 'artworks' -> p_artwork_id;
  if jsonb_typeof(v_artwork) is distinct from 'object'
    or jsonb_typeof(v_artwork -> 'season') is distinct from 'string'
    or jsonb_typeof(v_artwork -> 'storagePath') is distinct from 'string' then
    return jsonb_build_object('ok', false, 'reason', 'artwork_not_found');
  end if;

  lock table public.museum_curatorial_details in share row exclusive mode;

  select count(*)::integer
    into v_current_detail_count
    from public.museum_curatorial_details as detail
    where detail.artwork_id = p_artwork_id;

  if v_current_detail_count <> p_expected_detail_count then
    return jsonb_build_object(
      'ok', false,
      'reason', 'detail_count_changed',
      'currentDetailCount', v_current_detail_count
    );
  end if;

  v_periods := case
    when jsonb_typeof(v_config -> 'periods') = 'object' then v_config -> 'periods'
    else '{}'::jsonb
  end;
  v_next_periods := v_periods;

  for v_period_group in
    select entry.key, entry.value
    from jsonb_each(v_periods) as entry(key, value)
  loop
    if jsonb_typeof(v_period_group.value) <> 'array' then
      continue;
    end if;

    select coalesce(jsonb_agg(
      case
        when jsonb_typeof(period.value -> 'artworkIds') = 'array' then jsonb_set(
          period.value,
          '{artworkIds}',
          coalesce((
            select jsonb_agg(artwork.value order by artwork.ordinality)
            from jsonb_array_elements(period.value -> 'artworkIds') with ordinality as artwork(value, ordinality)
            where artwork.value <> to_jsonb(p_artwork_id)
          ), '[]'::jsonb),
          false
        )
        else period.value
      end order by period.ordinality
    ), '[]'::jsonb)
      into v_next_period_list
      from jsonb_array_elements(v_period_group.value) with ordinality as period(value, ordinality);

    v_next_periods := jsonb_set(v_next_periods, array[v_period_group.key], v_next_period_list, false);
  end loop;

  v_config := jsonb_set(
    v_config,
    '{artworks}',
    coalesce(v_config -> 'artworks', '{}'::jsonb) - p_artwork_id,
    true
  );
  v_config := jsonb_set(v_config, '{periods}', v_next_periods, true);

  update public.site_settings
    set seasonal_artwork_config = v_config
    where id = 'global';

  delete from public.museum_curatorial_details as detail
    where detail.artwork_id = p_artwork_id;
  get diagnostics v_deleted_detail_count = row_count;

  return jsonb_build_object(
    'ok', true,
    'removedCuratorialCount', v_deleted_detail_count,
    'config', v_config
  );
end;
$$;

revoke all on function public.remove_seasonal_uploaded_artwork(text, integer) from public, anon, authenticated;
grant execute on function public.remove_seasonal_uploaded_artwork(text, integer) to service_role;
grant delete on table public.museum_curatorial_details to service_role;
