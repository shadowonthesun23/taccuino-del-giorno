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
  let cursor = 0;
  const append = (text: string, ending: string) => {
    const paragraph = paragraphs.length;
    paragraphs.push({ id: `paragraph-${paragraph}`, paragraph, text, ending, raw: text + ending });
  };
  // A CRLF is one break, never two. Only blank lines separate paragraphs.
  for (const match of body.matchAll(/(?:\r\n|\r(?!\n)|\n)[^\S\r\n]*(?:\r\n|\r(?!\n)|\n)(?:[^\S\r\n]*(?:\r\n|\r(?!\n)|\n))*/gu)) {
    append(body.slice(cursor, match.index), match[0]);
    cursor = match.index + match[0].length;
  }
  const remaining = body.slice(cursor);
  if (remaining) {
    const ending = /(?:\r\n|\r|\n)$/u.exec(remaining)?.[0] ?? '';
    append(ending ? remaining.slice(0, -ending.length) : remaining, ending);
  }
  return paragraphs;
}

export function bibleBlockGap(previous: Pick<BibleShareBlock, 'text' | 'paragraph'> | undefined, next: Pick<BibleShareBlock, 'text' | 'paragraph'>): number {
  return previous?.text.trim() && next.text.trim() && previous.paragraph !== next.paragraph ? BIBLE_SPACE.paragraphGap : 0;
}
