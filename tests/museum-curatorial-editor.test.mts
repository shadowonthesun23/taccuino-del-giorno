import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertMuseumCuratorialPublicationVerified,
  filterMuseumCuratorialArtworks,
  filterMuseumCuratorialDetails,
  getMuseumCuratorialImportImpactSignature,
  getMuseumCuratorialImportImpacts,
  getMuseumCuratorialPrimaryTransfer,
  isPersistedMuseumCuratorialPublicationTransition,
  mergeMuseumCuratorialRecordsPreservingDrafts,
  resolveMuseumCuratorialPrimaryTransfer,
  saveMuseumCuratorialDetailsAndReadBack,
  shouldCreateMuseumCuratorialDetailAsPrimary,
} from '../lib/museum-curatorial-editor.ts';
import {
  getLegacyMuseumCuratorialDetails,
  validateMuseumCuratorialImport,
  type MuseumCuratorialDetail,
} from '../lib/museum-curatorial-archive.ts';
import { EMPTY_SEASONAL_ARTWORK_CONFIG, getAllSeasonalArtworkCatalog } from '../lib/seasonal-artwork.ts';

const catalog = getAllSeasonalArtworkCatalog(EMPTY_SEASONAL_ARTWORK_CONFIG);
const primary = getLegacyMuseumCuratorialDetails()[0]!;
const secondary: MuseumCuratorialDetail = {
  ...primary,
  id: '00000000-0000-4000-8000-000000000044',
  title: 'Secondo dettaglio di prova',
  note: `${primary.note} Seconda osservazione di prova.`,
  isPrimary: false,
  status: 'draft',
  origin: 'json',
};

test('status filters use persisted state while a selected detail has a pending local status change', () => {
  const localSecondary = { ...secondary, status: 'published' as const };
  const persisted = [primary, secondary];
  const local = [primary, localSecondary];
  const artwork = catalog.filter((item) => item.id === primary.artworkId);

  assert.deepEqual(filterMuseumCuratorialDetails(local, persisted, 'draft').map((item) => item.id), [secondary.id]);
  assert.deepEqual(filterMuseumCuratorialArtworks(artwork, local, persisted, 'draft').map((item) => item.id), [primary.artworkId]);
  assert.deepEqual(filterMuseumCuratorialDetails(local, persisted, 'published').map((item) => item.id), [primary.id]);

  const afterReadback = [primary, localSecondary];
  assert.deepEqual(filterMuseumCuratorialDetails(local, afterReadback, 'draft').map((item) => item.id), []);
  assert.deepEqual(filterMuseumCuratorialDetails(local, afterReadback, 'published').map((item) => item.id), [primary.id, secondary.id]);
});

test('a saved draft begins direct publication, while a new detail stays on the explicit save path', () => {
  assert.equal(isPersistedMuseumCuratorialPublicationTransition(secondary.id, 'published', [secondary]), true);
  assert.equal(isPersistedMuseumCuratorialPublicationTransition(secondary.id, 'draft', [secondary]), false);
  assert.equal(isPersistedMuseumCuratorialPublicationTransition('new-local-id', 'published', [secondary]), false);
  assert.equal(shouldCreateMuseumCuratorialDetailAsPrimary([primary]), false);
  assert.equal(shouldCreateMuseumCuratorialDetailAsPrimary([]), true);
});

test('publishing a secondary does not propose or apply a change to the published primary', () => {
  const publishedSecondary = { ...secondary, status: 'published' as const, isPrimary: false };
  const current = [primary, secondary];
  const proposed = [primary, publishedSecondary];
  let askedForConfirmation = false;

  assert.equal(getMuseumCuratorialPrimaryTransfer(proposed, current), undefined);
  const resolved = resolveMuseumCuratorialPrimaryTransfer(proposed, current, () => { askedForConfirmation = true; return true; });
  assert.deepEqual(resolved?.records, proposed);
  assert.equal(askedForConfirmation, false);
  assert.equal(current[0]?.status, 'published');
  assert.equal(current[0]?.isPrimary, true);
});

test('canceling a new published primary leaves both previous persisted states untouched', () => {
  const replacement = { ...secondary, status: 'published' as const, isPrimary: true };
  const current = [primary, secondary];
  const proposed = [primary, replacement];
  const before = structuredClone(current);
  let confirmedReplacementId = '';

  const resolved = resolveMuseumCuratorialPrimaryTransfer(proposed, current, (transfer) => {
    confirmedReplacementId = transfer.next.id;
    return false;
  });
  assert.equal(resolved, undefined);
  assert.equal(confirmedReplacementId, replacement.id);
  assert.deepEqual(current, before);
  assert.equal(proposed[0]?.status, 'published');
  assert.equal(proposed[1]?.status, 'published');
});

test('confirmed primary replacement demotes the identified prior note in the atomic candidate', () => {
  const replacement = { ...secondary, status: 'published' as const, isPrimary: true };
  const current = [primary, secondary];
  const resolved = resolveMuseumCuratorialPrimaryTransfer([primary, replacement], current, (transfer) => {
    assert.equal(transfer.previous.id, primary.id);
    assert.equal(transfer.next.id, replacement.id);
    return true;
  });

  assert.equal(resolved?.transfer?.previous.title, primary.title);
  assert.equal(resolved?.records.find((item) => item.id === primary.id)?.status, 'draft');
  assert.equal(resolved?.records.find((item) => item.id === replacement.id)?.status, 'published');
  assert.equal(current.find((item) => item.id === primary.id)?.status, 'published');
});

test('server refresh keeps dirty local details and new drafts when another record is saved', () => {
  const dirty = { ...secondary, note: `${secondary.note} Appunto locale.` };
  const newLocal = { ...secondary, id: '00000000-0000-4000-8000-000000000045', title: 'Nuova bozza locale' };
  const serverSaved = { ...primary, note: `${primary.note} Salvato sul server.` };
  const merged = mergeMuseumCuratorialRecordsPreservingDrafts([serverSaved], [primary, dirty, newLocal], [primary, secondary]);

  assert.deepEqual(merged.map((record) => record.id), [primary.id, secondary.id, newLocal.id]);
  assert.equal(merged.find((record) => record.id === primary.id)?.note, serverSaved.note);
  assert.equal(merged.find((record) => record.id === secondary.id)?.note, dirty.note);
  assert.equal(merged.find((record) => record.id === newLocal.id)?.title, newLocal.title);
});

test('a geometry edit is saved through PUT and publication success requires the subsequent server readback', async () => {
  const geometry = { ...secondary, focus: { ...secondary.focus, focusX: 0.41, focusY: 0.62 }, status: 'published' as const };
  let serverRecords: MuseumCuratorialDetail[] = [secondary];
  const requests: string[] = [];
  const transport = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    requests.push(method);
    if (method === 'PUT') {
      const body = JSON.parse(String(init?.body)) as { details: MuseumCuratorialDetail[] };
      serverRecords = body.details;
      return Response.json({ records: serverRecords });
    }
    return Response.json({ records: serverRecords, available: true, catalogReady: true });
  }) as typeof fetch;

  const archive = await saveMuseumCuratorialDetailsAndReadBack(transport, [geometry], geometry.id);
  assert.deepEqual(requests, ['PUT', 'GET']);
  assert.equal(archive.records[0]?.focus.focusX, 0.41);
  assert.equal(archive.records[0]?.focus.focusY, 0.62);
  assert.equal(archive.publicationVerified, true);
  assert.equal(assertMuseumCuratorialPublicationVerified(archive.records, geometry.id).status, 'published');
});

test('an old bundle with the same UUID reports state and geometry overwrites before it can be confirmed', () => {
  const saved = { ...primary, status: 'published' as const, origin: 'json' as const };
  const obsolete = { ...saved, status: 'draft' as const, focus: { ...saved.focus, focusX: saved.focus.focusX + 0.07 } };
  const preview = validateMuseumCuratorialImport({ schemaVersion: 1, details: [obsolete] }, catalog, [saved]);
  const impacts = getMuseumCuratorialImportImpacts(preview.details, [saved]);

  assert.deepEqual(preview.errors, []);
  assert.equal(preview.updateCount, 1);
  assert.equal(impacts.length, 1);
  assert.deepEqual(impacts[0]?.status, { from: 'published', to: 'draft' });
  assert.equal(impacts[0]?.geometry, true);
  assert.notEqual(getMuseumCuratorialImportImpactSignature(preview.details, [saved]), getMuseumCuratorialImportImpactSignature(preview.details, [obsolete]));
});

test('network, RPC, incomplete and inconsistent readbacks never confirm publication', async () => {
  await assert.rejects(saveMuseumCuratorialDetailsAndReadBack(async () => { throw new Error('offline'); }, [secondary], secondary.id), /offline/u);

  let readsAfterRpcFailure = 0;
  const rpcFailure = (async () => {
    readsAfterRpcFailure += 1;
    return Response.json({ message: 'Salvataggio atomico non riuscito.' }, { status: 503 });
  }) as typeof fetch;
  await assert.rejects(saveMuseumCuratorialDetailsAndReadBack(rpcFailure, [secondary], secondary.id), /Salvataggio atomico non riuscito/u);
  assert.equal(readsAfterRpcFailure, 1, 'the failed write must not trigger a success readback');

  const inconsistent = (async (_input: RequestInfo | URL, init?: RequestInit) => init?.method === 'PUT'
    ? Response.json({ records: [{ ...secondary, status: 'published' }] })
    : Response.json({ records: [{ ...secondary, status: 'draft' }], available: true })) as typeof fetch;
  const archive = await saveMuseumCuratorialDetailsAndReadBack(inconsistent, [{ ...secondary, status: 'published' }], secondary.id);
  assert.equal(archive.publicationVerified, false);
  assert.throws(() => assertMuseumCuratorialPublicationVerified(archive.records, secondary.id), /non conferma lo stato Pubblicato/u);

  const incompleteWrite = (async () => Response.json({})) as typeof fetch;
  await assert.rejects(saveMuseumCuratorialDetailsAndReadBack(incompleteWrite, [secondary]), /Risposta incompleta del salvataggio/u);

  const incompleteRead = (async (_input: RequestInfo | URL, init?: RequestInit) => init?.method === 'PUT'
    ? Response.json({ records: [secondary] })
    : Response.json({ available: true })) as typeof fetch;
  await assert.rejects(saveMuseumCuratorialDetailsAndReadBack(incompleteRead, [secondary]), /Rilettura dell’archivio non riuscita/u);
});
