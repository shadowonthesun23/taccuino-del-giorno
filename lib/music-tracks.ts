import { AUDIO_ASSETS, HOME_AMBIENT_METADATA } from './audio-config.ts';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  moment: string;
  audioUrl: string;
  sourceUrl: string;
  sourceName: string;
}

export const MAX_MUSIC_TRACKS = 32;
export const LEGACY_MUSIC_TRACK: MusicTrack = {
  id: 'home-ambient-legacy',
  title: HOME_AMBIENT_METADATA.title,
  artist: HOME_AMBIENT_METADATA.artist,
  moment: 'Stanza di lettura',
  audioUrl: AUDIO_ASSETS.ambience.home!,
  sourceUrl: HOME_AMBIENT_METADATA.sourceUrl,
  sourceName: HOME_AMBIENT_METADATA.sourceLabel,
};

function text(value: unknown, limit: number): string | null {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > limit) return null;
  return value.trim();
}

function safeUrl(value: string, audio = false) {
  if (audio && /^\/audio\/[^?#\\]+(?:[?#].*)?$/.test(value) && !value.includes('..')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function stableId(value: string) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `music-${(hash >>> 0).toString(16)}`;
}

function parseTrack(value: unknown): MusicTrack | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const title = text(record.title, 200);
  const artist = text(record.artist, 200);
  const moment = text(record.moment, 120);
  const audioUrl = text(record.audioUrl, 2048);
  const sourceUrl = text(record.sourceUrl, 2048);
  const sourceName = text(record.sourceName, 80);
  const id = text(record.id, 100);
  if (!title || !audioUrl || artist === null || moment === null || sourceName === null
    || sourceUrl === null || id === null || !safeUrl(audioUrl, true)
    || (sourceUrl && !safeUrl(sourceUrl))) return null;
  return { id: id || stableId(JSON.stringify([audioUrl, title, artist, moment])), title, artist, moment, audioUrl, sourceUrl, sourceName };
}

/** Missing data keeps the existing local track; an explicit empty list stays empty. */
export function normalizeMusicTracks(value: unknown): MusicTrack[] {
  if (value == null) return [{ ...LEGACY_MUSIC_TRACK }];
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.slice(0, MAX_MUSIC_TRACKS).flatMap((entry) => {
    const track = parseTrack(entry);
    if (!track || ids.has(track.id)) return [];
    ids.add(track.id);
    return [track];
  });
}

/** Editor writes are strict: never silently drop an invalid or duplicate entry. */
export function serializeMusicTracks(value: unknown): MusicTrack[] {
  if (!Array.isArray(value) || value.length > MAX_MUSIC_TRACKS) {
    throw new Error(`Inserisci una lista di massimo ${MAX_MUSIC_TRACKS} momenti musicali.`);
  }
  const tracks = normalizeMusicTracks(value);
  if (tracks.length !== value.length) {
    throw new Error('Ogni momento richiede un titolo, un Audio URL https (o /audio/ locale) valido e un ID univoco. La fonte, se presente, deve usare https.');
  }
  return tracks;
}

export function hasMusicMoments(tracks: readonly MusicTrack[]) { return tracks.length > 1; }

export function moveMusicTrack(tracks: readonly MusicTrack[], id: string, direction: -1 | 1) {
  const result = [...tracks];
  const index = result.findIndex((track) => track.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= result.length) return result;
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}
