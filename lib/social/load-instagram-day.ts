import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { applyEditorialContentOverrides, sanitizeEditorialContentOverrides } from '@/lib/editorial-content';
import { getAuthorMetadata } from '@/lib/author-metadata';
import { getSeason } from '@/lib/date-utils';
import { getSeasonalArtwork } from '@/lib/seasonal-artwork';
import { getSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import type { DatiTaccuino } from '@/lib/types';
import type { InstagramDay } from './instagram';

/** Saved Day Atlas rows and the same override/metadata/seasonal resolvers as Editor and home. Read-only. */
export async function loadInstagramDay(date: string): Promise<InstagramDay | null> {
  const supabase = createAdminClient();
  const { data: row, error } = await supabase.from('contenuti_giornalieri').select('*').eq('data', date).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const [content, metadata, config] = await Promise.all([
    row.generation_mode === 'manual' ? Promise.resolve(null)
      : supabase.from('editorial_content_overrides').select('overrides').eq('data', date).maybeSingle(),
    getAuthorMetadata(row.autore_giorno || ''),
    getSeasonalArtworkConfig(),
  ]);
  if (content?.error) throw content.error;
  const data = row.generation_mode === 'manual' ? row as DatiTaccuino
    : applyEditorialContentOverrides(row as DatiTaccuino, sanitizeEditorialContentOverrides(content?.data?.overrides));
  return {
    date, data,
    authorMetadata: {
      ...metadata,
      birthDate: metadata.birthDate ?? data.autore_data_nascita ?? null,
      deathDate: metadata.deathDate ?? data.autore_data_decesso ?? null,
    },
    seasonalArtwork: getSeasonalArtwork(getSeason(date), date, config) ?? null,
  };
}
