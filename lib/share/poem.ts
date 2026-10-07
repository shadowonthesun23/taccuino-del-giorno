import type { DatiTaccuino, ReadingMedia } from '../types.ts';
import { DEFAULT_EDITORIAL_MEDIA_CROP, getEditorialPoemMedia, sanitizeEditorialMediaCrop, type EditorialMediaCrop, type EditorialMediaOverrides } from '../editorial-media.ts';
import { normalizeShareCardStyleConfig, type ShareCardStyleConfig } from './card-style.ts';
import { normalizeShareReveal, type ShareRevealConfig } from './reveal.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import type { PoemSharePayload, ShareTextUnit } from './types.ts';

export interface PoemShareMedia { artwork?: ReadingMedia | null; crop?: EditorialMediaCrop; overrides?: EditorialMediaOverrides }

/** Use the editorial record, never a saved-card excerpt or an export's display text. */
export function createPoemSharePayload(
  day: Pick<DatiTaccuino, 'poesia'>,
  options: { date: string; url?: string; title?: string; includeNote?: boolean; poemMedia?: PoemShareMedia; shareReveal?: ShareRevealConfig; shareStyles?: ShareCardStyleConfig },
): PoemSharePayload {
  const artwork = getEditorialPoemMedia(options.poemMedia?.overrides ?? {}, options.poemMedia?.artwork ?? null);
  return {
    type: 'poem', label: 'Poesia del giorno', title: options.title,
    author: day.poesia.autore, body: day.poesia.testo, source: day.poesia.fonte,
    note: options.includeNote === false ? undefined : day.poesia.nota || undefined,
    date: options.date, url: getPublicShareUrl('poem', options.date), seal: 'editorial',
    ...(options.shareReveal ? { shareReveal: normalizeShareReveal(options.shareReveal) } : {}),
    ...(options.shareStyles ? { shareStyles: normalizeShareCardStyleConfig(options.shareStyles) } : {}),
    ...(artwork?.imageUrl ? { artwork: {
      imageUrl: artwork.imageUrl,
      crop: sanitizeEditorialMediaCrop(options.poemMedia?.crop) ?? { ...DEFAULT_EDITORIAL_MEDIA_CROP },
      credit: artwork.source === 'editorial' ? artwork.credit ?? ''
        : [artwork.author, artwork.source === 'wikimedia' ? 'Wikimedia Commons' : 'Wikipedia', artwork.license].filter(Boolean).join(' · '),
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
