import { CELESTIAL_EVENTS_2026, type CelestialEvent } from './celestial-events-2026.ts';
import type { LanguageCode } from './types';

const locales: Record<LanguageCode, string> = { IT: 'it-IT', EN: 'en-GB', FR: 'fr-FR', DE: 'de-DE', ES: 'es-ES', PT: 'pt-PT' };

export interface SelectedCelestialEvent { event: CelestialEvent; context: 'today' | 'upcoming' }

/** Date-only comparison, independent of the device clock and timezone.
 * Only the selected month and its immediate successor are eligible.
 */
export function selectCelestialEvent(dateIso: string, catalog: readonly CelestialEvent[] = CELESTIAL_EVENTS_2026): SelectedCelestialEvent | null {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(dateIso)) return null;
  const selected = new Date(`${dateIso}T12:00:00Z`);
  if (!Number.isFinite(selected.getTime()) || selected.toISOString().slice(0, 10) !== dateIso) return null;
  const today = catalog.filter(event => event.startDate <= dateIso && event.endDate >= dateIso)
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0];
  if (today) return { event: today, context: 'today' };
  const cutoff = new Date(Date.UTC(selected.getUTCFullYear(), selected.getUTCMonth() + 2, 1)).toISOString().slice(0, 10);
  const next = catalog.filter(event => event.startDate > dateIso && event.startDate < cutoff)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || b.priority - a.priority || a.id.localeCompare(b.id))[0];
  return next ? { event: next, context: 'upcoming' } : null;
}

export function formatCelestialEventDate(event: CelestialEvent, language: LanguageCode): string {
  const formatter = new Intl.DateTimeFormat(locales[language], { day: 'numeric', month: 'long', timeZone: 'Europe/Rome' });
  const start = new Date(`${event.startDate}T12:00:00Z`);
  const end = new Date(`${event.endDate}T12:00:00Z`);
  return event.startDate === event.endDate ? formatter.format(start) : formatter.formatRange(start, end);
}

/** Optional maximum time, never an assertion of local observing conditions.
 * Opposition instants are retained in the catalog but omitted as unhelpful here.
 */
export function formatCelestialEventTime(event: CelestialEvent, language: LanguageCode): string | null {
  if (!event.peakUtc || event.type === 'opposition') return null;
  const formatter = new Intl.DateTimeFormat(locales[language], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Rome' });
  const start = formatter.format(new Date(event.peakUtc));
  return `${event.approximate ? '≈ ' : ''}${start}${event.peakEndUtc ? `–${formatter.format(new Date(event.peakEndUtc))}` : ''}`;
}
