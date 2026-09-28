import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { applyEditorialContentOverrides, sanitizeEditorialContentOverrides } from '@/lib/editorial-content';
import { hasDailyTrace, isValidIsoDate, sanitizeManualDayContent } from '@/lib/manual-day';
import { searchDailyTraceCandidates } from '@/lib/server/daily-trace';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DatiTaccuino } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function emptyDay(dataIso: string) {
  return sanitizeManualDayContent({
    data: dataIso,
    autore_giorno: '',
    breve_descrizione: '',
    avvenimenti: [],
    parola_giorno: {},
    traccia_giorno: null,
  });
}

export async function GET(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });

  const requestUrl = new URL(request.url);
  const dataIso = requestUrl.searchParams.get('data')?.trim() ?? '';
  const includeApproved = requestUrl.searchParams.get('includeApproved') === '1';
  if (!isValidIsoDate(dataIso)) return new Response('Data non valida.', { status: 400 });

  const supabase = createAdminClient();
  const { data: row, error } = await supabase
    .from('contenuti_giornalieri')
    .select('data, autore_giorno, breve_descrizione, avvenimenti, parola_giorno, traccia_giorno')
    .eq('data', dataIso)
    .maybeSingle();
  if (error) return new Response('Impossibile leggere il contesto della giornata.', { status: 500 });

  const overrides = row
    ? await supabase.from('editorial_content_overrides').select('overrides').eq('data', dataIso).maybeSingle()
    : { data: null, error: null };
  if (overrides.error) return new Response('Impossibile leggere gli override della giornata.', { status: 500 });

  const baseContent = sanitizeManualDayContent(row ?? emptyDay(dataIso));
  const effectiveContent = applyEditorialContentOverrides(
    baseContent as DatiTaccuino,
    sanitizeEditorialContentOverrides(overrides.data?.overrides),
  );
  if (hasDailyTrace(effectiveContent.traccia_giorno) && !includeApproved) {
    return NextResponse.json({ candidates: [], approved: true, providers: { gallica: 'not-searched', europeana: 'not-configured', commons: 'not-searched' } });
  }

  const result = await searchDailyTraceCandidates({
    dateIso: dataIso,
    author: effectiveContent.autore_giorno,
    events: effectiveContent.avvenimenti,
    theme: effectiveContent.parola_giorno.parola,
  });
  return NextResponse.json({ ...result, approved: false });
}
