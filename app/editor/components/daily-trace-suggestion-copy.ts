import type { DailyTraceRelevanceLevel } from '@/lib/types';

const IMAGE_EXTENSION = /\.(?:jpe?g|png|tiff?|webp|gif|avif|bmp|svg)$/iu;
const LOWERCASE_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with',
  'da', 'de', 'del', 'della', 'di', 'e', 'il', 'la', 'le', 'per', 'un', 'una',
]);
const ARCHIVE_DISCLAIMER = /^For documentary purposes the German Federal Archive often retained[^.!?]*[.!?]\s*/iu;
const NON_DESCRIPTIVE_START = /^(?:©|copyright\b|all rights reserved\b|please note\b|warning\b|disclaimer\b|terms of use\b|usage instructions\b|for more information\b|this file (?:is|has|was)\b|this image (?:is (?:provided|licensed|available)|was (?:uploaded|digitized|digitised))\b|the original description page\b|permission is granted\b|reproduction (?:rights|prohibited)\b|(?:license|licence|rights|metadata|uploaded by|digitized by|digitised by)\s*[:：])/iu;

function normalizeCopy(value: string): string {
  let decoded = value;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep malformed archival metadata legible without changing its meaning.
  }
  return decoded
    .replace(/&(amp|quot|apos|nbsp|ldquo|rdquo|lsquo|rsquo|ndash|mdash|#39|#34);/giu, (entity) => ({
      '&amp;': '&', '&quot;': '"', '&apos;': '’', '&nbsp;': ' ', '&#39;': '’', '&#34;': '"',
      '&ldquo;': '“', '&rdquo;': '”', '&lsquo;': '‘', '&rsquo;': '’', '&ndash;': '–', '&mdash;': '—',
    })[entity.toLowerCase()] ?? entity)
    .replace(/[\u00a0\s]+/gu, ' ')
    .replace(/\s+([,.;:!?])/gu, '$1')
    .replace(/([,;:!?])(?=\p{L})/gu, '$1 ')
    .trim();
}

export function formatDailyTraceSuggestionTitle(title: string): string {
  const cleaned = normalizeCopy(title).replace(/_/gu, ' ').replace(IMAGE_EXTENSION, '').trim();
  const letters = cleaned.match(/\p{L}/gu) ?? [];
  if (letters.length < 4 || !letters.every((letter) => letter === letter.toLocaleUpperCase())) return cleaned;

  let wordIndex = 0;
  return cleaned.replace(/\p{L}[\p{L}'’]*/gu, (word) => {
    const lower = word.toLocaleLowerCase();
    const formatted = wordIndex > 0 && LOWERCASE_TITLE_WORDS.has(lower)
      ? lower
      : lower[0].toLocaleUpperCase() + lower.slice(1);
    wordIndex += 1;
    return formatted;
  });
}

export function formatDailyTraceSuggestionDescription(description: string): string {
  const cleaned = normalizeCopy(description).replace(ARCHIVE_DISCLAIMER, '').trim();
  return NON_DESCRIPTIVE_START.test(cleaned) ? '' : cleaned;
}

export function formatDailyTraceSuggestionMetadata(type?: string, dateLabel?: string): string {
  return [type, dateLabel].filter(Boolean).join(' · ');
}

export function showDailyTraceRelevanceReason(
  reason?: string,
  relevanceLevel?: DailyTraceRelevanceLevel,
  selectionReason?: string,
): boolean {
  if (!reason) return false;
  const normalizedReason = reason.trim();
  if (normalizedReason === 'Collegato all’avvenimento del giorno') return !relevanceLevel && !selectionReason;
  if (relevanceLevel === 'exact-date' && selectionReason === 'Data esatta + evento'
    && /^(?:Documento|Materiale) collegato direttamente al\b/iu.test(normalizedReason)) return false;
  if (relevanceLevel === 'year' && selectionReason === 'Evento + anno'
    && /^Datato nel \d{4}, anno dell’avvenimento$/iu.test(normalizedReason)) return false;
  return true;
}
