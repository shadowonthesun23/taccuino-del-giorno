const EXTERNAL_QUOTE_PAIRS = [
  ['«', '»'],
  ['“', '”'],
  ['„', '“'],
  ['"', '"'],
  ['‘', '’'],
  ['‚', '‘'],
  ["'", "'"],
] as const;

/** Trims whitespace and removes only balanced quotation marks wrapping the whole quote. */
export function normalizeEditorialQuoteText(value: string): string {
  let normalized = value.trim();

  while (normalized.length >= 2) {
    const pair = EXTERNAL_QUOTE_PAIRS.find(([opening, closing]) =>
      normalized.startsWith(opening) && normalized.endsWith(closing),
    );
    if (!pair) break;
    normalized = normalized.slice(pair[0].length, normalized.length - pair[1].length).trim();
  }

  return normalized;
}
