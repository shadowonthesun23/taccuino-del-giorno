import type { CSSProperties } from 'react';

/** Simple density hints shared by the live card, its DOM clones and image renderers. */
export function getWordTitleMetrics(word: string) {
  const length = Array.from(word.trim().normalize('NFC')).length;
  const glyphs = Array.from(word.trim().normalize('NFD')).filter(char => !/\p{M}/u.test(char));
  return {
    length,
    minimumSizeRem: length > 34 ? 1.625 : 1.75,
    trackingEm: length > 24 ? -0.035 : length > 16 ? -0.03 : length > 11 ? -0.025 : 0,
    className: length > 24 ? 'is-extra-long-word' : length > 16 ? 'is-long-word' : length > 11 ? 'is-wide-word' : '',
    // A conservative em budget leaves space for broad glyphs and font fallback.
    widthEm: Math.max(1, 0.25 + glyphs.reduce((total, char) => total
      + (/[ilIjtfr]/u.test(char) ? 0.32 : /[mwMW]/u.test(char) ? 0.82 : /[A-Z]/u.test(char) ? 0.68 : 0.54), 0)),
  };
}

export function getWordTitleStyle(word: string): CSSProperties {
  const metrics = getWordTitleMetrics(word);
  return {
    '--word-fit-em': metrics.length > 11 ? metrics.widthEm : 1,
    '--word-min-size': metrics.length > 11 ? `${metrics.minimumSizeRem}rem` : '3rem',
    '--word-tracking': `${metrics.trackingEm}em`,
  } as CSSProperties;
}

export function getFittedWordTitleSize(word: string, width: number, preferredSize: number, minimumSize: number) {
  const metrics = getWordTitleMetrics(word);
  return metrics.length <= 11 ? preferredSize : Math.min(preferredSize, Math.max(minimumSize, width / metrics.widthEm));
}

export function getShareWordTitleStyle(word: string, width: number, preferredSize: number) {
  const metrics = getWordTitleMetrics(word);
  if (metrics.length <= 11) return { fontSize: preferredSize, letterSpacing: 0 };
  const fontSize = getFittedWordTitleSize(word, width, preferredSize, 64);
  return {
    fontSize,
    letterSpacing: -0.018 * fontSize,
  };
}
