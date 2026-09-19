import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import {
  applyEditorialContentOverrides,
  sanitizeEditorialContentOverrides,
} from '@/lib/editorial-content';
import {
  buildManualDayUpdate,
  createManualDaySkeleton,
  isValidIsoDate,
  MANUAL_DAY_SELECT_FIELDS,
  sanitizeManualDayContent,
} from '@/lib/manual-day';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DatiTaccuino } from '@/lib/types';

type ManualDayPayload = {
  data?: unknown;
  content?: unknown;
};

async function requireEditor(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  return authorization;
}

function getPayloadDate(payload: ManualDayPayload): string {
  return typeof payload.data === 'string' ? payload.data.trim() : '';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function manualDayResponse(value: unknown) {
  const row = asRecord(value);
  return NextResponse.json({
    data: row.data,
    data_odierna: row.data_odierna,
    generation_mode: row.generation_mode,
    content: sanitizeManualDayContent(row),
  });
}

function materializeEffectiveContent(row: unknown, overrides: unknown) {
  return sanitizeManualDayContent(
    applyEditorialContentOverrides(
      row as DatiTaccuino,
      sanitizeEditorialContentOverrides(overrides),
    ),
  );
}

export async function GET(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const dataIso = new URL(request.url).searchParams.get('data')?.trim() ?? '';
  if (!isValidIsoDate(dataIso)) return new Response('Data non valida.', { status: 400 });

  const { data, error } = await createAdminClient()
    .from('contenuti_giornalieri')
    .select(MANUAL_DAY_SELECT_FIELDS)
    .eq('data', dataIso)
    .maybeSingle();

  if (error) return new Response('Impossibile leggere la giornata manuale.', { status: 500 });
  if (!data) return new Response('Giornata non trovata.', { status: 404 });
  return manualDayResponse(data);
}

export async function POST(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null) as ManualDayPayload | null;
  const dataIso = payload ? getPayloadDate(payload) : '';
  if (!isValidIsoDate(dataIso)) return new Response('Data non valida.', { status: 400 });

  const supabase = createAdminClient();
  const existing = await supabase
    .from('contenuti_giornalieri')
    .select(MANUAL_DAY_SELECT_FIELDS)
    .eq('data', dataIso)
    .maybeSingle();

  if (existing.error) return new Response('Impossibile verificare la giornata.', { status: 500 });

  if (existing.data) {
    const overrides = await supabase
      .from('editorial_content_overrides')
      .select('overrides')
      .eq('data', dataIso)
      .maybeSingle();

    if (overrides.error) {
      return new Response('Impossibile leggere gli override editoriali della giornata.', { status: 500 });
    }

    const effectiveContent = materializeEffectiveContent(existing.data, overrides.data?.overrides);
    const result = await supabase
      .from('contenuti_giornalieri')
      .update(buildManualDayUpdate(dataIso, effectiveContent))
      .eq('data', dataIso)
      .select(MANUAL_DAY_SELECT_FIELDS)
      .single();

    if (result.error || !result.data) {
      return new Response('Impossibile proteggere la giornata manuale.', { status: 500 });
    }

    return manualDayResponse(result.data);
  }

  let result = await supabase
    .from('contenuti_giornalieri')
    .insert(createManualDaySkeleton(dataIso))
    .select(MANUAL_DAY_SELECT_FIELDS)
    .single();

  if (result.error?.code === '23505') {
    const [racedDay, overrides] = await Promise.all([
      supabase
        .from('contenuti_giornalieri')
        .select(MANUAL_DAY_SELECT_FIELDS)
        .eq('data', dataIso)
        .single(),
      supabase
        .from('editorial_content_overrides')
        .select('overrides')
        .eq('data', dataIso)
        .maybeSingle(),
    ]);

    if (racedDay.error || !racedDay.data || overrides.error) {
      return new Response('Impossibile recuperare la giornata creata nel frattempo.', { status: 500 });
    }

    const effectiveContent = materializeEffectiveContent(racedDay.data, overrides.data?.overrides);
    result = await supabase
      .from('contenuti_giornalieri')
      .update(buildManualDayUpdate(dataIso, effectiveContent))
      .eq('data', dataIso)
      .select(MANUAL_DAY_SELECT_FIELDS)
      .single();
  }

  if (result.error || !result.data) {
    return new Response('Impossibile creare o proteggere la giornata manuale.', { status: 500 });
  }

  return manualDayResponse(result.data);
}

export async function PUT(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null) as ManualDayPayload | null;
  const dataIso = payload ? getPayloadDate(payload) : '';
  if (!isValidIsoDate(dataIso) || !payload || !('content' in payload)) {
    return new Response('Payload non valido.', { status: 400 });
  }

  const supabase = createAdminClient();
  const current = await supabase
    .from('contenuti_giornalieri')
    .select('keyword_arte_en')
    .eq('data', dataIso)
    .eq('generation_mode', 'manual')
    .maybeSingle();

  if (current.error) return new Response('Impossibile leggere la keyword dell’opera.', { status: 500 });
  if (!current.data) {
    return new Response('Giornata non manuale. Proteggila prima di salvare.', { status: 409 });
  }

  const update = buildManualDayUpdate(dataIso, payload.content, current.data.keyword_arte_en);
  const { data, error } = await supabase
    .from('contenuti_giornalieri')
    .update(update)
    .eq('data', dataIso)
    .eq('generation_mode', 'manual')
    .select(MANUAL_DAY_SELECT_FIELDS)
    .maybeSingle();

  if (error) return new Response('Impossibile salvare la giornata manuale.', { status: 500 });
  if (!data) {
    return new Response('Giornata non manuale. Proteggila prima di salvare.', { status: 409 });
  }

  return manualDayResponse(data);
}
