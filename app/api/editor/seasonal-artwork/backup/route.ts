import { NextResponse } from 'next/server';
import packageJson from '../../../../../package.json';
import { createDayAtlasSeasonalBackup } from '@/lib/day-atlas-seasonal-backup';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { createAdminClient } from '@/lib/supabase/admin';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status, headers: NO_STORE });

  try {
    const { data, error } = await createAdminClient().rpc('get_day_atlas_seasonal_artwork_backup_snapshot');
    if (error) throw error;

    const snapshot = data as {
      configRowFound?: boolean;
      seasonalArtworkConfig?: unknown;
      curatorialRecords?: unknown;
      curatorialCount?: number;
      snapshotAt?: string;
    } | null;
    if (!snapshot || typeof snapshot.snapshotAt !== 'string' || typeof snapshot.curatorialCount !== 'number') {
      throw new Error('Lo snapshot Supabase è incompleto.');
    }

    const backup = createDayAtlasSeasonalBackup({
      configRowFound: snapshot.configRowFound === true,
      seasonalArtworkConfig: snapshot.seasonalArtworkConfig,
      curatorialRecords: snapshot.curatorialRecords,
      curatorialCount: snapshot.curatorialCount,
      snapshotAt: snapshot.snapshotAt,
    }, {
      exportedAt: new Date().toISOString(),
      appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? packageJson.version,
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    });

    return NextResponse.json(backup, { headers: NO_STORE });
  } catch (error) {
    console.error('[editor/seasonal-artwork/backup] Snapshot non disponibile o non valido.', error);
    return NextResponse.json({
      message: error instanceof Error ? error.message : 'Backup completo non disponibile; nessun file è stato creato.',
    }, { status: 503, headers: NO_STORE });
  }
}
