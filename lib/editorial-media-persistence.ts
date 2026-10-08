import type { SupabaseClient } from '@supabase/supabase-js';
import { mergeEditorialMediaPatch, type EditorialMediaPatch } from './editorial-media.ts';

export class EditorialMediaConflict extends Error {
  constructor() { super('La giornata è stata aggiornata da un altro salvataggio. Riprova la pubblicazione.'); }
}

/** Optimistic concurrency works across server instances without a schema change. */
export async function persistEditorialMediaPatch(
  client: SupabaseClient,
  date: string,
  patch: EditorialMediaPatch,
  signal: AbortSignal,
  prepareOverrides: (pending: Record<string, unknown>, previous: Record<string, unknown>) => Promise<Record<string, unknown>>,
) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data: previous, error: readError } = await client.from('editorial_media_overrides')
      .select('overrides, crops, updated_at').eq('data', date).abortSignal(signal).maybeSingle();
    if (readError) throw readError;
    const merged = mergeEditorialMediaPatch(previous, patch);
    if (patch.overrides !== undefined) {
      merged.overrides = await prepareOverrides(merged.overrides, previous?.overrides ?? {});
    }
    const previousTime = Date.parse(previous?.updated_at ?? '') || 0;
    const document = { ...merged, updated_at: new Date(Math.max(Date.now(), previousTime + 1)).toISOString() };
    if (!previous) {
      const { error } = await client.from('editorial_media_overrides')
        .insert({ data: date, ...document }).retry(false).abortSignal(signal);
      if (error?.code === '23505') continue;
      if (error) throw error;
      return merged;
    }
    let query = client.from('editorial_media_overrides').update(document).eq('data', date);
    query = previous.updated_at === null ? query.is('updated_at', null) : query.eq('updated_at', previous.updated_at);
    const { data: written, error } = await query.select('data').retry(false).abortSignal(signal).maybeSingle();
    if (error) throw error;
    if (written) return merged;
    // A competing write won. Re-read and merge only the requested sections.
  }
  throw new EditorialMediaConflict();
}
