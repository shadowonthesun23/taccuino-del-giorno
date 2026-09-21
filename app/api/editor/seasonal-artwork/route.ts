import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import {
  EMPTY_SEASONAL_ARTWORK_CONFIG,
  sanitizeSeasonalArtworkConfig,
} from '@/lib/seasonal-artwork';
import { SEASONAL_ARTWORK_BUCKET } from '@/lib/seasonal-artwork-storage';
import { createAdminClient } from '@/lib/supabase/admin';

async function requireEditor(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  return authorization;
}

export async function GET(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  try {
    const { data, error } = await createAdminClient()
      .from('site_settings')
      .select('seasonal_artwork_config')
      .eq('id', 'global')
      .maybeSingle();

    if (error) {
      console.error('[editor/seasonal-artwork] Impossibile leggere la configurazione.', error);
      return NextResponse.json({
        config: EMPTY_SEASONAL_ARTWORK_CONFIG,
        storage_ready: false,
      });
    }

    const { error: bucketError } = await createAdminClient().storage.getBucket(SEASONAL_ARTWORK_BUCKET);
    return NextResponse.json({
      config: sanitizeSeasonalArtworkConfig(data?.seasonal_artwork_config),
      storage_ready: !bucketError,
    });
  } catch (error) {
    console.error('[editor/seasonal-artwork] Errore inatteso nella lettura.', error);
    return NextResponse.json({
      config: EMPTY_SEASONAL_ARTWORK_CONFIG,
      storage_ready: false,
    });
  }
}

export async function PUT(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null);
  const config = sanitizeSeasonalArtworkConfig(
    payload && typeof payload === 'object' && 'config' in payload
      ? (payload as { config?: unknown }).config
      : payload,
  );

  const { data, error } = await createAdminClient()
    .from('site_settings')
    .upsert({ id: 'global', seasonal_artwork_config: config }, { onConflict: 'id' })
    .select('seasonal_artwork_config')
    .single();

  if (error) {
    console.error('[editor/seasonal-artwork] Impossibile salvare la configurazione.', error);
    return NextResponse.json({
      message: 'La configurazione non è salvabile finché la migrazione non è applicata.',
      storage_ready: false,
    }, { status: 503 });
  }

  revalidatePath('/');
  revalidatePath('/social-preview');

  return NextResponse.json({
    config: sanitizeSeasonalArtworkConfig(data?.seasonal_artwork_config),
    storage_ready: true,
  });
}
