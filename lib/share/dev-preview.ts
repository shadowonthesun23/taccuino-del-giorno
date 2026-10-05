import { DEV_QUOTE_CASES } from './dev-quote-fixture.ts';
import { DEV_WORD_CASES } from './dev-word-fixture.ts';
import { DEFAULT_QUOTE_COMPOSITION } from './quote.ts';
import type { QuoteShareComposition, ShareFormat, ShareTheme } from './types.ts';

export const SHARE_PREVIEW_CONTENTS = { poem: 'Poesia', bible: 'Bibbia', quote: 'Citazione', word: 'Parola' } as const;
export type SharePreviewQuery = Record<string, string | string[] | undefined>;
export interface SharePreviewSelection {
  content: keyof typeof SHARE_PREVIEW_CONTENTS;
  composition: QuoteShareComposition;
  format: ShareFormat;
  theme: ShareTheme;
  fixture: typeof DEV_QUOTE_CASES[number]['key'] | typeof DEV_WORD_CASES[number]['key'];
}

function select<T extends string>(value: string | string[] | undefined, values: readonly T[], fallback: T): T {
  return typeof value === 'string' && values.includes(value as T) ? value as T : fallback;
}

/** Local preview controls only: renderer options never depend on this query or browser theme. */
export function getSharePreviewSelection(query: SharePreviewQuery): SharePreviewSelection {
  const content = select(query.content, ['poem', 'bible', 'quote', 'word'], 'poem');
  return {
    content,
    composition: select(query.composition, ['editorial', 'signature'], DEFAULT_QUOTE_COMPOSITION),
    format: select(query.format, ['post', 'story'], 'post'),
    theme: select(query.theme, ['light', 'dark'], 'light'),
    fixture: content === 'word'
      ? select(query.fixture, DEV_WORD_CASES.map(fixture => fixture.key), DEV_WORD_CASES[0].key)
      : select(query.fixture, DEV_QUOTE_CASES.map(fixture => fixture.key), DEV_QUOTE_CASES[0].key),
  };
}

export function getSharePreviewHref(selection: SharePreviewSelection, change: Partial<SharePreviewSelection>): string {
  return `/dev/share?${new URLSearchParams({ ...selection, ...change }).toString()}`;
}
