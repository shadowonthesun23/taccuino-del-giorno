import { getRomeDateIso } from './date-utils.ts';

export const ITALIAN_MONTH_SLUGS = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
] as const;

/** Public Italian names map to the existing Home anchors. */
export const PUBLIC_DAY_SECTIONS = {
  autore: 'autore', citazione: 'citazione', parola: 'parola', poesia: 'poesia',
  bibbia: 'bibbia', santo: 'santi', 'accadde-oggi': 'avvenimenti',
} as const;
export type PublicDaySection = keyof typeof PUBLIC_DAY_SECTIONS;
export type PublicDayAnchor = (typeof PUBLIC_DAY_SECTIONS)[PublicDaySection];
export type PublicDayRouteSection = PublicDaySection | 'museo';
export interface PublicDayLocation { date: string; section?: PublicDayRouteSection }

export const SHARE_DAY_SECTIONS = {
  poem: 'poesia', bible: 'bibbia', quote: 'citazione', word: 'parola', saint: 'santo',
} as const satisfies Record<string, PublicDaySection>;

/** Gregorian validation without Date.UTC's special handling of years 00–99. */
export function isValidIsoDay(date: unknown): date is string {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

export function isoToPublicDaySlug(date: string): string {
  if (!isValidIsoDay(date)) throw new Error('Data Day Atlas non valida.');
  const [year, month, day] = date.split('-');
  return `${Number(day)}-${ITALIAN_MONTH_SLUGS[Number(month) - 1]}-${year}`;
}

export function publicDaySlugToIso(slug: unknown): string | null {
  if (typeof slug !== 'string') return null;
  const match = /^([1-9]|[12]\d|3[01])-([a-z]+)-(\d{4})$/u.exec(slug);
  if (!match) return null;
  const month = ITALIAN_MONTH_SLUGS.indexOf(match[2] as (typeof ITALIAN_MONTH_SLUGS)[number]) + 1;
  const date = `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  return isValidIsoDay(date) ? date : null;
}

export function isPublicDaySection(section: unknown): section is PublicDaySection {
  return typeof section === 'string' && Object.hasOwn(PUBLIC_DAY_SECTIONS, section);
}

export function publicSectionForAnchor(anchor: string): PublicDaySection | undefined {
  return (Object.keys(PUBLIC_DAY_SECTIONS) as PublicDaySection[])
    .find(section => PUBLIC_DAY_SECTIONS[section] === anchor);
}

export function parsePublicDayPath(pathname: string): PublicDayLocation | null {
  const match = /^\/([^/]+)(?:\/([^/]+))?\/?$/u.exec(pathname);
  if (!match) return null;
  const date = publicDaySlugToIso(match[1]);
  if (!date || (match[2] !== undefined && match[2] !== 'museo' && !isPublicDaySection(match[2]))) return null;
  return { date, ...(match[2] ? { section: match[2] as PublicDayRouteSection } : {}) };
}

export function getPublicDayPath(date: string, section?: PublicDayRouteSection): string {
  if (section !== undefined && section !== 'museo' && !isPublicDaySection(section)) throw new Error('Sezione Day Atlas non valida.');
  return `/${isoToPublicDaySlug(date)}${section ? `/${section}` : ''}`;
}

export function getPublicMuseumPath(date: string): string { return getPublicDayPath(date, 'museo'); }
export function isPublicMuseumPath(pathname: string): boolean { return parsePublicDayPath(pathname)?.section === 'museo'; }

const DEFAULT_CANONICAL_BASE_URL = 'https://dayatlas.vercel.app';

/** Explicit public configuration only; request hosts and Vercel preview hosts never determine exports. */
export function getCanonicalBaseUrl(configured = process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL): string {
  try {
    const url = new URL(configured ?? DEFAULT_CANONICAL_BASE_URL);
    const host = url.hostname.toLowerCase().replace(/\.$/u, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/'
      || url.search || url.hash || !host.includes('.') || host.includes(':')
      || /^\d+\.\d+\.\d+\.\d+$/u.test(host)
      || /(?:^|\.)(?:localhost|local|lan|internal|home|home\.arpa)$/u.test(host)) {
      return DEFAULT_CANONICAL_BASE_URL;
    }
    return url.origin;
  } catch { return DEFAULT_CANONICAL_BASE_URL; }
}

export function getCanonicalDayUrl(date: string, section?: PublicDaySection): string {
  return `${getCanonicalBaseUrl()}${getPublicDayPath(date, section)}`;
}

export function getCanonicalMuseumUrl(date: string): string {
  return `${getCanonicalBaseUrl()}${getPublicMuseumPath(date)}`;
}

/** Existing watermark typography omits the scheme; navigation URLs remain independent. */
export function getCanonicalSiteLabel(): string {
  return getCanonicalBaseUrl().replace(/^https:\/\//u, '');
}

export function getPublicShareUrl(type: keyof typeof SHARE_DAY_SECTIONS, date: string): string {
  return getCanonicalDayUrl(date, SHARE_DAY_SECTIONS[type]);
}

/** The route supplies ISO directly; legacy queries/hashes remain a read-compatible entry point. */
export function getHomeDayEntry(href: string, initial?: PublicDayLocation): { date: string | null; anchor?: PublicDayAnchor } {
  const url = new URL(href);
  const publicDay = initial ?? parsePublicDayPath(url.pathname);
  if (publicDay) return {
    date: publicDay.date,
    ...(publicDay.section && publicDay.section !== 'museo' ? { anchor: PUBLIC_DAY_SECTIONS[publicDay.section] } : {}),
  };
  const date = url.searchParams.get('data');
  const hash = url.hash.slice(1);
  const section = publicSectionForAnchor(hash) ?? (isPublicDaySection(hash) ? hash : undefined);
  return {
    date: isValidIsoDay(date) ? date : null,
    ...(section ? { anchor: PUBLIC_DAY_SECTIONS[section] } : {}),
  };
}

/** Preserve origin, locale and preview queries; public routes must never retain an obsolete date path. */
export function getHomeDayNavigationUrl(href: string, date: string | null, anchor?: string, today = getRomeDateIso()): string {
  const url = new URL(href);
  if (parsePublicDayPath(url.pathname)) {
    const currentIsMuseum = isPublicMuseumPath(url.pathname);
    url.pathname = getPublicDayPath(date ?? today, currentIsMuseum ? 'museo' : anchor ? publicSectionForAnchor(anchor) : undefined);
    url.searchParams.delete('data');
    url.hash = '';
  } else {
    if (date) url.searchParams.set('data', date);
    else url.searchParams.delete('data');
  }
  return url.href;
}
