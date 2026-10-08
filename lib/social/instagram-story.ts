import { getDayOfYearInfo, getSeason } from '../date-utils.ts';
import { isValidIsoDate } from '../manual-day.ts';
import { getCanonicalSiteLabel } from '../public-urls.ts';
import type { InstagramDay } from './instagram';

export const INSTAGRAM_STORY = { width: 1080, height: 1920 } as const;
export type StoryFraming = { x: number; y: number; zoom: number };
export const DEFAULT_STORY_FRAMING: StoryFraming = { x: 50, y: 50, zoom: 1 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function normalizeStoryFraming(framing: StoryFraming): StoryFraming {
  return {
    x: clamp(Number.isFinite(framing.x) ? framing.x : 50, 0, 100),
    y: clamp(Number.isFinite(framing.y) ? framing.y : 50, 0, 100),
    zoom: clamp(Number.isFinite(framing.zoom) ? framing.zoom : 1, 1, 3),
  };
}

export function storyImageGeometry(width: number, height: number, input: StoryFraming) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Dimensioni del quadro non valide.');
  }
  const framing = normalizeStoryFraming(input);
  const scale = Math.max(INSTAGRAM_STORY.width / width, INSTAGRAM_STORY.height / height) * framing.zoom;
  const renderedWidth = width * scale;
  const renderedHeight = height * scale;
  return {
    x: (INSTAGRAM_STORY.width - renderedWidth) * framing.x / 100,
    y: (INSTAGRAM_STORY.height - renderedHeight) * framing.y / 100,
    width: renderedWidth, height: renderedHeight,
  };
}

/** Pointer deltas are converted from the scaled preview to the canonical canvas. */
export function dragStoryFraming(
  dimensions: { width: number; height: number }, start: StoryFraming,
  delta: { x: number; y: number }, previewWidth: number,
) {
  if (previewWidth <= 0) return normalizeStoryFraming(start);
  const rect = storyImageGeometry(dimensions.width, dimensions.height, start);
  const scale = INSTAGRAM_STORY.width / previewWidth;
  return normalizeStoryFraming({
    ...start,
    x: rect.width > INSTAGRAM_STORY.width ? start.x - delta.x * scale / (rect.width - INSTAGRAM_STORY.width) * 100 : start.x,
    y: rect.height > INSTAGRAM_STORY.height ? start.y - delta.y * scale / (rect.height - INSTAGRAM_STORY.height) * 100 : start.y,
  });
}

export function instagramStoryFilename(date: string) {
  if (!isValidIsoDate(date)) throw new Error('Data della Story non valida.');
  return `instagram-story-${date}.jpg`;
}

/** Remount only when the selected date or visible artwork changes, invalidating cached exports. */
export function instagramStoryIdentity(day: Pick<InstagramDay, 'date' | 'seasonalArtwork'>) {
  const artwork = day.seasonalArtwork;
  return JSON.stringify([day.date, artwork?.id, artwork?.imageUrl, artwork?.title, artwork?.artist, artwork?.year]);
}

/** No resolver, fetch or secondary editorial content: retain the exact /social artwork reference. */
export function instagramStoryContent(day: Pick<InstagramDay, 'date' | 'seasonalArtwork'>) {
  if (!isValidIsoDate(day.date)) throw new Error('Data della Story non valida.');
  if (!day.seasonalArtwork) return null;
  const seasons = { spring: 'Primavera', summer: 'Estate', autumn: 'Autunno', winter: 'Inverno' };
  const count = getDayOfYearInfo(day.date);
  return {
    artwork: day.seasonalArtwork, date: day.date,
    dateLabel: new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${day.date}T12:00:00Z`)),
    seasonLabel: `${seasons[getSeason(day.date)]} · ${count.day}/${count.total}`,
    signature: 'Il giorno da custodire', website: getCanonicalSiteLabel(),
  };
}

/** One prepared file per composition; repeated requests share the same in-flight rasterization. */
export function createStoryPreparation() {
  let revision = 0;
  let file: File | null = null;
  let pending: Promise<File> | null = null;
  return {
    invalidate() { revision += 1; file = null; pending = null; },
    current() { return file; },
    prepare(render: () => Promise<Blob>, date: string): Promise<File> {
      if (file) return Promise.resolve(file);
      if (pending) return pending;
      const filename = instagramStoryFilename(date);
      const capturedRevision = revision;
      const job = Promise.resolve().then(render).then(blob => {
        if (revision !== capturedRevision) throw new DOMException('Composizione cambiata.', 'AbortError');
        if (blob.type !== 'image/jpeg' || !blob.size) throw new Error('Il file della Story non è valido.');
        file = new File([blob], filename, { type: 'image/jpeg' });
        return file;
      }).finally(() => { if (pending === job) pending = null; });
      pending = job;
      return job;
    },
  };
}
