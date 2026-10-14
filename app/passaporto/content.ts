import type { DailyTrace } from '@/lib/types';
import { getRenderableDailyTrace } from '@/lib/manual-day';

/** Physical imposition, unchanged: top row upside down, cover at bottom right. */
export const PASSPORT_IMPOSITION = [
  { page: 5, inverted: true }, { page: 4, inverted: true },
  { page: 3, inverted: true }, { page: 2, inverted: true },
  { page: 6, inverted: false }, { page: 7, inverted: false },
  { page: 8, inverted: false }, { page: 1, inverted: false },
] as const;

export type PrintExcerpt = { text: string; excerpt: boolean };

/** Select complete saved sentences, never a substring or invented summary.
 * An indivisible oversized sentence remains intact; the PDF preflight reports it. */
export function selectProse(value: string | undefined, budget: number): PrintExcerpt {
  const text = (value ?? '').replace(/\s+/gu, ' ').trim();
  if (text.length <= budget) return { text, excerpt: false };
  const sentences = Array.from(new Intl.Segmenter('it', { granularity: 'sentence' }).segment(text), part => part.segment.trim());
  const selected: string[] = [];
  for (const sentence of sentences) {
    if (selected.length && [...selected, sentence].join(' ').length > budget) break;
    selected.push(sentence);
    if (selected.join(' ').length >= budget) break;
  }
  const prefix = selected.join(' ');
  return { text: prefix.length < text.length ? `${prefix} […]` : text, excerpt: prefix.length < text.length };
}

function verseLines(text: string) {
  // Conservative estimate at 9.5 pt within the 64.25 mm live area.
  return text.split('\n').reduce((count, line) => count + Math.max(1, Math.ceil(line.length / 43)), 0);
}

export function selectVerses(value: string): PrintExcerpt {
  const text = value.replace(/\r\n?/gu, '\n').trim();
  // Leave room for the author, source and explicit excerpt marker on an A7 face.
  if (verseLines(text) <= 13) return { text, excerpt: false };
  const stanzas = text.split(/\n\s*\n/gu);
  const units = stanzas.length > 1 && verseLines(stanzas[0]) <= 12 ? stanzas : text.split('\n');
  const separator = units === stanzas ? '\n\n' : '\n';
  const selected: string[] = [];
  for (const unit of units) {
    if (selected.length && verseLines([...selected, unit].join(separator)) > 12) break;
    selected.push(unit);
    if (verseLines(selected.join(separator)) >= 12) break;
  }
  const prefix = selected.join(separator).trim();
  return { text: prefix.length < text.length ? `${prefix}\n[…]` : text, excerpt: prefix.length < text.length };
}

export function getPassportTrace(value: DailyTrace | null | undefined) {
  return getRenderableDailyTrace(value);
}

export function selectEvents(events: string[], withTrace: boolean) {
  const maxItems = withTrace ? 2 : 4;
  const budget = withTrace ? 300 : 680;
  const items: { year: string; body: PrintExcerpt }[] = [];
  let total = 0;
  for (const event of events) {
    if (items.length === maxItems || total >= budget) break;
    const match = /^(\d{1,4}(?:\s*a\.C\.)?)\s*[:–—-]\s*([\s\S]+)$/u.exec(event.trim());
    const body = selectProse(match?.[2] ?? event, Math.min(withTrace ? 150 : 200, budget - total));
    items.push({ year: match?.[1] ?? '', body });
    total += body.text.length;
  }
  return { items, excerpt: items.length < events.length || items.some(item => item.body.excerpt) };
}
