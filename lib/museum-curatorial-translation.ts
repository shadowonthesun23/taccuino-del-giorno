import type { LanguageCode } from './types.ts';
import type { MuseumGuidedObservation } from './museum-guided-observation.ts';
import type { CachedMuseumObservation } from './museum-curatorial-prefetch.ts';

type TranslatableField = 'title' | 'note';
type TranslationJob = { id: string; field: TranslatableField; text: string };

const MAX_TEXTS_PER_REQUEST = 41;
const MAX_CHARS_PER_REQUEST = 30_000;

/** Identifies the current text revision, without depending on object identity. */
function observationId(detail: MuseumGuidedObservation): string {
  return [detail.artworkId, detail.id ?? '', detail.title, detail.note].join('\u0000');
}

function uniqueObservations(payload: CachedMuseumObservation): MuseumGuidedObservation[] {
  const seen = new Set<string>();
  const result: MuseumGuidedObservation[] = [];
  for (const detail of [payload.detail, ...(payload.details ?? [])]) {
    if (!detail) continue;
    const id = observationId(detail);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(detail);
  }
  return result;
}

/** Never send curator-supplied translations back to the automatic translator. */
export function getMuseumTranslationBatches(payload: CachedMuseumObservation, language: LanguageCode): TranslationJob[][] {
  if (language === 'IT') return [];
  const jobs: TranslationJob[] = [];
  for (const detail of uniqueObservations(payload)) {
    const authored = detail.translations?.[language];
    for (const field of ['title', 'note'] as const) {
      if (!authored?.[field] && detail[field].trim()) {
        jobs.push({ id: observationId(detail), field, text: detail[field] });
      }
    }
  }
  const batches: TranslationJob[][] = [];
  let current: TranslationJob[] = [];
  let chars = 0;
  for (const job of jobs) {
    if (current.length && (current.length >= MAX_TEXTS_PER_REQUEST || chars + job.text.length > MAX_CHARS_PER_REQUEST)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(job);
    chars += job.text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

/**
 * DeepL is only a fallback for fields with no curated translation.
 * The original Italian and the persisted curator-authored fields stay untouched.
 * Any failed batch leaves the complete observation in its original state.
 */
export async function localizeMuseumCuratorialObservation(
  payload: CachedMuseumObservation,
  language: LanguageCode,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<CachedMuseumObservation> {
  const batches = getMuseumTranslationBatches(payload, language);
  if (!batches.length) return payload;

  const generated = new Map<string, Partial<Record<TranslatableField, string>>>();
  for (const batch of batches) {
    const response = await fetcher('/api/traduci', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ testi: batch.map(job => job.text), targetLang: language }),
      signal,
    });
    if (!response.ok) throw new Error('Museum translation unavailable');
    const result = await response.json() as { traduzioni?: unknown };
    if (!Array.isArray(result.traduzioni) || result.traduzioni.length !== batch.length
      || !result.traduzioni.every(value => typeof value === 'string' && value.trim().length > 0)) {
      throw new Error('Invalid Museum translation response');
    }
    for (let index = 0; index < batch.length; index++) {
      const job = batch[index]!;
      const fields = generated.get(job.id) ?? {};
      fields[job.field] = (result.traduzioni[index] as string).trim();
      generated.set(job.id, fields);
    }
  }

  if (signal?.aborted) throw new Error('Museum translation aborted');

  const localize = (detail: MuseumGuidedObservation): MuseumGuidedObservation => {
    const fields = generated.get(observationId(detail));
    if (!fields) return detail;
    return {
      ...detail,
      translations: {
        ...detail.translations,
        [language]: { ...fields, ...detail.translations?.[language] },
      },
    };
  };
  return {
    ...(payload.detail ? { detail: localize(payload.detail) } : {}),
    ...(payload.details ? { details: payload.details.map(localize) } : {}),
  };
}
