import 'server-only';

import {
  EMPTY_SEASONAL_ARTWORK_CONFIG,
  sanitizeSeasonalArtworkConfig,
  type SeasonalArtworkConfig,
} from '@/lib/seasonal-artwork';
import { createAdminClient } from '@/lib/supabase/admin';

export interface SeasonalArtworkConfigRead {
  config: SeasonalArtworkConfig;
  storageReady: boolean;
}

export async function readSeasonalArtworkConfig(): Promise<SeasonalArtworkConfigRead> {
  try {
    const { data, error } = await createAdminClient()
      .from('site_settings')
      .select('seasonal_artwork_config')
      .eq('id', 'global')
      .maybeSingle();

    if (error) {
      console.error('[seasonal-artwork] Impossibile leggere la configurazione persistita.', error);
      return { config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: false };
    }

    return {
      config: sanitizeSeasonalArtworkConfig(data?.seasonal_artwork_config),
      storageReady: true,
    };
  } catch (error) {
    console.error('[seasonal-artwork] Errore inatteso nella lettura.', error);
    return { config: EMPTY_SEASONAL_ARTWORK_CONFIG, storageReady: false };
  }
}

export async function getSeasonalArtworkConfig(): Promise<SeasonalArtworkConfig> {
  return (await readSeasonalArtworkConfig()).config;
}
