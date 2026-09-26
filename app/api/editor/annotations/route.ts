import { GoogleGenerativeAI } from '@google/generative-ai';
import { NextResponse } from 'next/server';
import {
  annotationKey,
  annotationMode,
  annotationTargets,
  replaceAnnotationSet,
  sanitizeAnnotationSets,
  validateAutomaticProposals,
  validateManualAnnotation,
} from '@/lib/annotations';
import { applyEditorialContentOverrides, sanitizeEditorialContentOverrides } from '@/lib/editorial-content';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { isValidIsoDate } from '@/lib/manual-day';
import { createAdminClient } from '@/lib/supabase/admin';
import type { DatiTaccuino } from '@/lib/types';

export const maxDuration = 60;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function loadDay(date: string) {
  const supabase = createAdminClient();
  const { data: row, error } = await supabase.from('contenuti_giornalieri').select('*').eq('data', date).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  if (row.generation_mode === 'manual') return { row, effective: row as DatiTaccuino };
  const { data: overrides, error: overrideError } = await supabase
    .from('editorial_content_overrides').select('overrides').eq('data', date).maybeSingle();
  if (overrideError) throw overrideError;
  return {
    row,
    effective: applyEditorialContentOverrides(row as DatiTaccuino, sanitizeEditorialContentOverrides(overrides?.overrides)),
  };
}

async function authorize(request: Request) {
  const auth = await getEditorAuthorization(request);
  return auth.ok ? null : new Response(auth.message, { status: auth.status });
}

export async function GET(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const date = new URL(request.url).searchParams.get('data')?.trim() ?? '';
  if (!isValidIsoDate(date)) return new Response('Data non valida.', { status: 400 });
  try {
    const day = await loadDay(date);
    if (!day) return new Response('Giornata non trovata.', { status: 404 });
    return NextResponse.json({ mode: annotationMode(day.row.annotation_mode), annotations: sanitizeAnnotationSets(day.row.annotations) });
  } catch (error) {
    console.error('Lettura annotazioni non riuscita:', error);
    return new Response('Impossibile leggere le annotazioni.', { status: 500 });
  }
}

export async function PUT(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const body = record(await request.json().catch(() => null));
  const date = typeof body.data === 'string' ? body.data.trim() : '';
  if (!isValidIsoDate(date)) return new Response('Data non valida.', { status: 400 });
  try {
    const day = await loadDay(date);
    if (!day) return new Response('Giornata non trovata.', { status: 404 });
    const current = sanitizeAnnotationSets(day.row.annotations);
    const action = body.action;
    let nextMode = annotationMode(day.row.annotation_mode);
    let next = current;
    if (action === 'mode') {
      if (body.mode !== 'off' && body.mode !== 'auto' && body.mode !== 'manual') return new Response('Modalità non valida.', { status: 400 });
      nextMode = body.mode;
    } else if (action === 'add') {
      if (nextMode !== 'manual') return new Response('Attiva la modalità manuale.', { status: 409 });
      const item = validateManualAnnotation(day.effective, body.annotation);
      if (!item) return new Response('Il testo selezionato non è più presente nel campo salvato.', { status: 400 });
      if (current.manual.some((existing) => annotationKey(existing) === annotationKey(item))) {
        return new Response('Annotazione già presente.', { status: 409 });
      }
      next = replaceAnnotationSet(current, 'manual', [...current.manual, item]);
    } else if (action === 'remove') {
      const kind = body.kind;
      if (kind !== 'manual' && kind !== 'auto') return new Response('Insieme non valido.', { status: 400 });
      if (typeof body.key !== 'string') return new Response('Annotazione non valida.', { status: 400 });
      next = replaceAnnotationSet(current, kind, current[kind].filter((item) => annotationKey(item) !== body.key));
    } else {
      return new Response('Azione non valida.', { status: 400 });
    }
    const { data, error } = await createAdminClient().from('contenuti_giornalieri')
      .update({ annotation_mode: nextMode, annotations: next })
      .eq('data', date).select('annotation_mode, annotations').single();
    if (error || !data) throw error ?? new Error('Aggiornamento senza record.');
    return NextResponse.json({ mode: annotationMode(data.annotation_mode), annotations: sanitizeAnnotationSets(data.annotations) });
  } catch (error) {
    console.error('Salvataggio annotazioni non riuscito:', error);
    return new Response('Impossibile salvare le annotazioni.', { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const body = record(await request.json().catch(() => null));
  const date = typeof body.data === 'string' ? body.data.trim() : '';
  if (!isValidIsoDate(date)) return new Response('Data non valida.', { status: 400 });
  try {
    const day = await loadDay(date);
    if (!day) return new Response('Giornata non trovata.', { status: 404 });
    if (annotationMode(day.row.annotation_mode) !== 'auto') return new Response('Attiva la modalità automatica.', { status: 409 });
    const key = process.env.GEMINI_API_KEY;
    if (!key) return new Response('Gemini non configurato.', { status: 500 });
    const targets = annotationTargets(day.effective).filter((item) => item.text.trim()).map(({ target, section, text }) => ({
      target, section, text: text.slice(0, 1800),
    }));
    const model = new GoogleGenerativeAI(key).getGenerativeModel({
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
      generationConfig: { responseMimeType: 'application/json' },
    });
    const prompt = `Seleziona SOLO annotazioni editoriali dai testi salvati di questa giornata italiana. Segui il filo tematico tra citazione e sezioni. Scegli nuclei significativi, immagini verbali o brevi espressioni evocative (1-4 parole); evita articoli, nomi propri ornamentali, date e parole generiche. Normalmente 4-6, ma meno se mancano passaggi validi. Massimo 6, massimo una per sezione, evita sezioni consecutive se possibile; massimo 2 highlight, il resto underline. Copia letteralmente text dal campo; occurrence è l'indice zero-based della ricorrenza identica nel campo. Restituisci SOLO JSON {"annotations":[{"target":"...","text":"...","occurrence":0,"style":"underline"}]}.

TESTI SALVATI: ${JSON.stringify(targets)}`;
    const result = await model.generateContent(prompt, { timeout: 35_000 });
    const parsed = record(JSON.parse(result.response.text()));
    const proposals = validateAutomaticProposals(day.effective, parsed.annotations);
    const annotations = replaceAnnotationSet(day.row.annotations, 'auto', proposals);
    const { data, error } = await createAdminClient().from('contenuti_giornalieri')
      .update({ annotations }).eq('data', date).eq('annotation_mode', 'auto')
      .select('annotation_mode, annotations').maybeSingle();
    if (error || !data) throw error ?? new Error('Modalità cambiata durante la generazione.');
    return NextResponse.json({ mode: annotationMode(data.annotation_mode), annotations: sanitizeAnnotationSets(data.annotations) });
  } catch (error) {
    console.error('Generazione annotazioni non riuscita:', error);
    return new Response('Impossibile generare le annotazioni.', { status: 500 });
  }
}
