import type { DatiTaccuino, ReadingMedia } from '../types.ts';
import { DEFAULT_EDITORIAL_MEDIA_CROP, sanitizeEditorialMediaCrop, type EditorialMediaCrop } from '../editorial-media.ts';
import { normalizeShareReveal, type ShareRevealConfig } from './reveal.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import type { PoemSharePayload, ShareTextUnit } from './types.ts';

export interface PoemShareMedia { artwork?: ReadingMedia | null; crop?: EditorialMediaCrop }

/** Use the editorial record, never a saved-card excerpt or an export's display text. */
export function createPoemSharePayload(
  day: Pick<DatiTaccuino, 'poesia'>,
  options: { date: string; url?: string; title?: string; includeNote?: boolean; poemMedia?: PoemShareMedia; shareReveal?: ShareRevealConfig },
): PoemSharePayload {
  return {
    type: 'poem', label: 'Poesia del giorno', title: options.title,
    author: day.poesia.autore, body: day.poesia.testo, source: day.poesia.fonte,
    note: options.includeNote === false ? undefined : day.poesia.nota || undefined,
    date: options.date, url: getPublicShareUrl('poem', options.date), seal: 'editorial',
    ...(options.shareReveal ? { shareReveal: normalizeShareReveal(options.shareReveal) } : {}),
    ...(options.poemMedia?.artwork?.imageUrl ? { artwork: {
      imageUrl: options.poemMedia.artwork.imageUrl,
      crop: sanitizeEditorialMediaCrop(options.poemMedia.crop) ?? { ...DEFAULT_EDITORIAL_MEDIA_CROP },
      credit: [options.poemMedia.artwork.author, options.poemMedia.artwork.source === 'wikimedia' ? 'Wikimedia Commons' : 'Wikipedia',
        options.poemMedia.artwork.license].filter(Boolean).join(' · '),
    } } : {}),
  };
}

/** A verse is indivisible across pages, even if it wraps visually within its page. */
export function getShareTextUnits(text: string, kind: ShareTextUnit['kind']): ShareTextUnit[] {
  const units: ShareTextUnit[] = [];
  let stanza = 0;
  let afterSeparator = false;
  for (const match of text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/gu)) {
    if (!match[0]) continue;
    const line = match[1];
    const isSeparator = !line.trim();
    if (!isSeparator && afterSeparator) stanza += 1;
    units.push({ id: `${kind}-${units.length}`, kind, stanza, text: line, raw: match[0] });
    afterSeparator = isSeparator;
  }
  return units;
}

export { formatShareDate, formatSharePage } from './metadata.ts';
