import type { SupabaseClient } from '@supabase/supabase-js';
import { getAuthorMetadata } from './author-metadata.ts';
import { getEditorialAuthorImage, sanitizeEditorialMediaOverrides } from './editorial-media.ts';
import { ARCHIVE_PORTRAIT_KEY, archivePortraitHash, createArchivePortraitVariant, readArchivePortraitVariant, type ArchivePortraitVariant } from './archive-portrait-image.ts';

type PortraitResult =
  | { status: 'ready'; variant: ArchivePortraitVariant; reused: boolean }
  | { status: 'missing' | 'failed' };

type PortraitOptions = {
  // Editorial saves supply their pending document; public historical reads never write.
  overrides?: Record<string, unknown>;
  persist?: boolean;
  reuseAutomatic?: boolean;
  metadata?: typeof getAuthorMetadata;
  createVariant?: typeof createArchivePortraitVariant;
};

export function archivePortraitWarning(date: string) {
  console.warn(`Miniatura Archivio ${date} non disponibile; giornata e ritratto Home restano validi, verrà usato il fallback.`);
}

export function scheduleArchivePortraitVariant(
  date: string, author: string, supabase: SupabaseClient,
  schedule: (task: () => Promise<void>) => void,
) {
  try {
    schedule(async () => { await ensureArchivePortraitVariant(date, author, supabase); });
  } catch {
    archivePortraitWarning(date);
  }
}

export async function prepareEditorialArchivePortrait(
  date: string, author: string, supabase: SupabaseClient,
  overrides: Record<string, unknown>, previous: Record<string, unknown>,
) {
  const pending: Record<string, unknown> = { ...sanitizeEditorialMediaOverrides(overrides) };
  const saved = readArchivePortraitVariant(previous[ARCHIVE_PORTRAIT_KEY]);
  const previousManual = getEditorialAuthorImage(sanitizeEditorialMediaOverrides(previous), null);
  const manual = getEditorialAuthorImage(sanitizeEditorialMediaOverrides(pending), null);
  if (saved && previousManual === manual) pending[ARCHIVE_PORTRAIT_KEY] = saved;
  const portrait = await ensureArchivePortraitVariant(date, author, supabase,
    { overrides: pending, persist: false, reuseAutomatic: true });
  if (portrait.status === 'ready') pending[ARCHIVE_PORTRAIT_KEY] = portrait.variant;
  else delete pending[ARCHIVE_PORTRAIT_KEY];
  return pending;
}

export async function ensureArchivePortraitVariant(
  date: string, author: string, supabase: SupabaseClient, options: PortraitOptions = {},
): Promise<PortraitResult> {
  try {
    let previous: { overrides: Record<string, unknown>; updated_at: string | null } | null = null;
    if (!options.overrides) {
      const { data, error } = await supabase.from('editorial_media_overrides')
        .select('overrides, updated_at').eq('data', date)
        .abortSignal(AbortSignal.timeout(3_000)).maybeSingle();
      if (error) throw error;
      previous = data;
    }
    const raw = options.overrides ?? previous?.overrides ?? {};
    const overrides = sanitizeEditorialMediaOverrides(raw);
    const manual = getEditorialAuthorImage(overrides, null);
    const stored = readArchivePortraitVariant(raw[ARCHIVE_PORTRAIT_KEY]);
    // Old variants have already lost part of the photo; positioning needs the
    // complete image. Replace that single cached variant without touching its source.
    const saved = stored?.version === 2 ? stored : null;
    const authorHash = archivePortraitHash(author.trim());
    // A stored automatic portrait is trusted only for the author who prepared it.
    if (!manual && options.reuseAutomatic && saved?.authorHash === authorHash) {
      return { status: 'ready', variant: saved, reused: true };
    }
    const source = manual || getEditorialAuthorImage(overrides,
      (await (options.metadata ?? getAuthorMetadata)(author)).imageUrl);
    if (!source) return { status: 'missing' };
    const reused = saved?.sourceHash === archivePortraitHash(source);
    const variant = { ...(reused ? saved : await (options.createVariant ?? createArchivePortraitVariant)(source)), authorHash } as ArchivePortraitVariant;
    if (options.persist === false || (reused && saved?.authorHash === authorHash)) {
      return { status: 'ready', variant, reused };
    }
    // Recheck the day after remote work: an old after() must not publish for a new author.
    const { data: day, error: dayError } = await supabase.from('contenuti_giornalieri')
      .select('autore_giorno').eq('data', date).abortSignal(AbortSignal.timeout(3_000)).maybeSingle();
    if (dayError) throw dayError;
    if (!day || day.autore_giorno.trim() !== author.trim()) throw new Error('Author changed');
    const document = { overrides: { ...raw, [ARCHIVE_PORTRAIT_KEY]: variant }, updated_at: new Date().toISOString() };
    if (previous) {
      let update = supabase.from('editorial_media_overrides').update(document).eq('data', date);
      update = previous.updated_at === null ? update.is('updated_at', null) : update.eq('updated_at', previous.updated_at);
      const { data, error } = await update.select('data').abortSignal(AbortSignal.timeout(3_000)).maybeSingle();
      if (error || !data) throw error ?? new Error('Editorial media changed');
    } else {
      // INSERT, not UPSERT: a concurrently created editorial document must survive.
      const { error } = await supabase.from('editorial_media_overrides')
        .insert({ data: date, ...document, crops: {} }).abortSignal(AbortSignal.timeout(3_000));
      if (error) throw error;
    }
    return { status: 'ready', variant, reused };
  } catch {
    archivePortraitWarning(date);
    return { status: 'failed' };
  }
}
