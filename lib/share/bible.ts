import type { DatiTaccuino } from '../types.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import type { BibleParagraph, BibleShareBlock, BibleSharePayload } from './types.ts';

export const BIBLE_TYPE = {
  reference: { book: { post: 76, story: 80 }, passage: { post: 42, story: 44 } },
  title: 44, body: 46, bodyLineHeight: 1.5,
} as const;
export const BIBLE_SPACE = { paragraphGap: 28, referenceGap: 4 } as const;

/** Presentation only: the complete source, including its edition, stays in the footer. */
export function getBibleShareReference(source: string): { book: string; passage?: string } {
  const reference = source.split(/\s+(?:[—–·|]|-)\s+(?=\p{L})|\s+(?=CEI\b)/u)[0].trim();
  const parts = /^(.*?)\s+(\d[\d\s,.:;–-]*[a-z]?)$/u.exec(reference);
  return parts
    ? { book: parts[1], passage: parts[2].trim().replace(/(?<=\d)\s*-\s*(?=\d)/gu, '–') }
    : { book: reference };
}

/** Keep the entire stored passage and reference. Editorial notes are not share data. */
export function createBibleSharePayload(
  day: Pick<DatiTaccuino, 'bibbia'>,
  options: { date: string; url?: string; title?: string },
): BibleSharePayload {
  return {
    type: 'bible', label: 'Parola di Dio', title: options.title,
    body: day.bibbia.testo, source: day.bibbia.fonte,
    date: options.date, url: getPublicShareUrl('bible', options.date), seal: 'editorial',
  };
}

/** Every original paragraph separator, including blank lines and CRLF, is retained. */
export function getBibleParagraphs(body: string): BibleParagraph[] {
  const paragraphs: BibleParagraph[] = [];
  for (const match of body.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/gu)) {
    if (!match[0]) continue;
    const paragraph = paragraphs.length;
    paragraphs.push({ id: `paragraph-${paragraph}`, paragraph, text: match[1], ending: match[2], raw: match[0] });
  }
  return paragraphs;
}

export function bibleBlockGap(previous: Pick<BibleShareBlock, 'text'> | undefined, next: Pick<BibleShareBlock, 'text'>): number {
  return previous?.text.trim() && next.text.trim() ? BIBLE_SPACE.paragraphGap : 0;
}
