export function sanitizeQuoteSource(value: string | null | undefined): string | null {
  if (!value) return null;
  let withoutObjects = value;
  while (/\{[^{}]*\}/u.test(withoutObjects)) {
    withoutObjects = withoutObjects.replace(/\{[^{}]*\}/gu, ' ');
  }
  const cleaned = withoutObjects
    .replace(/<[^>]*>/gu, ' ')
    .replace(/[{}]/gu, ' ')
    .replace(/\b(?:target|href|id|class|data-[\w-]+)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/giu, ' ')
    .replace(/#(?:quote-note-[\w-]+|[\w-]+-anchor[\w-]*)/giu, ' ')
    .replace(/\b(?:ISBN(?:-1[03])?|EAN)(?:\s*[:#-]?\s*)?(?:97[89][\s-]*)?[\dXx][\dXx\s-]{7,}[\dXx]\b/giu, ' ')
    .replace(/^\s*(?:Origine|Fonte)\s*:\s*/iu, '')
    .replace(/\s+([,.;:])/gu, '$1')
    .replace(/(?:\s*[,;:]\s*){2,}/gu, ', ')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[\s,;:]+$/u, '')
    .replace(/\.{2,}$/u, '.');
  return cleaned || null;
}
