import {
  getMuseumCuratorialJourney,
  museumCuratorialDetailToObservation,
  type MuseumCuratorialDetail,
} from './museum-curatorial-archive.ts';
import type { MuseumGuidedObservation } from './museum-guided-observation.ts';
import type { LanguageCode } from './types.ts';

export interface CachedMuseumObservation {
  detail?: MuseumGuidedObservation;
  details?: MuseumGuidedObservation[];
}

export interface MuseumCuratorialObservationPayload {
  available?: boolean;
  detail?: MuseumCuratorialDetail | null;
  details?: MuseumCuratorialDetail[];
}

export function getMuseumCuratorialObservationCacheKey(artworkId: string, imageUrl: string, language: LanguageCode = 'IT'): string {
  return `${artworkId}\u0000${imageUrl}${language === 'IT' ? '' : `\u0000${language}`}`;
}

export function resolveMuseumCuratorialObservationPayload(
  payload: MuseumCuratorialObservationPayload,
  artworkId: string,
  imageUrl: string,
  legacyFallback?: MuseumGuidedObservation,
): CachedMuseumObservation {
  const converted = museumCuratorialDetailToObservation(payload.detail, imageUrl);
  const detail = payload.available ? converted : converted ?? legacyFallback;
  const details = getMuseumCuratorialJourney(
    payload.details ?? (payload.detail ? [payload.detail] : []), artworkId, imageUrl,
  ).flatMap(record => museumCuratorialDetailToObservation(record, imageUrl, true) ?? []);

  return { detail, details: details.length ? details : undefined };
}

interface PendingRequest<T> {
  controller: AbortController;
  consumers: number;
  releaseVersion: number;
  promise: Promise<T>;
}

/** Deduplicates artwork reads, caches completed payloads, and aborts abandoned reads. */
export function createMuseumCuratorialRequestCache<T>(timeoutMs = 3000) {
  const values = new Map<string, T>();
  const requests = new Map<string, PendingRequest<T>>();

  return {
    get(artworkId: string, imageUrl: string, language: LanguageCode = 'IT'): T | undefined {
      return values.get(getMuseumCuratorialObservationCacheKey(artworkId, imageUrl, language));
    },

    acquire(
      artworkId: string,
      imageUrl: string,
      load: (signal: AbortSignal) => Promise<T>,
      language: LanguageCode = 'IT',
    ): { promise: Promise<T>; release: () => void } {
      const key = getMuseumCuratorialObservationCacheKey(artworkId, imageUrl, language);
      const cached = values.get(key);
      if (cached !== undefined) return { promise: Promise.resolve(cached), release: () => undefined };

      let request = requests.get(key);
      if (!request) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        request = {
          controller,
          consumers: 0,
          releaseVersion: 0,
          promise: Promise.resolve()
            .then(() => load(controller.signal))
            .then(value => {
              if (!controller.signal.aborted) values.set(key, value);
              return value;
            })
            .finally(() => {
              clearTimeout(timeout);
              if (requests.get(key) === request) requests.delete(key);
            }),
        };
        requests.set(key, request);
      }

      request.consumers += 1;
      request.releaseVersion += 1;
      let released = false;

      return {
        promise: request.promise,
        release: () => {
          if (released) return;
          released = true;
          request!.consumers = Math.max(0, request!.consumers - 1);
          if (request!.consumers > 0) return;

          const releaseVersion = ++request!.releaseVersion;
          queueMicrotask(() => {
            if (request!.consumers !== 0 || request!.releaseVersion !== releaseVersion) return;
            request!.controller.abort();
            if (requests.get(key) === request) requests.delete(key);
          });
        },
      };
    },
  };
}
