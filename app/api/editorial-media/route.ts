import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import {
  sanitizeEditorialMediaCrops,
  sanitizeEditorialMediaOverrides,
  getStoredEditorialShareReveals,
  getStoredEditorialShareStyles,
  getStoredQuotePortraitConfig,
  serializeEditorialMediaCrops,
} from '@/lib/editorial-media';
import { sanitizeEditorialShareReveals } from '@/lib/share/reveal';
import { sanitizeEditorialShareStyles } from '@/lib/share/card-style';
import { sanitizeQuotePortraitConfig } from '@/lib/share/quote-portrait';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { prepareEditorialArchivePortrait } from '@/lib/archive-portrait-server';

type EditorialMediaPayload = {
  data?: unknown;
  overrides?: unknown;
  crops?: unknown;
  shareReveals?: unknown;
  shareStyles?: unknown;
  quotePortrait?: unknown;
};

const EDITORIAL_MEDIA_MUTATION_TIMEOUT_MS = 15_000;

function isRequestTimeout(error: unknown, signal: AbortSignal) {
  return signal.aborted || (
    error instanceof Error
    && (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}

function mutationErrorResponse(action: string, error: unknown, signal: AbortSignal) {
  console.error(`Errore ${action} immagini editoriali:`, error);

  if (isRequestTimeout(error, signal)) {
    return new Response('Supabase non ha risposto entro 15 secondi.', { status: 504 });
  }

  return new Response(error instanceof Error ? error.message : 'Errore Supabase non identificato.', { status: 500 });
}

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) {
    return new Response(authorization.message, { status: authorization.status });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    return new Response('Configurazione Supabase incompleta', { status: 500 });
  }

  let payload: EditorialMediaPayload;
  try {
    payload = await request.json() as EditorialMediaPayload;
  } catch {
    return new Response('Payload non valido', { status: 400 });
  }

  const dataIso = typeof payload.data === 'string' ? payload.data.trim() : '';
  if (!isValidIsoDate(dataIso)) {
    return new Response('Data non valida', { status: 400 });
  }

  const overrides = sanitizeEditorialMediaOverrides(payload.overrides);
  const crops = sanitizeEditorialMediaCrops(payload.crops);
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  // The client payload contains only public sections, never internal thumbnail metadata.
  const readSignal = AbortSignal.timeout(EDITORIAL_MEDIA_MUTATION_TIMEOUT_MS);
  let previousOverrides: Record<string, unknown> = {};
  let previousCrops: unknown;
  let author = '';
  try {
    const [{ data: previous, error }, { data: day, error: dayError }] = await Promise.all([
      supabase.from('editorial_media_overrides').select('overrides, crops').eq('data', dataIso).abortSignal(readSignal).maybeSingle(),
      supabase.from('contenuti_giornalieri').select('autore_giorno').eq('data', dataIso).abortSignal(readSignal).maybeSingle(),
    ]);
    if (error || dayError) throw error ?? dayError;
    previousOverrides = previous?.overrides ?? {};
    previousCrops = previous?.crops;
    author = day?.autore_giorno ?? '';
  } catch (error) {
    return mutationErrorResponse('lettura', error, readSignal);
  }
  const pendingOverrides = await prepareEditorialArchivePortrait(dataIso, author, supabase, overrides, previousOverrides);
  // Older clients may omit the new field; preserve their date's saved share configuration.
  const shareReveals = payload.shareReveals === undefined
    ? getStoredEditorialShareReveals(previousCrops) : sanitizeEditorialShareReveals(payload.shareReveals);
  const shareStyles = payload.shareStyles === undefined
    ? getStoredEditorialShareStyles(previousCrops) : sanitizeEditorialShareStyles(payload.shareStyles);
  const quotePortrait = payload.quotePortrait === undefined
    ? getStoredQuotePortraitConfig(previousCrops) : sanitizeQuotePortraitConfig(payload.quotePortrait);
  const storedCrops = serializeEditorialMediaCrops(crops, shareReveals, shareStyles, quotePortrait);

  if (Object.keys(pendingOverrides).length === 0 && Object.keys(storedCrops).length === 0) {
    const signal = AbortSignal.timeout(EDITORIAL_MEDIA_MUTATION_TIMEOUT_MS);
    try {
      const { error } = await supabase
        .from('editorial_media_overrides')
        .delete()
        .eq('data', dataIso)
        .retry(false)
        .abortSignal(signal);

      if (error) {
        return mutationErrorResponse('rimozione', error, signal);
      }
    } catch (error) {
      return mutationErrorResponse('rimozione', error, signal);
    }

    return NextResponse.json({ ok: true, data: dataIso, overrides: {}, crops: {}, shareReveals: {}, shareStyles: {}, quotePortrait: {} });
  }

  const signal = AbortSignal.timeout(EDITORIAL_MEDIA_MUTATION_TIMEOUT_MS);
  try {
    const { error } = await supabase
      .from('editorial_media_overrides')
      .upsert({
        data: dataIso,
        overrides: pendingOverrides,
        crops: storedCrops,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'data' })
      .retry(false)
      .abortSignal(signal);

    if (error) {
      return mutationErrorResponse('salvataggio', error, signal);
    }
  } catch (error) {
    return mutationErrorResponse('salvataggio', error, signal);
  }

  return NextResponse.json({ ok: true, data: dataIso, overrides, crops, shareReveals, shareStyles, quotePortrait });
}
