import { normalizeEditorialQuoteText } from './editorial-quote-text.ts';

export const MAX_GUIDING_THEME_LENGTH = 240;

/** Optional curator's title, never a fabricated quote or a generation requirement. */
export function normalizeGuidingTheme(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const theme = normalizeEditorialQuoteText(value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' '));
  if (!theme || theme.length > MAX_GUIDING_THEME_LENGTH || !/[\p{L}\p{N}]/u.test(theme)
    || /^(?:null|undefined)$/iu.test(theme)) return null;
  return theme;
}
