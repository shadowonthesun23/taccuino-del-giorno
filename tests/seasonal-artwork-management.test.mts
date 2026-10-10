import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { removeUploadedArtworkConfig, type SeasonalArtworkConfig } from '../lib/seasonal-artwork.ts';

const removalSource = readFileSync(new URL('../app/api/editor/seasonal-artwork/removal/route.ts', import.meta.url), 'utf8');
const removalCode = ts.transpileModule(removalSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const backupSource = readFileSync(new URL('../app/api/editor/seasonal-artwork/backup/route.ts', import.meta.url), 'utf8');
const backupCode = ts.transpileModule(backupSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

function backupRoute(options: { authorized?: boolean; rpcError?: boolean; buildError?: boolean } = {}) {
  const state = { rpcCalls: [] as string[], snapshots: [] as unknown[] };
  const exports = {} as { GET?: (request: Request) => Promise<Response> };
  runInNewContext(backupCode, {
    exports,
    Request,
    Response,
    URL,
    process: { env: { NEXT_PUBLIC_APP_VERSION: '0.1.0', VERCEL_GIT_COMMIT_SHA: '1234567890abcdef' } },
    console: { error() {} },
    require: (name: string) => {
      if (name === 'next/server') return { NextResponse: { json: (value: unknown, init?: ResponseInit) => Response.json(value, init) } };
      if (name === '../../../../../package.json') return { version: '0.1.0' };
      if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => options.authorized === false
        ? { ok: false, status: 401, message: 'Sessione non valida.' }
        : { ok: true, userId: 'editor' } };
      if (name === '@/lib/supabase/admin') return { createAdminClient: () => ({ rpc: async (rpcName: string) => {
        state.rpcCalls.push(rpcName);
        return options.rpcError ? { data: null, error: { message: 'offline' } } : {
          data: { configRowFound: true, seasonalArtworkConfig: { artworks: {}, periods: {} }, curatorialRecords: [], curatorialCount: 0, snapshotAt: '2026-10-10T10:00:00.000Z' },
          error: null,
        };
      } }) };
      if (name === '@/lib/day-atlas-seasonal-backup') return { createDayAtlasSeasonalBackup: (snapshot: unknown, exportOptions: unknown) => {
        state.snapshots.push({ snapshot, exportOptions });
        if (options.buildError) throw new Error('Snapshot incompleto.');
        return { schemaVersion: 1, type: 'day-atlas-seasonal-artwork-backup' };
      } };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return { exports, state };
}

function removalRoute(options: {
  authorized?: boolean;
  detailCount?: number | null;
  queryError?: boolean;
  rpcResult?: Record<string, unknown>;
  rpcError?: boolean;
} = {}) {
  const state = {
    adminCalls: 0,
    rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
    selects: [] as Array<{ table: string; options: unknown }>,
    revalidated: [] as string[],
  };
  const exports = {} as {
    GET?: (request: Request) => Promise<Response>;
    DELETE?: (request: Request) => Promise<Response>;
  };
  const config = { artworks: { 'seasonal-test-painting': { title: 'Quadro salvato', artist: 'Artista', season: 'autumn', storagePath: 'seasonal-test-painting/current.webp' } }, periods: {} };
  runInNewContext(removalCode, {
    exports,
    Response,
    URL,
    require: (name: string) => {
      if (name === 'next/cache') return { revalidatePath: (path: string) => state.revalidated.push(path) };
      if (name === 'next/server') return { NextResponse: { json: (value: unknown, init?: ResponseInit) => Response.json(value, init) } };
      if (name === '@/lib/editor-auth') return { getEditorAuthorization: async () => options.authorized === false
        ? { ok: false, status: 401, message: 'Sessione non valida.' }
        : { ok: true, userId: 'editor' } };
      if (name === '@/lib/seasonal-artwork') return {
        getSeasonalArtworkById: (id: string) => id === 'seasonal-test-painting' ? { id, title: 'Quadro salvato', artist: 'Artista' } : undefined,
        sanitizeSeasonalArtworkConfig: (value: unknown) => value,
      };
      if (name === '@/lib/supabase/admin') return { createAdminClient: () => {
        state.adminCalls += 1;
        return {
          from: (table: string) => {
            const query = {
              select: (_columns: string, selectOptions?: unknown) => {
                state.selects.push({ table, options: selectOptions });
                return query;
              },
              eq: () => table === 'site_settings'
                ? query
                : Promise.resolve({ count: options.detailCount === undefined ? 2 : options.detailCount, error: options.queryError ? { message: 'offline' } : null }),
              maybeSingle: async () => ({ data: { seasonal_artwork_config: config }, error: null }),
            };
            return query;
          },
          rpc: async (name: string, args: Record<string, unknown>) => {
            state.rpcCalls.push({ name, args });
            return options.rpcError
              ? { data: null, error: { message: 'transaction aborted' } }
              : { data: options.rpcResult ?? { ok: true, removedCuratorialCount: 2, config }, error: null };
          },
        };
      } };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return { exports, state };
}

const routeUrl = 'https://local.test/api/editor/seasonal-artwork/removal?artworkId=seasonal-test-painting';

test('conservative removal removes only the target override and period references without mutating other works', () => {
  const targetId = 'seasonal-test-painting';
  const otherId = 'botticelli-primavera';
  const original: SeasonalArtworkConfig = {
    artworks: { [targetId]: { title: 'Target' }, [otherId]: { active: false } },
    periods: {
      spring: [{ id: 'spring', start: '03-20', end: '06-21', artworkIds: [targetId, otherId] }],
      winter: [{ id: 'winter', artworkIds: [targetId] }],
    },
  };
  const next = removeUploadedArtworkConfig(original, targetId);
  assert.deepEqual(next.artworks, { [otherId]: { active: false } });
  assert.deepEqual(next.periods.spring, [{ id: 'spring', start: '03-20', end: '06-21', artworkIds: [otherId] }]);
  assert.deepEqual(next.periods.winter, [{ id: 'winter', artworkIds: [] }]);
  assert.deepEqual(original.artworks[targetId], { title: 'Target' });
  assert.deepEqual(original.periods.spring?.[0]?.artworkIds, [targetId, otherId]);
});

test('backup route authenticates before reading, uses one snapshot RPC, and stops on incomplete reads', async () => {
  const denied = backupRoute({ authorized: false });
  assert.equal((await denied.exports.GET!(new Request('https://local.test/api/editor/seasonal-artwork/backup'))).status, 401);
  assert.deepEqual(denied.state.rpcCalls, []);

  const route = backupRoute();
  const response = await route.exports.GET!(new Request('https://local.test/api/editor/seasonal-artwork/backup'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(route.state.rpcCalls, ['get_day_atlas_seasonal_artwork_backup_snapshot']);
  assert.equal(route.state.snapshots.length, 1);
  assert.equal((route.state.snapshots[0] as { exportOptions: { appVersion: string } }).exportOptions.appVersion, '0.1.0');

  const failed = backupRoute({ rpcError: true });
  assert.equal((await failed.exports.GET!(new Request('https://local.test/api/editor/seasonal-artwork/backup'))).status, 503);
});

test('removal verification authenticates first and counts every persistent detail on the server', async () => {
  const denied = removalRoute({ authorized: false });
  const deniedResponse = await denied.exports.GET!(new Request(routeUrl));
  assert.equal(deniedResponse.status, 401);
  assert.equal(denied.state.adminCalls, 0);

  const route = removalRoute({ detailCount: 4 });
  const response = await route.exports.GET!(new Request(routeUrl));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    artwork: { id: 'seasonal-test-painting', title: 'Quadro salvato', artist: 'Artista' },
    detailCount: 4,
  });
  assert.equal(JSON.stringify(route.state.selects.find((query) => query.table === 'museum_curatorial_details')?.options), JSON.stringify({ count: 'exact', head: true }));
  assert.equal(route.state.adminCalls, 2);

  const empty = removalRoute({ detailCount: 0 });
  const emptyResponse = await empty.exports.GET!(new Request(routeUrl));
  assert.equal((await emptyResponse.json() as { detailCount: number }).detailCount, 0);
});

test('failed verification blocks removal and concurrent count drift requires a fresh confirmation', async () => {
  const failed = removalRoute({ queryError: true });
  assert.equal((await failed.exports.GET!(new Request(routeUrl))).status, 503);

  const route = removalRoute({ rpcResult: { ok: false, reason: 'detail_count_changed', currentDetailCount: 3 } });
  const response = await route.exports.DELETE!(new Request(routeUrl, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ artworkId: 'seasonal-test-painting', expectedDetailCount: 2 }),
  }));
  assert.equal(response.status, 409);
  assert.equal(route.state.rpcCalls[0]?.name, 'remove_seasonal_uploaded_artwork');
  assert.equal(route.state.rpcCalls[0]?.args.p_expected_detail_count, 2);
  assert.equal(route.state.revalidated.length, 0);
});

test('successful removal returns only after the atomic RPC succeeds and revalidates dependent pages', async () => {
  const route = removalRoute({ rpcResult: {
    ok: true,
    removedCuratorialCount: 2,
    config: { artworks: {}, periods: {} },
  } });
  const response = await route.exports.DELETE!(new Request(routeUrl, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ artworkId: 'seasonal-test-painting', expectedDetailCount: 2 }),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { config: { artworks: {}, periods: {} }, removedCuratorialCount: 2 });
  assert.deepEqual(route.state.revalidated, ['/', '/social-preview']);
});

test('an atomic RPC failure is surfaced without reporting success or revalidating pages', async () => {
  const route = removalRoute({ rpcError: true });
  const response = await route.exports.DELETE!(new Request(routeUrl, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ artworkId: 'seasonal-test-painting', expectedDetailCount: 2 }),
  }));
  assert.equal(response.status, 503);
  assert.match((await response.json() as { message: string }).message, /catalogo e i dati curatorali sono rimasti invariati/u);
  assert.deepEqual(route.state.revalidated, []);
});

test('editor navigation and removal preserve local drafts, use explicit destructive confirmation, and preserve the test date', () => {
  const editor = readFileSync(new URL('../app/editor/components/SeasonalArtworkEditor.tsx', import.meta.url), 'utf8');
  const archive = readFileSync(new URL('../app/editor/components/MuseumCuratorialArchive.tsx', import.meta.url), 'utf8');
  assert.match(editor, /onClick=\{\(\) => navigateToSeasonalArtwork\(rotationArtwork\.id, rotationArtwork\.season \?\? rotationSeason\)\}/u);
  assert.match(editor, /setSeason\(targetSeason\)[\s\S]*?setSelectedArtworkId\(artworkId\)[\s\S]*?setCardNavigationRequest/u);
  assert.match(editor, /prefers-reduced-motion: reduce/u);
  assert.match(editor, /removeUploadedArtworkConfig\(current, artworkId\)/u);
  assert.match(editor, /expectedDetailCount: detailCount/u);
  assert.match(editor, /removalPhrase !== 'ELIMINA'/u);
  assert.match(editor, /pendingCuratorialArtworkIds\.includes\(removalDialog\.artwork\.id\)/u);
  assert.match(editor, /curatorialArchiveBusy\s*\?\s*'L’Archivio curatoriale/u);
  assert.match(editor, /uploadingArtworkId === removalDialog\.artwork\.id/u);
  assert.match(editor, /removalNotice=\{curatorialRemovalNotice\}/u);
  assert.match(archive, /setOpen\(true\)/u);
  assert.match(archive, /filterMuseumCuratorialArtworks\(catalog, records, persistedRecords, statusFilter\)/u);
  assert.match(archive, /pendingArtworkIds\)/u);
  assert.match(archive, /persistedRecords\.filter\(\(record\) => record\.artworkId === artworkId/u);
  assert.match(archive, /Opere non più presenti nel catalogo/u);
  assert.match(archive, /Vai alla scheda/u);
  assert.match(archive, /onActivityChange\?\.\(loading \|\| busy\)/u);
  assert.match(archive, /setPersistedRecords\(\(current\) => current\.filter\(\(record\) => record\.artworkId !== removalNotice\.artworkId\)\)/u);
});

test('SQL snapshot is read-only and consistent; permanent removal is one locked transaction that preserves Storage', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261010120000_day_atlas_seasonal_backup_and_safe_removal.sql', import.meta.url), 'utf8');
  const snapshotSql = migration.slice(migration.indexOf('function public.get_day_atlas_seasonal_artwork_backup_snapshot'), migration.indexOf('revoke all on function public.get_day_atlas_seasonal_artwork_backup_snapshot'));
  const removalSql = migration.slice(migration.indexOf('function public.remove_seasonal_uploaded_artwork'), migration.indexOf('revoke all on function public.remove_seasonal_uploaded_artwork'));
  assert.match(snapshotSql, /language sql\s+stable\s+security invoker/u);
  assert.match(snapshotSql, /public\.site_settings/u);
  assert.match(snapshotSql, /public\.museum_curatorial_details/u);
  assert.doesNotMatch(snapshotSql, /created_by|updated_by/u, 'audit actor identifiers must not enter the backup');
  assert.match(removalSql, /for update/u);
  assert.match(removalSql, /lock table public\.museum_curatorial_details in share row exclusive mode/u);
  assert.match(removalSql, /v_current_detail_count <> p_expected_detail_count/u);
  assert.match(removalSql, /update public\.site_settings/u);
  assert.match(removalSql, /delete from public\.museum_curatorial_details/u);
  assert.match(removalSql, /where detail\.artwork_id = p_artwork_id/u);
  assert.doesNotMatch(removalSql, /storage\.objects|delete.*storage/iu);
});
