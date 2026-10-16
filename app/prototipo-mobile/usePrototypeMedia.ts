'use client';

import { useEffect, useState } from 'react';
import type { DatiTaccuino, ReadingMedia, ReadingMediaResult } from '@/lib/types';
import type { SaintArtwork } from '@/lib/saint-artwork';
import { getEditorialPoemMedia, type EditorialMediaOverrides } from '@/lib/editorial-media';

type MediaKey = 'poesia' | 'santi' | 'musica';
type MediaResult = { image: string | null; ready: boolean; poemArtwork?: ReadingMedia | null; saintArtwork?: SaintArtwork | null };

/** Existing Home lookup endpoints; editorial overrides always take precedence. */
export function usePrototypeMedia(data: DatiTaccuino, overrides?: EditorialMediaOverrides) {
  const [automatic, setAutomatic] = useState<Partial<Record<MediaKey, MediaResult>>>({});
  const poet = data.poesia.autore.trim();
  const saint = data.santi[0]?.nome.trim() ?? '';
  const title = data.musica.brano.trim();
  const artist = data.musica.autore.trim();
  const query = data.musica.chiave_ricerca;
  const poemOverride = overrides?.poesia;
  const saintOverride = overrides?.santi;
  const musicOverride = overrides?.musica;

  useEffect(() => {
    const controller = new AbortController();
    const load = async (key: MediaKey, url: string) => {
      let image: string | null = null;
      let poemArtwork: ReadingMedia | null = null;
      let saintArtwork: SaintArtwork | null = null;
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (response.ok && response.status !== 204) {
          if (key === 'poesia') {
            const result = await response.json() as ReadingMediaResult;
            image = result.poesia?.imageUrl || null;
            poemArtwork = result.poesia;
          } else if (key === 'santi') {
            saintArtwork = await response.json() as SaintArtwork;
            image = saintArtwork.imageUrl || null;
          } else {
            const result = await response.json() as { imageUrl?: string };
            image = result.imageUrl || null;
          }
        }
      } catch { /* No invented fallback image when a provider is unavailable. */ }
      if (!controller.signal.aborted) setAutomatic(current => ({ ...current, [key]: { image, ready: true, poemArtwork, saintArtwork } }));
    };
    if (!poemOverride && poet) void load('poesia', `/api/reading-media?autore=${encodeURIComponent(poet)}`);
    if (!saintOverride && saint) void load('santi', `/api/santo-immagine?nome=${encodeURIComponent(saint)}`);
    if (!musicOverride && title && artist) {
      const params = new URLSearchParams({ title, artist });
      if (query) params.set('query', query);
      void load('musica', `/api/music-cover?${params}`);
    }
    return () => controller.abort();
  }, [poet, saint, title, artist, query, poemOverride, saintOverride, musicOverride]);

  const resolve = (key: MediaKey, override: string | undefined, eligible: boolean) => ({
    image: override || automatic[key]?.image || null,
    loading: !override && eligible && !automatic[key]?.ready,
  });
  return {
    poesia: { ...resolve('poesia', poemOverride, Boolean(poet)), artwork: getEditorialPoemMedia(overrides ?? {}, automatic.poesia?.poemArtwork ?? null) },
    santi: { ...resolve('santi', saintOverride, Boolean(saint)), artwork: automatic.santi?.saintArtwork ?? null },
    musica: resolve('musica', musicOverride, Boolean(title && artist)),
  };
}

export type PrototypeMedia = ReturnType<typeof usePrototypeMedia>;
