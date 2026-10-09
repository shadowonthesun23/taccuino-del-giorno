import type { MuseumGuidedObservation } from './museum-guided-observation.ts';
import { MUSEUM_GUIDED_OBSERVATIONS } from './museum-guided-observation.ts';
import type { MuseumObservationFocus } from './museum-guided-camera.ts';
import type { SeasonalArtwork } from './seasonal-artwork.ts';

export const MUSEUM_CURATORIAL_SCHEMA_VERSION = 1 as const;
export const MUSEUM_CURATORIAL_MAX_IMPORT_RECORDS = 500;
export const MUSEUM_LANGUAGES = ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const;
export type MuseumLanguage = typeof MUSEUM_LANGUAGES[number];
export type MuseumDetailStatus = 'draft' | 'review' | 'published' | 'rejected';
export type MuseumDetailOrigin = 'manual' | 'json' | 'automated' | 'legacy';
export type MuseumContentClass = 'documented' | 'descriptive' | 'insufficient_sources';

export interface MuseumCuratorialDetail {
  id: string;
  artworkId: string;
  title: string;
  note: string;
  evidence: 'documented' | 'visual';
  sources: Array<{ label: string; url: string }>;
  focus: MuseumObservationFocus;
  irisRadii?: { radiusX: number; radiusY: number };
  translations?: Partial<Record<MuseumLanguage, { title?: string; note?: string }>>;
  referenceImage: { src: string; width: number; height: number; sha256?: string };
  status: MuseumDetailStatus;
  isPrimary: boolean;
  origin: MuseumDetailOrigin;
  contentClass: MuseumContentClass;
  createdAt?: string;
  updatedAt?: string;
}

export interface MuseumCuratorialImportPreview {
  details: MuseumCuratorialDetail[];
  errors: string[];
  warnings: string[];
  newCount: number;
  updateCount: number;
  unchangedCount: number;
  changeCount: number;
}

/** Remove server audit fields and make temporary fallback rows portable in schema-v1 bundles. */
export function museumCuratorialDetailsToBundle(details: readonly MuseumCuratorialDetail[]) {
  return {
    schemaVersion: MUSEUM_CURATORIAL_SCHEMA_VERSION,
    details: details.map((detail) => {
      const portableDetail = { ...detail };
      delete portableDetail.createdAt;
      delete portableDetail.updatedAt;
      return { ...portableDetail, origin: detail.origin === 'legacy' ? 'json' as const : detail.origin };
    }),
  };
}

const legacyIds: Record<string, string> = {
  'chase-gathering-autumn-flowers': '00000000-0000-4000-8000-000000000001',
  'millet-haystacks-autumn': '00000000-0000-4000-8000-000000000002',
  'arcimboldo-lautomne-autumn': '00000000-0000-4000-8000-000000000003',
};

/** Temporary migration-free fallback for the three approved prototype notes. */
export function getLegacyMuseumCuratorialDetails(): MuseumCuratorialDetail[] {
  return Object.values(MUSEUM_GUIDED_OBSERVATIONS).map((detail) => ({
    id: legacyIds[detail.artworkId],
    artworkId: detail.artworkId,
    title: detail.title,
    note: detail.note,
    evidence: detail.evidence,
    sources: [{ label: detail.sourceLabel, url: detail.sourceUrl }],
    focus: { ...detail.focus },
    ...(detail.irisRadii ? { irisRadii: { ...detail.irisRadii } } : {}),
    referenceImage: { ...detail.referenceImage },
    status: 'published',
    isPrimary: true,
    origin: 'legacy',
    contentClass: detail.evidence === 'documented' ? 'documented' : 'descriptive',
  }));
}

/** Saved rows own an artwork; a prototype is shown only until its first saved row exists. */
export function withMuseumCuratorialPrototypes(saved: readonly MuseumCuratorialDetail[]): MuseumCuratorialDetail[] {
  const savedArtworks = new Set(saved.map((detail) => detail.artworkId));
  return [...saved, ...getLegacyMuseumCuratorialDetails().filter((detail) => !savedArtworks.has(detail.artworkId))];
}

export function museumCuratorialDetailToObservation(
  detail: MuseumCuratorialDetail | null | undefined,
  currentImageUrl: string,
  allowSecondary = false,
): MuseumGuidedObservation | undefined {
  if (!detail || detail.status !== 'published' || (!allowSecondary && !detail.isPrimary) || !detail.sources[0]
    || detail.referenceImage.src !== currentImageUrl) return undefined;
  return {
    id: detail.id,
    artworkId: detail.artworkId,
    title: detail.title,
    note: detail.note,
    evidence: detail.evidence,
    sourceLabel: detail.sources[0].label,
    sourceUrl: detail.sources[0].url,
    sources: detail.sources,
    focus: detail.focus,
    ...(detail.irisRadii ? { irisRadii: detail.irisRadii } : {}),
    ...(detail.translations ? { translations: detail.translations } : {}),
    referenceImage: detail.referenceImage,
  };
}

/** A valid primary owns the journey. UUID order is stable across database reads. */
export function getMuseumCuratorialJourney(records: readonly (MuseumCuratorialDetail | undefined)[], artworkId: string, imageUrl: string): MuseumCuratorialDetail[] {
  const valid = records.filter((record): record is MuseumCuratorialDetail => Boolean(record
    && record.artworkId === artworkId && museumCuratorialDetailToObservation(record, imageUrl, true)));
  const byId = (a: MuseumCuratorialDetail, b: MuseumCuratorialDetail) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const primary = valid.filter(record => record.isPrimary).sort(byId)[0];
  return primary ? [primary, ...valid.filter(record => !record.isPrimary).sort(byId)] : [];
}

export function museumCuratorialRowFromDatabase(row: Record<string, unknown>): MuseumCuratorialDetail | undefined {
  if (typeof row.id !== 'string' || typeof row.artwork_id !== 'string'
    || typeof row.title !== 'string' || typeof row.note !== 'string'
    || !Array.isArray(row.sources) || !isObject(row.focus) || !isObject(row.reference_image)) return undefined;
  const focus = readFocus(row.focus);
  const referenceImage = readReferenceImage(row.reference_image);
  if (!focus || !referenceImage) return undefined;
  const sources = row.sources.flatMap((source) => isObject(source)
    && typeof source.label === 'string' && typeof source.url === 'string'
    ? [{ label: source.label, url: source.url }]
    : []);
  if (!sources.length || !isStatus(row.status) || !isOrigin(row.origin) || !isContentClass(row.content_class)
    || (row.evidence_type !== 'documented' && row.evidence_type !== 'visual') || typeof row.is_primary !== 'boolean') return undefined;
  const irisRadii = row.iris_radii === null ? undefined : readIrisRadii(row.iris_radii);
  if (row.iris_radii !== null && !irisRadii) return undefined;
  const translations = readTranslations(row.translations);
  if (row.translations !== null && !translations) return undefined;
  return {
    id: row.id,
    artworkId: row.artwork_id,
    title: row.title,
    note: row.note,
    evidence: row.evidence_type,
    sources,
    focus,
    ...(irisRadii ? { irisRadii } : {}),
    ...(translations ? { translations } : {}),
    referenceImage,
    status: row.status,
    isPrimary: row.is_primary,
    origin: row.origin,
    contentClass: row.content_class,
    ...(typeof row.created_at === 'string' ? { createdAt: row.created_at } : {}),
    ...(typeof row.updated_at === 'string' ? { updatedAt: row.updated_at } : {}),
  };
}

export function museumCuratorialDetailToDatabase(detail: MuseumCuratorialDetail, actorId: string) {
  return {
    id: detail.id,
    artwork_id: detail.artworkId,
    title: detail.title,
    note: detail.note,
    evidence_type: detail.evidence,
    sources: detail.sources,
    focus: detail.focus,
    iris_radii: detail.irisRadii ?? null,
    translations: detail.translations ?? {},
    reference_image: detail.referenceImage,
    status: detail.status,
    is_primary: detail.isPrimary,
    origin: detail.origin,
    content_class: detail.contentClass,
    updated_by: actorId,
  };
}

export function validateMuseumCuratorialImport(
  input: unknown,
  catalog: readonly SeasonalArtwork[],
  existing: readonly MuseumCuratorialDetail[],
): MuseumCuratorialImportPreview {
  const errors: string[] = [];
  const warnings: string[] = [];
  const empty = (message: string): MuseumCuratorialImportPreview => ({ details: [], errors: [message], warnings, newCount: 0, updateCount: 0, unchangedCount: 0, changeCount: 0 });
  if (!isObject(input)) return empty('Il JSON deve essere un oggetto.');
  if (!onlyKeys(input, ['schemaVersion', 'details'])) return empty('Il documento contiene proprietà non previste.');
  if (input.schemaVersion !== MUSEUM_CURATORIAL_SCHEMA_VERSION) return empty(`schemaVersion deve essere ${MUSEUM_CURATORIAL_SCHEMA_VERSION}.`);
  if (!Array.isArray(input.details) || input.details.length < 1 || input.details.length > MUSEUM_CURATORIAL_MAX_IMPORT_RECORDS) {
    return empty(`details deve contenere da 1 a ${MUSEUM_CURATORIAL_MAX_IMPORT_RECORDS} record.`);
  }

  const catalogById = new Map(catalog.map((artwork) => [artwork.id, artwork]));
  const existingById = new Map(existing.map((detail) => [detail.id, detail]));
  const seenIds = new Set<string>();
  const seenPrimary = new Set<string>();
  const seenContent = new Set<string>();
  const details: MuseumCuratorialDetail[] = [];
  input.details.forEach((raw, index) => {
    const prefix = `Record ${index + 1}: `;
    const recordErrors: string[] = [];
    if (!isObject(raw)) { errors.push(`${prefix}il record deve essere un oggetto.`); return; }
    const allowed = ['id', 'artworkId', 'title', 'note', 'evidence', 'sources', 'focus', 'irisRadii', 'translations', 'referenceImage', 'status', 'isPrimary', 'origin', 'contentClass'];
    if (!onlyKeys(raw, allowed)) recordErrors.push('contiene proprietà non previste.');
    const id = boundedString(raw.id, 36, 36);
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(id)) recordErrors.push('id deve essere un UUID.');
    else if (seenIds.has(id)) recordErrors.push(`id duplicato ${id}.`);
    else seenIds.add(id);
    const artworkId = boundedString(raw.artworkId, 3, 128);
    const artwork = artworkId ? catalogById.get(artworkId) : undefined;
    if (!artworkId || !artwork) recordErrors.push(`artworkId non corrisponde a un’opera del catalogo: ${artworkId || '(mancante)'}.`);
    const title = boundedString(raw.title, 1, 180);
    const note = boundedString(raw.note, 1, 6000);
    if (!title) recordErrors.push('title è obbligatorio (max 180 caratteri).');
    if (!note) recordErrors.push('note è obbligatoria (max 6000 caratteri).');
    if (raw.evidence !== 'documented' && raw.evidence !== 'visual') recordErrors.push('evidence deve essere documented oppure visual.');
    const status = isStatus(raw.status) ? raw.status : null;
    if (!status) recordErrors.push('status non valido (draft, review, published, rejected).');
    const origin = isImportOrigin(raw.origin) ? raw.origin : 'json';
    if (raw.origin !== undefined && !isImportOrigin(raw.origin)) recordErrors.push('origin non valido (manual, json, automated).');
    const contentClass = isContentClass(raw.contentClass) ? raw.contentClass : null;
    if (!contentClass) recordErrors.push('contentClass non valido.');
    const isPrimary = typeof raw.isPrimary === 'boolean' ? raw.isPrimary : false;
    if (typeof raw.isPrimary !== 'boolean') recordErrors.push('isPrimary è obbligatorio e deve essere booleano.');
    if (status === 'published' && contentClass === 'insufficient_sources') recordErrors.push('Un record senza fonti sufficienti non può essere published.');
    const sources = readSources(raw.sources);
    if (!sources) recordErrors.push('sources deve contenere da 1 a 12 fonti HTTPS valide con label e url.');
    const focus = isObject(raw.focus) ? readFocus(raw.focus) : undefined;
    if (!focus) recordErrors.push('focus richiede focusX, focusY, radiusX e radiusY validi fra 0 e 1 (raggi maggiori di zero e non oltre 0,5).');
    const irisRadii = raw.irisRadii === undefined ? undefined : readIrisRadii(raw.irisRadii);
    if (raw.irisRadii !== undefined && !irisRadii) recordErrors.push('irisRadii richiede raggi validi che non superino i raggi di focus.');
    if (focus && irisRadii && (irisRadii.radiusX > focus.radiusX || irisRadii.radiusY > focus.radiusY)) recordErrors.push('irisRadii non può superare i raggi di focus.');
    const referenceImage = isObject(raw.referenceImage) ? readReferenceImage(raw.referenceImage) : undefined;
    if (!referenceImage) recordErrors.push('referenceImage richiede src, larghezza e altezza valide; sha256, se presente, deve essere valido.');
    else if (!referenceImage.src.startsWith('/images/seasonal/') && !isHttpsUrl(referenceImage.src)) recordErrors.push('referenceImage.src deve essere un percorso stagionale locale o un URL HTTPS.');
    const translations = raw.translations === undefined ? undefined : readTranslations(raw.translations);
    if (raw.translations !== undefined && !translations) recordErrors.push('translations deve usare IT, EN, FR, DE, ES o PT e contenere title e/o note validi.');

    if (recordErrors.length) { errors.push(`${prefix}${recordErrors.join(' ')}`); return; }
    const detail: MuseumCuratorialDetail = {
      id: id!, artworkId: artworkId!, title: title!, note: note!, evidence: raw.evidence as MuseumCuratorialDetail['evidence'],
      sources: sources!, focus: focus!, ...(irisRadii ? { irisRadii } : {}), ...(translations ? { translations } : {}),
      referenceImage: referenceImage!, status: status!, isPrimary, origin, contentClass: contentClass!,
    };
    const artworkNow = catalogById.get(detail.artworkId)!;
    if (detail.referenceImage.src !== artworkNow.imageUrl) warnings.push(`${detail.artworkId}: l’immagine di riferimento non coincide con quella attuale; il punto focale richiede verifica.`);
    if (detail.isPrimary && detail.status === 'published') {
      if (seenPrimary.has(detail.artworkId)) errors.push(`${detail.artworkId}: più dettagli principali published nel file.`);
      seenPrimary.add(detail.artworkId);
    }
    const contentKey = `${detail.artworkId}\u0000${detail.title.trim().toLocaleLowerCase()}\u0000${JSON.stringify(detail.focus)}`;
    if (seenContent.has(contentKey)) errors.push(`${detail.artworkId}: record duplicato per titolo e punto focale.`);
    seenContent.add(contentKey);
    details.push(detail);
  });

  const incomingIds = new Set(details.map((detail) => detail.id));
  for (const detail of details) {
    if (detail.status !== 'published' || !detail.isPrimary) continue;
    const conflicting = existing.find((current) => current.artworkId === detail.artworkId
      && current.status === 'published' && current.isPrimary && current.id !== detail.id);
    if (conflicting && !incomingIds.has(conflicting.id)) {
      errors.push(`${detail.artworkId}: esiste già un dettaglio principale attivo. Includilo nel gruppo impostandolo su draft prima di attivare il nuovo.`);
    }
  }

  for (const detail of details) {
    const sameContent = existing.find((current) => current.artworkId === detail.artworkId
      && current.title.trim().toLocaleLowerCase() === detail.title.trim().toLocaleLowerCase()
      && JSON.stringify(current.focus) === JSON.stringify(detail.focus));
    if (sameContent && sameContent.id !== detail.id) warnings.push(`${detail.artworkId}: contenuto simile già archiviato con un altro id (${sameContent.id}).`);
  }

  let newCount = 0, updateCount = 0, unchangedCount = 0;
  for (const detail of details) {
    const prior = existingById.get(detail.id);
    if (!prior) newCount += 1;
    else if (sameMuseumCuratorialContent(prior, detail)) unchangedCount += 1;
    else updateCount += 1;
  }
  return { details, errors, warnings: [...new Set(warnings)], newCount, updateCount, unchangedCount, changeCount: newCount + updateCount };
}

export function sameMuseumCuratorialContent(a: MuseumCuratorialDetail, b: MuseumCuratorialDetail) {
  return stableJson(contentOnly(a)) === stableJson(contentOnly(b));
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

function contentOnly(value: MuseumCuratorialDetail) {
  return {
    artworkId: value.artworkId, title: value.title, note: value.note, evidence: value.evidence,
    sources: value.sources, focus: value.focus, irisRadii: value.irisRadii ?? null,
    translations: value.translations ?? {}, referenceImage: value.referenceImage,
    status: value.status, isPrimary: value.isPrimary, origin: value.origin, contentClass: value.contentClass,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function onlyKeys(value: Record<string, unknown>, allowed: string[]) { return Object.keys(value).every((key) => allowed.includes(key)); }
function boundedString(value: unknown, min: number, max: number): string | undefined {
  return typeof value === 'string' && value.trim().length >= min && value.length <= max ? value.trim() : undefined;
}
function isStatus(value: unknown): value is MuseumDetailStatus { return value === 'draft' || value === 'review' || value === 'published' || value === 'rejected'; }
function isOrigin(value: unknown): value is MuseumDetailOrigin { return value === 'manual' || value === 'json' || value === 'automated' || value === 'legacy'; }
function isImportOrigin(value: unknown): value is Exclude<MuseumDetailOrigin, 'legacy'> { return value === 'manual' || value === 'json' || value === 'automated'; }
function isContentClass(value: unknown): value is MuseumContentClass { return value === 'documented' || value === 'descriptive' || value === 'insufficient_sources'; }
function isUnit(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1; }
function isRadius(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 0.5; }
function readFocus(value: Record<string, unknown>): MuseumObservationFocus | undefined {
  if (!onlyKeys(value, ['focusX', 'focusY', 'radiusX', 'radiusY'])
    || !isUnit(value.focusX) || !isUnit(value.focusY) || !isRadius(value.radiusX) || !isRadius(value.radiusY)) return undefined;
  return { focusX: value.focusX, focusY: value.focusY, radiusX: value.radiusX, radiusY: value.radiusY };
}
function readIrisRadii(value: unknown): { radiusX: number; radiusY: number } | undefined {
  if (!isObject(value) || !onlyKeys(value, ['radiusX', 'radiusY']) || !isRadius(value.radiusX) || !isRadius(value.radiusY)) return undefined;
  return { radiusX: value.radiusX, radiusY: value.radiusY };
}
function readSources(value: unknown): Array<{ label: string; url: string }> | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) return undefined;
  const sources: Array<{ label: string; url: string }> = [];
  for (const source of value) {
    if (!isObject(source) || !onlyKeys(source, ['label', 'url'])) return undefined;
    const label = boundedString(source.label, 1, 160), url = boundedString(source.url, 1, 2048);
    if (!label || !url) return undefined;
    try { const parsed = new URL(url); if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return undefined; }
    catch { return undefined; }
    sources.push({ label, url });
  }
  return sources;
}
function isHttpsUrl(value: string) {
  try { const parsed = new URL(value); return parsed.protocol === 'https:' && !parsed.username && !parsed.password; }
  catch { return false; }
}
function readReferenceImage(value: Record<string, unknown>): MuseumCuratorialDetail['referenceImage'] | undefined {
  if (!onlyKeys(value, ['src', 'width', 'height', 'sha256'])) return undefined;
  const src = boundedString(value.src, 1, 2048);
  if (!src || !Number.isInteger(value.width) || (value.width as number) < 1 || (value.width as number) > 100_000
    || !Number.isInteger(value.height) || (value.height as number) < 1 || (value.height as number) > 100_000
    || (value.sha256 !== undefined && (typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/iu.test(value.sha256)))) return undefined;
  return {
    src, width: value.width as number, height: value.height as number,
    ...(typeof value.sha256 === 'string' ? { sha256: value.sha256.toLowerCase() } : {}),
  };
}
function readTranslations(value: unknown): MuseumCuratorialDetail['translations'] | undefined {
  if (!isObject(value) || !onlyKeys(value, [...MUSEUM_LANGUAGES])) return undefined;
  const translations: NonNullable<MuseumCuratorialDetail['translations']> = {};
  for (const [language, raw] of Object.entries(value)) {
    if (!isObject(raw) || !onlyKeys(raw, ['title', 'note'])) return undefined;
    const title = raw.title === undefined ? undefined : boundedString(raw.title, 1, 180);
    const note = raw.note === undefined ? undefined : boundedString(raw.note, 1, 6000);
    if ((!title && !note) || (raw.title !== undefined && !title) || (raw.note !== undefined && !note)) return undefined;
    translations[language as MuseumLanguage] = { ...(title ? { title } : {}), ...(note ? { note } : {}) };
  }
  return translations;
}
