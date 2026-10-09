import { NextResponse } from 'next/server';
import { getLegacyMuseumCuratorialDetails, getMuseumCuratorialJourney, museumCuratorialRowFromDatabase } from '@/lib/museum-curatorial-archive';
import { getMuseumObservationDemo } from '@/lib/museum-observation-demo';
import { getMuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { getSeasonalArtworkById } from '@/lib/seasonal-artwork';
import { readSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import { createAdminClient } from '@/lib/supabase/admin';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const artworkId = new URL(request.url).searchParams.get('artworkId')?.trim() ?? '';
  if (!/^[a-z0-9][a-z0-9-]{2,127}$/u.test(artworkId)) {
    return NextResponse.json({ available: true, detail: null, details: [] }, { status: 400, headers: NO_STORE });
  }
  const { config } = await readSeasonalArtworkConfig();
  const artwork = getSeasonalArtworkById(artworkId, config);
  const legacy = artwork ? getMuseumGuidedObservation(artworkId, artwork.imageUrl) : undefined;
  if (process.env.NODE_ENV === 'development' && new URL(request.url).searchParams.get('museumObservationDemo') === '1' && artwork) {
    const details = getMuseumObservationDemo(artworkId, artwork.imageUrl);
    if (details.length) return NextResponse.json({ available: true, detail: details[0], details }, { headers: NO_STORE });
  }
  try {
    const { data, error } = await createAdminClient().from('museum_curatorial_details')
      .select('*').eq('artwork_id', artworkId);
    if (error) throw error;
    const details = artwork ? getMuseumCuratorialJourney((data ?? []).map((row) => museumCuratorialRowFromDatabase(row as Record<string, unknown>)), artworkId, artwork.imageUrl) : [];
    const prototype = !data?.length ? getLegacyMuseumCuratorialDetails().find((record) => record.artworkId === artworkId) : undefined;
    const fallback = prototype && artwork && prototype.referenceImage.src === artwork.imageUrl ? prototype : null;
    if (!details.length && fallback) details.push(fallback);
    return NextResponse.json({ available: true, detail: details[0] ?? null, details }, { headers: NO_STORE });
  } catch {
    const prototype = getLegacyMuseumCuratorialDetails().find((detail) => detail.artworkId === artworkId);
    const fallback = prototype && artwork && prototype.referenceImage.src === artwork.imageUrl ? prototype : null;
    return NextResponse.json({ available: false, detail: fallback ?? legacy ?? null, details: fallback ? [fallback] : [] }, { headers: NO_STORE });
  }
}
