import type { ApodData } from './types.ts';

export const NASA_APOD_ENDPOINT = 'https://science.nasa.gov/wp-json/wp/v2/apod-basic';

export type NasaApodPayload = {
  date?: string;
  media_type?: string;
  url?: string;
  permalink?: string;
  hdurl?: string;
  thumbnail_url?: string;
  credit?: string;
  copyright?: string;
  title?: string;
  explanation?: string;
  alt?: string;
};

export function isValidApodDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

export function buildNasaApodRequestUrl(date: string, apiKey?: string, lookup: 'date' | 'query' = 'date'): string {
  const url = new URL(NASA_APOD_ENDPOINT);
  if (lookup === 'date' && isValidApodDate(date)) {
    url.pathname = `${url.pathname.replace(/\/$/u, '')}/${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}`;
  } else {
    url.searchParams.set('date', date);
  }
  if (apiKey) url.searchParams.set('api_key', apiKey);
  return url.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isDirectImageUrl(value: unknown): value is string {
  if (!isHttpsUrl(value)) return false;
  try {
    return /\.(?:apng|avif|gif|jpe?g|png|webp)(?:$|[?#])/iu.test(new URL(value).href);
  } catch {
    return false;
  }
}

/** Validates the client-facing APOD shape without changing the received object. */
export function isValidApodData(value: unknown): value is ApodData {
  if (!isRecord(value)
    || typeof value.date !== 'string'
    || !isValidApodDate(value.date)
    || typeof value.media_type !== 'string'
    || !value.media_type.trim()) return false;

  const hasTitle = [value.title_en, value.title_it].some((title) => typeof title === 'string' && title.trim());
  const hasExplanation = [value.explanation_en, value.explanation_it].some((explanation) =>
    typeof explanation === 'string' && explanation.trim(),
  );
  if (!hasTitle || !hasExplanation) return false;

  if (value.media_type === 'image') return isHttpsUrl(value.url);
  if (value.media_type === 'video') {
    return isHttpsUrl(value.thumbnail_url) || isHttpsUrl(value.permalink) || isHttpsUrl(value.url);
  }
  return false;
}

/** Selects and validates an APOD record before any mapping, translation, or caching. */
export function normalizeNasaApodPayload(value: unknown, requestedDate: string): NasaApodPayload | null {
  if (!isValidApodDate(requestedDate)) return null;
  const candidate = Array.isArray(value)
    ? value.find((item) => isRecord(item) && item.date === requestedDate)
    : value;
  if (!isRecord(candidate)) return null;

  const date = typeof candidate.date === 'string' ? candidate.date.trim() : '';
  const title = typeof candidate.title === 'string' ? candidate.title.trim() : '';
  const explanation = typeof candidate.explanation === 'string' ? candidate.explanation.trim() : '';
  const mediaType = typeof candidate.media_type === 'string' ? candidate.media_type.trim().toLowerCase() : '';
  const hdurl = isHttpsUrl(candidate.hdurl) ? candidate.hdurl.trim() : '';
  const directImageUrl = isDirectImageUrl(candidate.url) ? candidate.url.trim() : '';
  const permalink = isHttpsUrl(candidate.permalink) ? candidate.permalink.trim() : '';
  const payloadUrl = isHttpsUrl(candidate.url) ? candidate.url.trim() : '';
  const thumbnailUrl = isHttpsUrl(candidate.thumbnail_url) ? candidate.thumbnail_url.trim() : '';

  if (!isValidApodDate(date) || date !== requestedDate || !title || !explanation) return null;
  if (!['image', 'video', 'iframe'].includes(mediaType)) return null;
  if (mediaType === 'image' && !hdurl && !directImageUrl && !thumbnailUrl) return null;
  if (mediaType !== 'image' && !permalink && !payloadUrl && !thumbnailUrl) return null;

  return {
    date,
    media_type: mediaType,
    title,
    explanation,
    url: directImageUrl || payloadUrl || undefined,
    permalink: permalink || undefined,
    hdurl: hdurl || undefined,
    thumbnail_url: thumbnailUrl || undefined,
    credit: typeof candidate.credit === 'string' ? candidate.credit : undefined,
    copyright: typeof candidate.copyright === 'string' ? candidate.copyright : undefined,
    alt: typeof candidate.alt === 'string' ? candidate.alt : undefined,
  };
}

export function mapNasaApodPayload(payload: NasaApodPayload) {
  return {
    date: payload.date ?? '',
    media_type: payload.media_type ?? 'image',
    // On the WordPress endpoint `url` may be an article; `hdurl` is preferred.
    url: payload.hdurl ?? (isDirectImageUrl(payload.url)
      ? payload.url
      : payload.media_type === 'image' ? payload.thumbnail_url ?? '' : ''),
    hdurl: payload.hdurl,
    thumbnail_url: payload.thumbnail_url,
    permalink: payload.permalink || payload.url || '',
    copyright: payload.credit || payload.copyright,
    alt: payload.alt,
    title: payload.title ?? '',
    explanation: payload.explanation ?? '',
  };
}

export function getApodOriginalResolutionUrl(apod: {
  hdurl?: string;
  permalink?: string;
  url?: string;
}): string {
  return apod.hdurl || apod.permalink || apod.url || '';
}
