import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import {
  getSeasonalArtworkStorageUrl,
  isSeasonalArtworkStoragePath,
  SEASONAL_ARTWORK_BUCKET,
  type SeasonalArtworkStorageAsset,
} from '@/lib/seasonal-artwork-storage';
import { validateSeasonalArtworkUpload } from '@/lib/seasonal-artwork-upload';
import { sanitizeSeasonalArtworkConfig } from '@/lib/seasonal-artwork';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

const ARTWORK_ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,100}$/u;

async function requireEditor(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  return authorization;
}

async function readSeasonalConfig() {
  const { data, error } = await createAdminClient()
    .from('site_settings')
    .select('seasonal_artwork_config')
    .eq('id', 'global')
    .maybeSingle();
  if (error) throw error;
  return sanitizeSeasonalArtworkConfig(data?.seasonal_artwork_config);
}

export async function GET(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const artworkId = new URL(request.url).searchParams.get('artworkId') ?? '';
  if (!ARTWORK_ID_PATTERN.test(artworkId)) return new Response('Opera non valida.', { status: 400 });

  const { data, error } = await createAdminClient().storage
    .from(SEASONAL_ARTWORK_BUCKET)
    .list(`seasonal/${artworkId}`, {
      limit: 100,
      sortBy: { column: 'created_at', order: 'desc' },
    });
  if (error) {
    console.error('[editor/seasonal-artwork/assets] Impossibile leggere le versioni.', error);
    return NextResponse.json({ message: 'Impossibile leggere i file Storage.' }, { status: 500 });
  }

  let config;
  try {
    config = await readSeasonalConfig();
  } catch (error) {
    console.error('[editor/seasonal-artwork/assets] Impossibile verificare il catalogo.', error);
    return NextResponse.json({ message: 'Impossibile verificare il catalogo.' }, { status: 500 });
  }
  const currentPaths = new Set(
    Object.values(config.artworks)
      .map((artwork) => artwork.storagePath)
      .filter((path): path is string => Boolean(path)),
  );

  const assets: SeasonalArtworkStorageAsset[] = (data ?? []).flatMap((file) => {
    const path = `seasonal/${artworkId}/${file.name}`;
    if (!isSeasonalArtworkStoragePath(path)) return [];
    const byteSize = typeof file.metadata?.size === 'number' ? file.metadata.size : undefined;
    return [{
      path,
      url: getSeasonalArtworkStorageUrl(path),
      originalName: typeof file.metadata?.originalName === 'string' ? file.metadata.originalName : undefined,
      byteSize,
      isCurrent: currentPaths.has(path),
    }];
  });

  return NextResponse.json({ assets });
}

export async function POST(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ message: 'File WebP mancante.' }, { status: 400 });

  const requestedArtworkId = form.get('artworkId');
  const artworkId = typeof requestedArtworkId === 'string' && ARTWORK_ID_PATTERN.test(requestedArtworkId)
    ? requestedArtworkId
    : `seasonal-${crypto.randomUUID()}`;
  const validation = await validateSeasonalArtworkUpload(file);
  if (!validation.ok) return NextResponse.json({ message: validation.error }, { status: 400 });

  const path = `seasonal/${artworkId}/${crypto.randomUUID()}.webp`;
  const supabase = createAdminClient();
  const { error: uploadError } = await supabase.storage.from(SEASONAL_ARTWORK_BUCKET).upload(
    path,
    validation.asset.buffer,
    {
      contentType: 'image/webp',
      upsert: false,
      cacheControl: '31536000',
    },
  );
  if (uploadError) {
    console.error('[editor/seasonal-artwork/assets] Upload non riuscito.', uploadError);
    return NextResponse.json({ message: 'Upload WebP non riuscito.' }, { status: 500 });
  }

  return NextResponse.json({
    artworkId,
    storagePath: path,
    imageUrl: getSeasonalArtworkStorageUrl(path),
    originalName: validation.originalName,
    byteSize: validation.asset.byteSize,
    width: validation.asset.width,
    height: validation.asset.height,
  });
}

export async function DELETE(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null) as { artworkId?: unknown; storagePath?: unknown } | null;
  const artworkId = typeof payload?.artworkId === 'string' ? payload.artworkId : '';
  const storagePath = typeof payload?.storagePath === 'string' ? payload.storagePath : '';
  if (!ARTWORK_ID_PATTERN.test(artworkId) || !isSeasonalArtworkStoragePath(storagePath) || !storagePath.startsWith(`seasonal/${artworkId}/`)) {
    return new Response('File Storage non valido.', { status: 400 });
  }

  let config;
  try {
    config = await readSeasonalConfig();
  } catch (error) {
    console.error('[editor/seasonal-artwork/assets] Impossibile verificare il catalogo prima della cancellazione.', error);
    return NextResponse.json({ message: 'Impossibile verificare il catalogo.' }, { status: 500 });
  }
  const isReferenced = Object.values(config.artworks).some((artwork) => artwork.storagePath === storagePath);
  if (isReferenced) {
    return NextResponse.json({ message: 'Il file è ancora referenziato dal catalogo.' }, { status: 409 });
  }

  const { error } = await createAdminClient().storage.from(SEASONAL_ARTWORK_BUCKET).remove([storagePath]);
  if (error) {
    console.error('[editor/seasonal-artwork/assets] Cancellazione non riuscita.', error);
    return NextResponse.json({ message: 'Il file Storage non è stato eliminato.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, storagePath });
}
