import type { DatiTaccuino } from '../types.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import type { WordShareBlock, WordSharePayload, WordShareSection } from './types.ts';

export const WORD_TYPE = {
  lemma: { post: 90, story: 96 },
  definition: { post: 48, story: 50 }, definitionLineHeight: 1.42,
  secondary: { post: 36, story: 38 }, secondaryLineHeight: 1.46,
  label: { post: 18, story: 20 },
} as const;
export const WORD_SPACE = { sectionGap: 36, paragraphGap: 16, labelGap: 10 } as const;
export const WORD_LABELS = { etymology: 'ETIMOLOGIA', example: 'NELLA FRASE' } as const;

function present(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.trim() !== 'null';
}

/** Use the complete daily record; editorial notes and absent optional fields are excluded. */
export function createWordSharePayload(
  day: Pick<DatiTaccuino, 'parola_giorno'>,
  options: { date: string; url?: string; seal?: WordSharePayload['seal'] },
): WordSharePayload {
  const word = day.parola_giorno;
  return {
    type: 'word', lemma: word.parola, definition: word.definizione,
    ...(present(word.etimologia) ? { etymology: word.etimologia } : {}),
    ...(present(word.esempio) ? { example: word.esempio } : {}),
    date: options.date, url: getPublicShareUrl('word', options.date), seal: options.seal ?? 'day',
  };
}

export function getWordShareSections(payload: WordSharePayload): { section: WordShareSection; text: string }[] {
  return [
    { section: 'definition' as const, text: payload.definition },
    ...(present(payload.etymology) ? [{ section: 'etymology' as const, text: payload.etymology }] : []),
    ...(present(payload.example) ? [{ section: 'example' as const, text: payload.example }] : []),
  ];
}

export function wordBlockGap(previous: Pick<WordShareBlock, 'section'> | undefined, next: Pick<WordShareBlock, 'section'>): number {
  if (!previous) return 0;
  return previous.section === next.section ? WORD_SPACE.paragraphGap : WORD_SPACE.sectionGap;
}
