import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import {
  MUSEUM_CURATORIAL_MAX_IMPORT_RECORDS,
  getLegacyMuseumCuratorialDetails,
  museumCuratorialDetailToDatabase,
  museumCuratorialRowFromDatabase,
  validateMuseumCuratorialImport,
  withMuseumCuratorialPrototypes,
} from '@/lib/museum-curatorial-archive';
import {
  getMuseumCuratorialImportImpactSignature,
  getMuseumCuratorialImportImpacts,
} from '@/lib/museum-curatorial-editor';
import { getAllSeasonalArtworkCatalog, type SeasonalArtwork } from '@/lib/seasonal-artwork';
import { readSeasonalArtworkConfig } from '@/lib/seasonal-artwork-server';
import { createAdminClient } from '@/lib/supabase/admin';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function requireEditor(request: Request) {
  const authorization = await getEditorAuthorization(request);
  return authorization.ok ? authorization : new Response(authorization.message, { status: authorization.status });
}

async function getCatalog() {
  const { config, storageReady } = await readSeasonalArtworkConfig();
  return { catalog: getAllSeasonalArtworkCatalog(config), catalogReady: storageReady };
}

export async function GET(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;
  const { catalog, catalogReady } = await getCatalog();
  try {
    const { data, error } = await createAdminClient().from('museum_curatorial_details')
      .select('*').order('updated_at', { ascending: false });
    if (error) throw error;
    const records = (data ?? []).flatMap((row) => {
      const detail = museumCuratorialRowFromDatabase(row as Record<string, unknown>);
      return detail ? [detail] : [];
    });
    return NextResponse.json({
      available: true,
      catalogReady,
      records: withMuseumCuratorialPrototypes(records),
      persistedRecords: records,
      catalogCount: catalog.length,
      invalidRecords: (data?.length ?? 0) - records.length,
      message: catalogReady ? null : 'Catalogo stagionale non disponibile: importazione e salvataggio disabilitati.',
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({
      available: false,
      catalogReady,
      records: getLegacyMuseumCuratorialDetails(),
      catalogCount: catalog.length,
      invalidRecords: 0,
      message: 'Archivio persistente non disponibile. Puoi validare e vedere l’anteprima JSON; il salvataggio si abilita dopo aver applicato la migrazione in un ambiente configurato.',
    }, { headers: NO_STORE });
  }
}

async function saveRows(request: Request, mode: 'import' | 'edit') {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > 2_000_000) return NextResponse.json({ message: 'JSON troppo grande (limite 2 MB).' }, { status: 413 });
  const rawText = await request.text();
  if (rawText.length > 2_000_000) return NextResponse.json({ message: 'JSON troppo grande (limite 2 MB).' }, { status: 413 });
  let payload: unknown;
  try { payload = JSON.parse(rawText); }
  catch { return NextResponse.json({ message: 'Testo JSON non valido.' }, { status: 400 }); }
  if (mode === 'edit' && (!isObject(payload) || !Array.isArray(payload.details) || payload.details.length > MUSEUM_CURATORIAL_MAX_IMPORT_RECORDS)) {
    return NextResponse.json({ message: `Un salvataggio può contenere al massimo ${MUSEUM_CURATORIAL_MAX_IMPORT_RECORDS} record.` }, { status: 400 });
  }
  let catalog: SeasonalArtwork[], catalogReady: boolean;
  try {
    const result = await getCatalog();
    catalog = result.catalog; catalogReady = result.catalogReady;
  } catch {
    return NextResponse.json({ message: 'Il catalogo delle opere non è disponibile; nessun dato è stato salvato.' }, { status: 503 });
  }
  if (!catalogReady) return NextResponse.json({ message: 'Il catalogo delle opere non è disponibile; nessun dato è stato salvato.' }, { status: 503 });
  const supabase = createAdminClient();
  const { data: currentRows, error: readError } = await supabase.from('museum_curatorial_details').select('*');
  if (readError) return NextResponse.json({ message: 'Archivio curatoriale non disponibile; nessun dato è stato salvato.' }, { status: 503 });
  const current = (currentRows ?? []).flatMap((row) => {
    const detail = museumCuratorialRowFromDatabase(row as Record<string, unknown>);
    return detail ? [detail] : [];
  });
  const preview = validateMuseumCuratorialImport(payload, catalog, current);
  if (preview.errors.length) return NextResponse.json({ message: 'Correggi gli errori prima di salvare.', preview }, { status: 400 });
  const impacts = mode === 'import' ? getMuseumCuratorialImportImpacts(preview.details, current) : [];
  const impactSignature = mode === 'import' && impacts.length > 0
    ? getMuseumCuratorialImportImpactSignature(preview.details, current)
    : '';
  if (mode === 'import' && impacts.length > 0
    && request.headers.get('x-confirm-existing-curatorial-impact') !== impactSignature) {
    return NextResponse.json({
      message: 'Il bundle aggiorna record già salvati. Rivedi le modifiche e conferma esplicitamente prima di sovrascriverli.',
      impacts,
      impactSignature,
    }, { status: 409, headers: NO_STORE });
  }
  const rows = preview.details.map((detail) => museumCuratorialDetailToDatabase(detail, authorization.userId));
  const { data, error } = await supabase.rpc('import_museum_curatorial_details', {
    p_rows: rows,
    p_actor: authorization.userId,
  });
  if (error) {
    const conflict = error.code === '23505';
    return NextResponse.json({
      message: conflict
        ? 'Un altro dettaglio principale è stato attivato nel frattempo. Ricarica l’archivio e ripeti la conferma.'
        : 'Salvataggio atomico non riuscito. Nessun record del gruppo è stato salvato.',
    }, { status: conflict ? 409 : 503 });
  }
  const records = (Array.isArray(data) ? data : []).flatMap((row) => {
    const detail = museumCuratorialRowFromDatabase(row as Record<string, unknown>);
    return detail ? [detail] : [];
  });
  return NextResponse.json({ records, mode }, { headers: NO_STORE });
}

export async function POST(request: Request) { return saveRows(request, 'import'); }
export async function PUT(request: Request) { return saveRows(request, 'edit'); }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
