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

export function buildNasaApodRequestUrl(date: string, apiKey?: string): string {
  const url = new URL(NASA_APOD_ENDPOINT);
  url.searchParams.set('date', date);
  if (apiKey) url.searchParams.set('api_key', apiKey);
  return url.toString();
}

export function mapNasaApodPayload(payload: NasaApodPayload) {
  return {
    date: payload.date ?? '',
    media_type: payload.media_type ?? 'image',
    // The new API's `url` is a page URL. Only hdurl is used as an image.
    url: payload.hdurl ?? '',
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
