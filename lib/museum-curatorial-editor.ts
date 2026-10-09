import {
  museumCuratorialDetailsToBundle,
  sameMuseumCuratorialContent,
  type MuseumCuratorialDetail,
  type MuseumDetailStatus,
} from './museum-curatorial-archive.ts';
import type { SeasonalArtwork } from './seasonal-artwork.ts';

export type MuseumCuratorialStatusFilter = 'all' | 'missing' | MuseumDetailStatus;

export function getPersistedMuseumCuratorialStatus(
  detail: MuseumCuratorialDetail,
  persisted: readonly MuseumCuratorialDetail[],
): MuseumDetailStatus {
  const saved = persisted.find((record) => record.id === detail.id);
  if (saved) return saved.status;
  return detail.origin === 'legacy' ? detail.status : 'draft';
}

export function isPersistedMuseumCuratorialPublicationTransition(
  detailId: string,
  nextStatus: MuseumDetailStatus,
  persisted: readonly MuseumCuratorialDetail[],
): boolean {
  const saved = persisted.find((record) => record.id === detailId);
  return nextStatus === 'published' && Boolean(saved && saved.status !== 'published');
}

export function shouldCreateMuseumCuratorialDetailAsPrimary(
  current: readonly MuseumCuratorialDetail[],
): boolean {
  return !current.some((record) => record.status === 'published' && record.isPrimary);
}

export function filterMuseumCuratorialArtworks(
  catalog: readonly SeasonalArtwork[],
  records: readonly MuseumCuratorialDetail[],
  persisted: readonly MuseumCuratorialDetail[],
  filter: MuseumCuratorialStatusFilter,
): SeasonalArtwork[] {
  if (filter === 'all') return [...catalog];
  return catalog.filter((artwork) => {
    const artworkRecords = records.filter((record) => record.artworkId === artwork.id);
    if (filter === 'missing') return artworkRecords.length === 0;
    return artworkRecords.some((record) => getPersistedMuseumCuratorialStatus(record, persisted) === filter);
  });
}

export function filterMuseumCuratorialDetails(
  records: readonly MuseumCuratorialDetail[],
  persisted: readonly MuseumCuratorialDetail[],
  filter: MuseumCuratorialStatusFilter,
): MuseumCuratorialDetail[] {
  if (filter === 'all' || filter === 'missing') return filter === 'all' ? [...records] : [];
  return records.filter((record) => getPersistedMuseumCuratorialStatus(record, persisted) === filter);
}

/** Current saved rows take precedence over unsaved form state when deciding a primary conflict. */
export function getAuthoritativeMuseumCuratorialRecords(
  records: readonly MuseumCuratorialDetail[],
  persisted: readonly MuseumCuratorialDetail[],
): MuseumCuratorialDetail[] {
  const persistedById = new Map(persisted.map((record) => [record.id, record]));
  return records.map((record) => persistedById.get(record.id) ?? record);
}

export interface MuseumCuratorialPrimaryTransfer {
  previous: MuseumCuratorialDetail;
  next: MuseumCuratorialDetail;
}

export function getMuseumCuratorialPrimaryTransfer(
  proposed: readonly MuseumCuratorialDetail[],
  current: readonly MuseumCuratorialDetail[],
): MuseumCuratorialPrimaryTransfer | undefined {
  for (const next of proposed) {
    if (next.status !== 'published' || !next.isPrimary) continue;
    const previous = current.find((record) => record.artworkId === next.artworkId
      && record.id !== next.id && record.status === 'published' && record.isPrimary);
    if (previous) return { previous, next };
  }
  return undefined;
}

/** Called only after the Editor receives explicit confirmation for this transfer. */
export function applyMuseumCuratorialPrimaryTransfer(
  proposed: readonly MuseumCuratorialDetail[],
  transfer: MuseumCuratorialPrimaryTransfer,
): MuseumCuratorialDetail[] {
  return proposed.map((record) => record.id === transfer.previous.id
    ? { ...record, status: 'draft' }
    : record);
}

export function resolveMuseumCuratorialPrimaryTransfer(
  proposed: readonly MuseumCuratorialDetail[],
  current: readonly MuseumCuratorialDetail[],
  confirm: (transfer: MuseumCuratorialPrimaryTransfer) => boolean,
): { records: MuseumCuratorialDetail[]; transfer?: MuseumCuratorialPrimaryTransfer } | undefined {
  const transfer = getMuseumCuratorialPrimaryTransfer(proposed, current);
  if (!transfer) return { records: [...proposed] };
  if (!confirm(transfer)) return undefined;
  return { records: applyMuseumCuratorialPrimaryTransfer(proposed, transfer), transfer };
}

export interface MuseumCuratorialImportImpact {
  id: string;
  artworkId: string;
  title: string;
  status?: { from: MuseumDetailStatus; to: MuseumDetailStatus };
  geometry: boolean;
  primary: boolean;
  content: boolean;
  editorial: boolean;
}

/** Describes updates by UUID so an old bundle can be reviewed before it overwrites saved content. */
export function getMuseumCuratorialImportImpacts(
  incoming: readonly MuseumCuratorialDetail[],
  existing: readonly MuseumCuratorialDetail[],
): MuseumCuratorialImportImpact[] {
  const existingById = new Map(existing.map((record) => [record.id, record]));
  const impacts: MuseumCuratorialImportImpact[] = [];
  for (const detail of incoming) {
    const prior = existingById.get(detail.id);
    if (!prior || sameMuseumCuratorialContent(prior, detail)) continue;
    const impact: MuseumCuratorialImportImpact = {
      id: detail.id,
      artworkId: detail.artworkId,
      title: detail.title,
      geometry: stableJson({ focus: prior.focus, irisRadii: prior.irisRadii ?? null, referenceImage: prior.referenceImage })
        !== stableJson({ focus: detail.focus, irisRadii: detail.irisRadii ?? null, referenceImage: detail.referenceImage }),
      primary: prior.isPrimary !== detail.isPrimary,
      content: stableJson({ title: prior.title, note: prior.note, evidence: prior.evidence, sources: prior.sources, translations: prior.translations ?? {} })
        !== stableJson({ title: detail.title, note: detail.note, evidence: detail.evidence, sources: detail.sources, translations: detail.translations ?? {} }),
      editorial: prior.contentClass !== detail.contentClass || prior.origin !== detail.origin,
    };
    if (prior.status !== detail.status) impact.status = { from: prior.status, to: detail.status };
    impacts.push(impact);
  }
  return impacts;
}

/** Acknowledges the precise existing and incoming values the Editor showed before import. */
export function getMuseumCuratorialImportImpactSignature(
  incoming: readonly MuseumCuratorialDetail[],
  existing: readonly MuseumCuratorialDetail[],
): string {
  const existingById = new Map(existing.map((record) => [record.id, record]));
  const changed = incoming.flatMap((detail) => {
    const prior = existingById.get(detail.id);
    return prior && !sameMuseumCuratorialContent(prior, detail)
      ? [{ current: contentOnly(prior), incoming: contentOnly(detail) }]
      : [];
  });
  return fnv1a64(stableJson(changed));
}

/** Keep unrelated local edits in memory when a save/import refreshes the server snapshot. */
export function mergeMuseumCuratorialRecordsPreservingDrafts(
  remote: readonly MuseumCuratorialDetail[],
  local: readonly MuseumCuratorialDetail[],
  previousPersisted: readonly MuseumCuratorialDetail[],
): MuseumCuratorialDetail[] {
  const localById = new Map(local.map((record) => [record.id, record]));
  const previousById = new Map(previousPersisted.map((record) => [record.id, record]));
  const remoteIds = new Set<string>();
  const merged = remote.map((serverRecord) => {
    remoteIds.add(serverRecord.id);
    const localRecord = localById.get(serverRecord.id);
    if (!localRecord || serverRecord.origin === 'legacy') return serverRecord;
    const previousRecord = previousById.get(serverRecord.id);
    if (!previousRecord) return sameMuseumCuratorialContent(localRecord, serverRecord) ? serverRecord : localRecord;
    if (sameMuseumCuratorialContent(localRecord, previousRecord)
      || sameMuseumCuratorialContent(localRecord, serverRecord)) return serverRecord;
    return localRecord;
  });

  for (const localRecord of local) {
    if (remoteIds.has(localRecord.id) || localRecord.origin === 'legacy') continue;
    const previousRecord = previousById.get(localRecord.id);
    if (!previousRecord || !sameMuseumCuratorialContent(localRecord, previousRecord)) merged.push(localRecord);
  }
  return merged;
}

export function assertMuseumCuratorialPublicationVerified(
  records: readonly MuseumCuratorialDetail[],
  detailId: string,
): MuseumCuratorialDetail {
  const persisted = records.find((record) => record.id === detailId && record.origin !== 'legacy');
  if (!persisted || persisted.status !== 'published') {
    throw new Error('Il server non conferma lo stato Pubblicato. Controlla l’archivio aggiornato prima di riprovare.');
  }
  return persisted;
}

export interface MuseumCuratorialArchiveReadback {
  records: MuseumCuratorialDetail[];
  available?: boolean;
  catalogReady?: boolean;
  invalidRecords?: number;
  catalogCount?: number;
  message?: string | null;
  publicationVerified?: boolean;
}

/** Save through the existing Editor endpoint, then read again before reporting publication success. */
export async function saveMuseumCuratorialDetailsAndReadBack(
  fetcher: typeof fetch,
  details: readonly MuseumCuratorialDetail[],
  verifyPublishedDetailId?: string,
): Promise<MuseumCuratorialArchiveReadback> {
  const writeResponse = await fetcher('/api/editor/museum-curatorial-details', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(museumCuratorialDetailsToBundle(details)),
  });
  const writePayload = await writeResponse.json().catch(() => null) as { message?: string; records?: unknown } | null;
  if (!writeResponse.ok) throw new Error(writePayload?.message || 'Salvataggio non riuscito.');
  if (!writePayload || !Array.isArray(writePayload.records)) {
    throw new Error('Risposta incompleta del salvataggio; lo stato non è stato confermato.');
  }
  const writtenRecords = writePayload.records as MuseumCuratorialDetail[];
  const completeWrite = details.every((detail) => {
    const written = writtenRecords.find((record) => record.id === detail.id);
    return written && sameMuseumCuratorialContent(detail, written);
  });
  if (!completeWrite) throw new Error('Risposta incompleta o incoerente del salvataggio; lo stato non è stato confermato.');

  const readResponse = await fetcher('/api/editor/museum-curatorial-details', { cache: 'no-store' });
  const readPayload = await readResponse.json().catch(() => null) as MuseumCuratorialArchiveReadback | null;
  if (!readResponse.ok || !readPayload || !Array.isArray(readPayload.records)) {
    throw new Error('Rilettura dell’archivio non riuscita; lo stato non è stato verificato.');
  }
  if (verifyPublishedDetailId) readPayload.publicationVerified = readPayload.records.some((record) =>
    record.id === verifyPublishedDetailId && record.origin !== 'legacy' && record.status === 'published');
  return readPayload;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function contentOnly(detail: MuseumCuratorialDetail) {
  return {
    artworkId: detail.artworkId,
    title: detail.title,
    note: detail.note,
    evidence: detail.evidence,
    sources: detail.sources,
    focus: detail.focus,
    irisRadii: detail.irisRadii ?? null,
    translations: detail.translations ?? {},
    referenceImage: detail.referenceImage,
    status: detail.status,
    isPrimary: detail.isPrimary,
    origin: detail.origin,
    contentClass: detail.contentClass,
  };
}

function fnv1a64(value: string) {
  let first = 2166136261;
  let second = 5381;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619) >>> 0;
    second = (Math.imul(second, 33) ^ code) >>> 0;
  }
  return `${first.toString(16).padStart(8, '0')}${second.toString(16).padStart(8, '0')}`;
}
