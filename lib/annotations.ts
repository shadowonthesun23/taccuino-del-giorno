import type { DatiTaccuino } from './types';
import { sanitizeAuthorDescription } from './author-description.ts';

export type AnnotationMode = 'off' | 'auto' | 'manual';
export type AnnotationStyle = 'underline' | 'highlight';
export type DailyAnnotation = {
  target: string;
  text: string;
  occurrence: number;
  style: AnnotationStyle;
};
export type DailyAnnotationSets = { auto: DailyAnnotation[]; manual: DailyAnnotation[] };

type Content = Partial<DatiTaccuino>;
type TargetEntry = { target: string; section: string; label: string; text: string };

export const MAX_ANNOTATION_TEXT = 80;

export function annotationMode(value: unknown): AnnotationMode {
  return value === 'auto' || value === 'manual' ? value : 'off';
}

export function annotationTargets(day: Content): TargetEntry[] {
  const entries: TargetEntry[] = [
    { target: 'breve_descrizione', section: 'autore', label: 'Figura · biografia', text: sanitizeAuthorDescription(day.breve_descrizione ?? '') },
    { target: 'citazione.testo', section: 'citazione', label: 'Citazione', text: day.citazione?.testo ?? '' },
    { target: 'parola_giorno.definizione', section: 'parola', label: 'Parola · definizione', text: day.parola_giorno?.definizione ?? '' },
    { target: 'parola_giorno.etimologia', section: 'parola', label: 'Parola · etimologia', text: day.parola_giorno?.etimologia ?? '' },
    { target: 'parola_giorno.esempio', section: 'parola', label: 'Parola · esempio', text: day.parola_giorno?.esempio ?? '' },
    { target: 'parola_giorno.nota', section: 'parola', label: 'Parola · nota', text: (day.parola_giorno?.nota ?? '').replace(/\s+/gu, ' ').trim() },
    { target: 'poesia.testo', section: 'poesia', label: 'Poesia', text: day.poesia?.testo ?? '' },
    { target: 'poesia.nota', section: 'poesia', label: 'Poesia · nota', text: day.poesia?.nota ?? '' },
    { target: 'bibbia.testo', section: 'bibbia', label: 'Bibbia', text: day.bibbia?.testo ?? '' },
    { target: 'bibbia.nota', section: 'bibbia', label: 'Bibbia · nota', text: day.bibbia?.nota ?? '' },
    { target: 'musica.motivo', section: 'musica', label: 'Musica · motivo', text: day.musica?.motivo ?? '' },
    { target: 'traccia_giorno.description', section: 'traccia', label: 'Traccia · descrizione', text: day.traccia_giorno?.enabled ? day.traccia_giorno.description ?? '' : '' },
  ];
  day.avvenimenti?.forEach((text, index) => entries.push({
    target: `avvenimenti.${index}`, section: 'avvenimenti', label: `Avvenimento ${index + 1}`, text,
  }));
  day.santi?.forEach((saint, index) => entries.push({
    target: `santi.${index}.biografia`, section: 'santi', label: `Santo ${index + 1} · biografia`, text: saint.biografia,
  }));
  return entries;
}

export function annotationTarget(day: Content, target: string): TargetEntry | undefined {
  return annotationTargets(day).find((entry) => entry.target === target);
}

export function occurrenceStart(source: string, text: string, occurrence: number): number {
  if (!text || !Number.isInteger(occurrence) || occurrence < 0) return -1;
  let from = 0;
  for (let index = 0; index <= occurrence; index += 1) {
    const found = source.indexOf(text, from);
    if (found < 0) return -1;
    if (index === occurrence) return found;
    from = found + text.length;
  }
  return -1;
}

export function occurrenceAtSelection(source: string, start: number, end: number): number {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.length || start >= end) return -1;
  const text = source.slice(start, end);
  if (!text.trim() || text.length > MAX_ANNOTATION_TEXT) return -1;
  let occurrence = 0;
  for (let at = source.indexOf(text); at >= 0; at = source.indexOf(text, at + text.length)) {
    if (at === start) return occurrence;
    occurrence += 1;
  }
  return -1;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function parseAnnotation(value: unknown): DailyAnnotation | null {
  const record = asRecord(value);
  if (typeof record.target !== 'string' || typeof record.text !== 'string'
    || record.text.length > MAX_ANNOTATION_TEXT || !record.text.trim()
    || !Number.isInteger(record.occurrence) || (record.occurrence as number) < 0
    || (record.style !== 'underline' && record.style !== 'highlight')) return null;
  return {
    target: record.target,
    text: record.text,
    occurrence: record.occurrence as number,
    style: record.style,
  };
}

export function annotationKey(annotation: DailyAnnotation): string {
  return JSON.stringify([annotation.target, annotation.text, annotation.occurrence, annotation.style]);
}

export function isRenderableAnnotation(day: Content, annotation: DailyAnnotation): boolean {
  const target = annotationTarget(day, annotation.target);
  return Boolean(target && occurrenceStart(target.text, annotation.text, annotation.occurrence) >= 0);
}

export function sanitizeAnnotationSets(value: unknown): DailyAnnotationSets {
  const record = asRecord(value);
  const read = (key: 'auto' | 'manual') => Array.isArray(record[key])
    ? record[key].slice(0, key === 'auto' ? 6 : 100).map(parseAnnotation).filter((item): item is DailyAnnotation => item !== null)
    : [];
  return { auto: read('auto'), manual: read('manual') };
}

export function activeAnnotations(day: Content & { annotation_mode?: unknown; annotations?: unknown }, language: string): DailyAnnotation[] {
  if (language !== 'IT') return [];
  const mode = annotationMode(day.annotation_mode);
  if (mode === 'off') return [];
  return sanitizeAnnotationSets(day.annotations)[mode].filter((item) => isRenderableAnnotation(day, item));
}

export function validateManualAnnotation(day: Content, value: unknown): DailyAnnotation | null {
  const item = parseAnnotation(value);
  return item && isRenderableAnnotation(day, item) ? item : null;
}

export function validateAutomaticProposals(day: Content, value: unknown): DailyAnnotation[] {
  if (!Array.isArray(value)) return [];
  const result: DailyAnnotation[] = [];
  const sections = new Set<string>();
  const seen = new Set<string>();
  let highlights = 0;
  for (const proposal of value.slice(0, 50)) {
    if (result.length >= 6) break;
    const record = asRecord(proposal);
    const target = typeof record.target === 'string' ? annotationTarget(day, record.target) : undefined;
    const text = record.text;
    if (!target || typeof text !== 'string' || !text.trim() || text.length > MAX_ANNOTATION_TEXT
      || (record.style !== 'underline' && record.style !== 'highlight') || sections.has(target.section)) continue;
    const occurrence = Number.isInteger(record.occurrence) ? record.occurrence as number : 0;
    const item = validateManualAnnotation(day, { target: target.target, text, occurrence, style: record.style });
    if (!item || seen.has(annotationKey(item)) || (item.style === 'highlight' && highlights >= 2)) continue;
    result.push(item);
    sections.add(target.section);
    seen.add(annotationKey(item));
    if (item.style === 'highlight') highlights += 1;
  }
  return result;
}

export function replaceAnnotationSet(value: unknown, kind: 'auto' | 'manual', items: DailyAnnotation[]): DailyAnnotationSets {
  return { ...sanitizeAnnotationSets(value), [kind]: items };
}
