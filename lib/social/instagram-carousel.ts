export const INSTAGRAM_MASTER = { width: 2160, height: 1350 } as const;
export const INSTAGRAM_SLIDE = { width: 1080, height: 1350 } as const;

export type InstagramCarouselVariant = 'classic' | 'quote';
export const INSTAGRAM_CAROUSEL_VARIANT_KEY = 'day-atlas:instagram-carousel-variant';

/** Keep an exact prefix of the saved quote; only shorten at sentence or word boundaries. */
export function instagramQuoteExcerpt(value: string | undefined, limit = 220) {
  const text = value?.trim().replace(/\s+/gu, ' ') || '';
  if (text.length <= limit) return text;
  const prefix = text.slice(0, Math.max(0, limit - 1));
  const sentence = /[.!?](?=\s|$)/gu;
  const endings = Array.from(prefix.matchAll(sentence));
  const end = endings.at(-1)?.index;
  if (end !== undefined && end >= limit / 2) return prefix.slice(0, end + 1);
  const boundary = prefix.lastIndexOf(' ');
  return boundary > 0 ? `${prefix.slice(0, boundary).replace(/[,;:–—-]+$/u, '')}…` : '…';
}

export function instagramSlideCrops() {
  return [0, INSTAGRAM_SLIDE.width].map((x) => ({ x, y: 0, ...INSTAGRAM_SLIDE }));
}

export type InstagramFraming = { x: number; y: number; zoom: number };
export const DEFAULT_INSTAGRAM_FRAMING: InstagramFraming = { x: 50, y: 50, zoom: 1 };
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** One deterministic cover rectangle spanning the whole master, never one per slide. */
export function instagramImageGeometry(width: number, height: number, framing: InstagramFraming) {
  if (width <= 0 || height <= 0) throw new Error('Dimensioni immagine non valide.');
  const scale = Math.max(INSTAGRAM_MASTER.width / width, INSTAGRAM_MASTER.height / height)
    * clamp(framing.zoom, 1, 3);
  const renderedWidth = width * scale;
  const renderedHeight = height * scale;
  return {
    x: (INSTAGRAM_MASTER.width - renderedWidth) * clamp(framing.x, 0, 100) / 100,
    y: (INSTAGRAM_MASTER.height - renderedHeight) * clamp(framing.y, 0, 100) / 100,
    width: renderedWidth,
    height: renderedHeight,
  };
}

export function instagramFilenames(date: string) {
  return [`instagram-${date}-01.jpg`, `instagram-${date}-02.jpg`];
}
