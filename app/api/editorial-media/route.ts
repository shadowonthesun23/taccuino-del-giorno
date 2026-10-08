import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import {
  sanitizeEditorialMediaCrops,
  sanitizeEditorialMediaOverrides,
  getStoredEditorialShareReveals,
  getStoredEditorialShareStyles,
  getStoredQuotePortraitConfig,
} from '@/lib/editorial-media';
import { EditorialMediaConflict, persistEditorialMediaPatch } from '@/lib/editorial-media-persistence';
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

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return new Response('Payload non valido', { status: 400 });
  }

  const dataIso = typeof payload.data === 'string' ? payload.data.trim() : '';
  if (!isValidIsoDate(dataIso)) {
    return new Response('Data non valida', { status: 400 });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);
  const signal = AbortSignal.timeout(EDITORIAL_MEDIA_MUTATION_TIMEOUT_MS);
  try {
    const stored = await persistEditorialMediaPatch(supabase, dataIso, payload, signal, async (overrides, previous) => {
      const { data: day, error } = await supabase.from('contenuti_giornalieri')
        .select('autore_giorno').eq('data', dataIso).abortSignal(signal).maybeSingle();
      if (error) throw error;
      return prepareEditorialArchivePortrait(dataIso, day?.autore_giorno ?? '', supabase, overrides, previous);
    });
    return NextResponse.json({ ok: true, data: dataIso,
      overrides: sanitizeEditorialMediaOverrides(stored.overrides),
      crops: sanitizeEditorialMediaCrops(stored.crops),
      shareReveals: getStoredEditorialShareReveals(stored.crops),
      shareStyles: getStoredEditorialShareStyles(stored.crops),
      quotePortrait: getStoredQuotePortraitConfig(stored.crops),
    });
  } catch (error) {
    if (error instanceof EditorialMediaConflict) return new Response(error.message, { status: 409 });
    return mutationErrorResponse('salvataggio', error, signal);
  }
}
