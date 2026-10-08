import { NextResponse } from 'next/server';
import { getLegacyMuseumCuratorialDetails, museumCuratorialRowFromDatabase } from '@/lib/museum-curatorial-archive';
import { getMuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { getSeasonalArtworkById } from '@/lib/seasonal-artwork';
import { readSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import { createAdminClient } from '@/lib/supabase/admin';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const artworkId = new URL(request.url).searchParams.get('artworkId')?.trim() ?? '';
  if (!/^[a-z0-9][a-z0-9-]{2,127}$/u.test(artworkId)) {
    return NextResponse.json({ available: true, detail: null }, { status: 400, headers: NO_STORE });
  }
  const { config } = await readSeasonalArtworkConfig();
  const artwork = getSeasonalArtworkById(artworkId, config);
  const legacy = artwork ? getMuseumGuidedObservation(artworkId, artwork.imageUrl) : undefined;
  try {
    const { data, error } = await createAdminClient().from('museum_curatorial_details')
      .select('*').eq('artwork_id', artworkId).eq('status', 'published').eq('is_primary', true)
      .maybeSingle();
    if (error) throw error;
    const detail = data ? museumCuratorialRowFromDatabase(data as Record<string, unknown>) : undefined;
    const imageMatches = Boolean(detail && artwork && detail.referenceImage.src === artwork.imageUrl);
    return NextResponse.json({ available: true, detail: imageMatches ? detail : null }, { headers: NO_STORE });
  } catch {
    const prototype = getLegacyMuseumCuratorialDetails().find((detail) => detail.artworkId === artworkId);
    const fallback = prototype && artwork && prototype.referenceImage.src === artwork.imageUrl ? prototype : null;
    return NextResponse.json({ available: false, detail: fallback ?? legacy ?? null }, { headers: NO_STORE });
  }
}
