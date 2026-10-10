import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { getSeasonalArtworkById, sanitizeSeasonalArtworkConfig } from '@/lib/seasonal-artwork';
import { createAdminClient } from '@/lib/supabase/admin';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function authorize(request: Request) {
  const result = await getEditorAuthorization(request);
  return result.ok ? result : new Response(result.message, { status: result.status, headers: NO_STORE });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUploadedArtworkId(value: unknown): value is string {
  return typeof value === 'string' && /^seasonal-[a-z0-9][a-z0-9-]{2,127}$/u.test(value);
}

async function readUploadedArtwork(artworkId: string) {
  const supabase = createAdminClient();
  const { data, error } = await supabase.from('site_settings')
    .select('seasonal_artwork_config').eq('id', 'global').maybeSingle();
  if (error) throw error;
  const config = sanitizeSeasonalArtworkConfig(data?.seasonal_artwork_config);
  const override = config.artworks[artworkId];
  const artwork = getSeasonalArtworkById(artworkId, config);
  if (!artwork || !override?.storagePath || !override.season) return null;
  return { artwork, config };
}

export async function GET(request: Request) {
  const authorization = await authorize(request);
  if (authorization instanceof Response) return authorization;

  const artworkId = new URL(request.url).searchParams.get('artworkId');
  if (!isUploadedArtworkId(artworkId)) {
    return NextResponse.json({ message: 'Identificativo dell’opera non valido.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const current = await readUploadedArtwork(artworkId);
    if (!current) return NextResponse.json({ message: 'L’opera non è più presente nel catalogo salvato.' }, { status: 404, headers: NO_STORE });
    const { count, error } = await createAdminClient().from('museum_curatorial_details')
      .select('id', { count: 'exact', head: true }).eq('artwork_id', artworkId);
    if (error || count === null) throw error ?? new Error('Conteggio curatoriale non disponibile.');

    return NextResponse.json({
      artwork: { id: current.artwork.id, title: current.artwork.title, artist: current.artwork.artist },
      detailCount: count,
    }, { headers: NO_STORE });
  } catch (error) {
    console.error('[editor/seasonal-artwork/removal] Verifica non riuscita.', error);
    return NextResponse.json({ message: 'Impossibile verificare sul server i dettagli curatorali. La rimozione è stata bloccata.' }, { status: 503, headers: NO_STORE });
  }
}

export async function DELETE(request: Request) {
  const authorization = await authorize(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null);
  if (!isRecord(payload) || !isUploadedArtworkId(payload.artworkId)
    || !Number.isInteger(payload.expectedDetailCount) || (payload.expectedDetailCount as number) < 0) {
    return NextResponse.json({ message: 'Richiesta di rimozione non valida.' }, { status: 400, headers: NO_STORE });
  }

  try {
    const { data, error } = await createAdminClient().rpc('remove_seasonal_uploaded_artwork', {
      p_artwork_id: payload.artworkId,
      p_expected_detail_count: payload.expectedDetailCount,
    });
    if (error) throw error;
    if (!isRecord(data)) throw new Error('Risposta della rimozione non valida.');
    if (data.ok !== true) {
      if (data.reason === 'detail_count_changed') {
        return NextResponse.json({
          message: 'L’Archivio curatoriale è cambiato dopo la verifica. Ricarica il conteggio e conferma di nuovo.',
          currentDetailCount: data.currentDetailCount,
        }, { status: 409, headers: NO_STORE });
      }
      return NextResponse.json({ message: 'L’opera non è più presente nel catalogo salvato.' }, { status: 409, headers: NO_STORE });
    }

    try {
      revalidatePath('/');
      revalidatePath('/social-preview');
    } catch (error) {
      console.error('[editor/seasonal-artwork/removal] Revalidazione non riuscita dopo la transazione.', error);
    }
    return NextResponse.json({
      config: sanitizeSeasonalArtworkConfig(data.config),
      removedCuratorialCount: data.removedCuratorialCount,
    }, { headers: NO_STORE });
  } catch (error) {
    console.error('[editor/seasonal-artwork/removal] Rimozione atomica non riuscita.', error);
    return NextResponse.json({ message: 'Rimozione atomica non riuscita. Il catalogo e i dati curatorali sono rimasti invariati.' }, { status: 503, headers: NO_STORE });
  }
}
