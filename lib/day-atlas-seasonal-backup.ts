import {
  getAllSeasonalArtworkCatalog,
  getSeasonalArtworkPeriods,
  sanitizeSeasonalArtworkConfig,
  SEASONAL_ARTWORKS,
  SEASONAL_ARTWORK_SEASONS,
  type SeasonId,
} from './seasonal-artwork.ts';

export const DAY_ATLAS_SEASONAL_BACKUP_SCHEMA_VERSION = 1 as const;
export const DAY_ATLAS_SEASONS = SEASONAL_ARTWORK_SEASONS satisfies readonly SeasonId[];

export interface DayAtlasSeasonalBackupSnapshot {
  configRowFound: boolean;
  seasonalArtworkConfig: unknown;
  curatorialRecords: unknown;
  curatorialCount: number;
  snapshotAt: string;
}

export interface DayAtlasSeasonalBackupOptions {
  exportedAt: string;
  appVersion?: string | null;
  commit?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertRecord(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Backup stagionale incompleto: ${label} non è un oggetto valido.`);
}

function isValidDetail(value: unknown): value is Record<string, unknown> {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.artworkId === 'string'
    && typeof value.title === 'string'
    && typeof value.note === 'string'
    && typeof value.evidenceType === 'string'
    && Array.isArray(value.sources)
    && isRecord(value.focus)
    && isRecord(value.referenceImage)
    && typeof value.referenceImage.src === 'string'
    && typeof value.status === 'string'
    && ['draft', 'review', 'published', 'rejected'].includes(value.status)
    && typeof value.isPrimary === 'boolean'
    && typeof value.origin === 'string'
    && typeof value.contentClass === 'string';
}

function getMissingPeriodArtworkReferences(periodOverrides: unknown, catalogIds: ReadonlySet<string>) {
  if (!isRecord(periodOverrides)) return [];
  return DAY_ATLAS_SEASONS.flatMap((season) => {
    const periods = periodOverrides[season];
    if (!Array.isArray(periods)) return [];
    return periods.flatMap((period) => {
      if (!isRecord(period) || typeof period.id !== 'string' || !Array.isArray(period.artworkIds)) return [];
      return period.artworkIds.flatMap((artworkId) => typeof artworkId === 'string' && !catalogIds.has(artworkId)
        ? [`${season}/${period.id}/${artworkId}`]
        : []);
    });
  });
}

function hasBinaryOrSensitiveValue(value: unknown, path = ''): string | undefined {
  if (typeof value === 'string') {
    if (/^data:/iu.test(value)) return path || 'valore';
    if (/[?&](?:access[_-]?token|refresh[_-]?token|token|api[_-]?key|key|secret|credential|signature|sig|authorization)=|\bBearer\s+[a-z0-9._~-]{12,}/iu.test(value)) {
      return path || 'valore';
    }
    return undefined;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const violation = hasBinaryOrSensitiveValue(value[index], `${path}[${index}]`);
      if (violation) return violation;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  for (const [key, entry] of Object.entries(value)) {
    const nextPath = path ? `${path}.${key}` : key;
    if (/(?:access.?token|refresh.?token|secret|credential|password|service.?role|session|api.?key|base64|binary)/iu.test(key)) {
      return nextPath;
    }
    const violation = hasBinaryOrSensitiveValue(entry, nextPath);
    if (violation) return violation;
  }
  return undefined;
}

export function validateDayAtlasSeasonalBackup(value: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(value)) return ['Il backup non è un oggetto JSON.'];
  if (value.schemaVersion !== DAY_ATLAS_SEASONAL_BACKUP_SCHEMA_VERSION) errors.push('Versione dello schema assente o non supportata.');
  if (value.type !== 'day-atlas-seasonal-artwork-backup') errors.push('Tipo di backup non riconosciuto.');
  if (typeof value.exportedAt !== 'string' || Number.isNaN(Date.parse(value.exportedAt))) errors.push('Data di esportazione non valida.');
  if (!isRecord(value.project) || value.project.id !== 'taccuino-del-giorno-day-atlas') errors.push('Identificativo del progetto assente o non valido.');
  if (!isRecord(value.source) || value.source.consistentSnapshot !== true || value.source.readOnly !== true) errors.push('La provenienza non garantisce uno snapshot coerente in sola lettura.');

  const configuration = value.configuration;
  const catalog = value.catalog;
  const archive = value.curatorialArchive;
  const counts = value.counts;
  if (!isRecord(configuration) || !isRecord(configuration.saved) || !isRecord(configuration.resolved)) {
    errors.push('Configurazione stagionale assente o incompleta.');
  } else if (configuration.saved.rowExists !== true || !isRecord(configuration.saved.value)) {
    errors.push('La configurazione stagionale persistita non è disponibile.');
  }
  if (!isRecord(catalog) || !Array.isArray(catalog.baseBySeason) || !Array.isArray(catalog.resolved) || !Array.isArray(catalog.periodsBySeason) || !Array.isArray(catalog.unassignedArtworkIds)) {
    errors.push('Catalogo stagionale assente o incompleto.');
  }
  if (!isRecord(archive) || archive.source !== 'supabase.museum_curatorial_details' || archive.persistedOnly !== true || archive.localLegacyPrototypesIncluded !== false || !Array.isArray(archive.records)) {
    errors.push('Archivio curatoriale assente o non identificato come persistito.');
  }
  if (!isRecord(counts)) errors.push('Conteggi di controllo assenti.');
  if (errors.length) return errors;

  assertRecord(configuration, 'configuration');
  assertRecord(catalog, 'catalog');
  assertRecord(archive, 'curatorialArchive');
  assertRecord(counts, 'counts');
  const diagnostics = isRecord(value.diagnostics) ? value.diagnostics : null;

  const resolved = catalog.resolved as unknown[];
  const baseBySeason = catalog.baseBySeason as unknown[];
  const periodsBySeason = catalog.periodsBySeason as unknown[];
  const unassigned = catalog.unassignedArtworkIds as unknown[];
  const records = archive.records as unknown[];
  const resolvedIds = new Set(resolved.filter(isRecord).map((artwork) => artwork.id).filter((id): id is string => typeof id === 'string'));
  if (resolvedIds.size !== resolved.length || resolved.some((artwork) => !isRecord(artwork) || typeof artwork.id !== 'string')) {
    errors.push('Il catalogo risolto contiene opere incomplete o identificativi duplicati.');
  }
  const periodReferences: string[] = [];
  let periodCount = 0;
  let assignmentCount = 0;
  for (const season of periodsBySeason) {
    if (!isRecord(season) || !DAY_ATLAS_SEASONS.includes(season.season as SeasonId) || !Array.isArray(season.periods)) {
      errors.push('Una stagione non contiene periodi validi.');
      continue;
    }
    for (const period of season.periods) {
      if (!isRecord(period) || typeof period.id !== 'string' || !Array.isArray(period.artworkIds)) {
        errors.push('Un sottoperiodo è incompleto.');
        continue;
      }
      periodCount += 1;
      for (const artworkId of period.artworkIds) {
        if (typeof artworkId !== 'string') errors.push(`Un riferimento opera nel periodo ${period.id} non è valido.`);
        else {
          assignmentCount += 1;
          if (!resolvedIds.has(artworkId)) periodReferences.push(`${season.season}/${period.id}/${artworkId}`);
        }
      }
    }
  }
  periodReferences.push(...getMissingPeriodArtworkReferences(catalog.periodOverrides, resolvedIds));
  if (new Set(periodsBySeason.filter(isRecord).map((season) => season.season)).size !== DAY_ATLAS_SEASONS.length) {
    errors.push('Il backup non contiene tutte e quattro le stagioni.');
  }
  for (const season of baseBySeason) {
    if (!isRecord(season) || !DAY_ATLAS_SEASONS.includes(season.season as SeasonId) || !Array.isArray(season.artworks)) {
      errors.push('Il catalogo di origine non contiene quattro stagioni valide.');
      break;
    }
  }
  if (baseBySeason.length !== DAY_ATLAS_SEASONS.length
    || new Set(baseBySeason.filter(isRecord).map((season) => season.season)).size !== DAY_ATLAS_SEASONS.length) {
    errors.push('Il catalogo di origine non contiene tutte e quattro le stagioni.');
  }
  if (records.some((record) => !isValidDetail(record))) errors.push('Uno o più record curatorali non sono completi.');
  if (records.length !== counts.curatorialRecordCount) errors.push('Il conteggio dei record curatorali non corrisponde ai dati esportati.');
  if (archive.snapshotCount !== records.length) errors.push('Il conteggio dello snapshot curatoriale non corrisponde ai record esportati.');
  if (resolved.length !== counts.resolvedArtworkCount) errors.push('Il conteggio del catalogo non corrisponde ai dati esportati.');
  if (periodCount !== counts.periodCount) errors.push('Il conteggio dei periodi non corrisponde ai dati esportati.');
  if (assignmentCount !== counts.rotationAssignmentCount) errors.push('Il conteggio delle assegnazioni non corrisponde ai dati esportati.');
  if (unassigned.length !== counts.unassignedArtworkCount) errors.push('Il conteggio delle opere non assegnate non corrisponde ai dati esportati.');
  if (counts.curatorialSnapshotCount !== records.length) errors.push('Il conteggio dello snapshot Supabase non corrisponde ai record esportati.');
  if (!diagnostics || !Array.isArray(diagnostics.periodReferencesMissingFromCatalog)
    || JSON.stringify([...diagnostics.periodReferencesMissingFromCatalog].sort()) !== JSON.stringify([...periodReferences].sort())) {
    errors.push('La diagnosi dei riferimenti stagionali non è coerente con i periodi esportati.');
  }
  const orphanArtworkIds = [...new Set(records.filter(isRecord)
    .map((record) => record.artworkId)
    .filter((id): id is string => typeof id === 'string' && !resolvedIds.has(id)))].sort();
  if (!diagnostics || !Array.isArray(diagnostics.orphanCuratorialArtworkIds)
    || JSON.stringify(diagnostics.orphanCuratorialArtworkIds) !== JSON.stringify(orphanArtworkIds)) {
    errors.push('La diagnosi delle opere curatorali orfane non è coerente con i record esportati.');
  }
  const assignedIds = new Set(periodsBySeason.flatMap((season) => isRecord(season) && Array.isArray(season.periods)
    ? season.periods.flatMap((period) => isRecord(period) && Array.isArray(period.artworkIds)
      ? period.artworkIds.filter((id): id is string => typeof id === 'string')
      : [])
    : []));
  const expectedUnassigned = [...resolvedIds].filter((id) => !assignedIds.has(id)).sort();
  if (JSON.stringify([...unassigned].filter((id): id is string => typeof id === 'string').sort()) !== JSON.stringify(expectedUnassigned)) {
    errors.push('L’elenco delle opere non assegnate è incompleto o non corrisponde alla rotazione esportata.');
  }
  if (unassigned.some((id) => typeof id !== 'string' || !resolvedIds.has(id) || assignedIds.has(id))) {
    errors.push('Le opere non assegnate non corrispondono al catalogo e alla rotazione esportati.');
  }
  if (typeof counts.baseArtworkCount !== 'number' || baseBySeason.reduce<number>((sum, season) => sum + (isRecord(season) && Array.isArray(season.artworks) ? season.artworks.length : 0), 0) !== counts.baseArtworkCount) {
    errors.push('Il conteggio del catalogo originale non corrisponde ai dati esportati.');
  }
  const statusCounts = isRecord(counts.curatorialStatusCounts) ? counts.curatorialStatusCounts : null;
  if (!statusCounts || ['draft', 'review', 'published', 'rejected'].some((status) => (
    typeof statusCounts[status] !== 'number'
    || records.filter((record) => isRecord(record) && record.status === status).length !== statusCounts[status]
  ))) errors.push('I conteggi degli stati curatorali non corrispondono ai record esportati.');
  if (typeof counts.curatorialOrphanRecordCount !== 'number'
    || records.filter((record) => isRecord(record) && typeof record.artworkId === 'string' && !resolvedIds.has(record.artworkId)).length !== counts.curatorialOrphanRecordCount) {
    errors.push('Il conteggio degli approfondimenti orfani non corrisponde ai dati esportati.');
  }
  const violation = hasBinaryOrSensitiveValue(value);
  if (violation) errors.push(`Il backup contiene un campo binario o sensibile non esportabile (${violation}).`);
  return errors;
}

export function createDayAtlasSeasonalBackup(
  snapshot: DayAtlasSeasonalBackupSnapshot,
  options: DayAtlasSeasonalBackupOptions,
) {
  if (!snapshot.configRowFound || !isRecord(snapshot.seasonalArtworkConfig)) {
    throw new Error('La configurazione stagionale salvata non è disponibile; backup non creato.');
  }
  if (!Array.isArray(snapshot.curatorialRecords) || !Number.isInteger(snapshot.curatorialCount)
    || snapshot.curatorialCount < 0 || snapshot.curatorialRecords.length !== snapshot.curatorialCount) {
    throw new Error('La lettura dell’Archivio curatoriale non è completa; backup non creato.');
  }
  if (snapshot.curatorialRecords.some((record) => !isValidDetail(record))) {
    throw new Error('Sono presenti record curatorali non leggibili; backup non creato.');
  }
  if (Number.isNaN(Date.parse(snapshot.snapshotAt)) || Number.isNaN(Date.parse(options.exportedAt))) {
    throw new Error('La data dello snapshot non è valida; backup non creato.');
  }

  const persistedConfig = snapshot.seasonalArtworkConfig;
  const resolvedConfig = sanitizeSeasonalArtworkConfig(persistedConfig);
  const resolvedCatalog = getAllSeasonalArtworkCatalog(resolvedConfig);
  const resolvedIds = new Set(resolvedCatalog.map((artwork) => artwork.id));
  const periodsBySeason = DAY_ATLAS_SEASONS.map((season) => ({
    season,
    periods: getSeasonalArtworkPeriods(season, resolvedConfig).map((period) => ({
      id: period.id,
      label: period.label,
      start: period.start,
      end: period.end,
      artworkIds: [...period.artworkIds],
    })),
  }));
  const assignedIds = new Set(periodsBySeason.flatMap((season) => season.periods.flatMap((period) => period.artworkIds)));
  const unassignedArtworkIds = resolvedCatalog.filter((artwork) => !assignedIds.has(artwork.id)).map((artwork) => artwork.id);
  const periodReferencesMissingFromCatalog = [...new Set([
    ...periodsBySeason.flatMap((season) => season.periods.flatMap((period) => period.artworkIds
      .filter((artworkId) => !resolvedIds.has(artworkId))
      .map((artworkId) => `${season.season}/${period.id}/${artworkId}`))),
    ...getMissingPeriodArtworkReferences(persistedConfig.periods, resolvedIds),
  ])].sort();
  const curatorialRecords = snapshot.curatorialRecords as Array<Record<string, unknown>>;
  const orphanCuratorialArtworkIds = [...new Set(curatorialRecords
    .map((record) => record.artworkId)
    .filter((artworkId): artworkId is string => typeof artworkId === 'string' && !resolvedIds.has(artworkId)))].sort();
  const statusNames = ['draft', 'review', 'published', 'rejected'] as const;
  const curatorialStatusCounts = Object.fromEntries(statusNames.map((status) => [
    status,
    curatorialRecords.filter((record) => record.status === status).length,
  ]));

  const baseBySeason = DAY_ATLAS_SEASONS.map((season) => ({ season, artworks: [...(SEASONAL_ARTWORKS[season] ?? [])] }));
  const backup = {
    schemaVersion: DAY_ATLAS_SEASONAL_BACKUP_SCHEMA_VERSION,
    type: 'day-atlas-seasonal-artwork-backup',
    exportedAt: options.exportedAt,
    project: {
      id: 'taccuino-del-giorno-day-atlas',
      application: 'Day Atlas',
      appVersion: options.appVersion ?? null,
      commit: options.commit ?? null,
    },
    source: {
      database: 'Supabase',
      snapshotAt: snapshot.snapshotAt,
      consistentSnapshot: true,
      readOnly: true,
    },
    configuration: {
      saved: { rowExists: snapshot.configRowFound, value: persistedConfig },
      resolved: resolvedConfig,
    },
    catalog: {
      baseBySeason,
      resolved: resolvedCatalog,
      overrides: isRecord(persistedConfig) && isRecord(persistedConfig.artworks) ? persistedConfig.artworks : {},
      periodOverrides: isRecord(persistedConfig) && isRecord(persistedConfig.periods) ? persistedConfig.periods : {},
      periodsBySeason,
      rotationOrder: periodsBySeason.map(({ season, periods }) => ({
        season,
        periods: periods.map(({ id, artworkIds }) => ({ id, artworkIds })),
      })),
      unassignedArtworkIds,
    },
    curatorialArchive: {
      source: 'supabase.museum_curatorial_details',
      persistedOnly: true,
      localLegacyPrototypesIncluded: false,
      snapshotCount: snapshot.curatorialCount,
      records: curatorialRecords,
    },
    counts: {
      baseArtworkCount: baseBySeason.reduce((count, season) => count + season.artworks.length, 0),
      resolvedArtworkCount: resolvedCatalog.length,
      seasonalOverrideCount: Object.keys(isRecord(persistedConfig) && isRecord(persistedConfig.artworks) ? persistedConfig.artworks : {}).length,
      periodCount: periodsBySeason.reduce((count, season) => count + season.periods.length, 0),
      rotationAssignmentCount: periodsBySeason.reduce((count, season) => count + season.periods.reduce((sum, period) => sum + period.artworkIds.length, 0), 0),
      unassignedArtworkCount: unassignedArtworkIds.length,
      curatorialRecordCount: curatorialRecords.length,
      curatorialSnapshotCount: snapshot.curatorialCount,
      curatorialStatusCounts,
      curatorialOrphanRecordCount: curatorialRecords.filter((record) => typeof record.artworkId === 'string' && !resolvedIds.has(record.artworkId)).length,
      localLegacyPrototypeCountIncluded: 0,
    },
    diagnostics: {
      periodReferencesMissingFromCatalog,
      orphanCuratorialArtworkIds,
    },
  };

  const validationErrors = validateDayAtlasSeasonalBackup(backup);
  if (validationErrors.length) throw new Error(`Backup non valido: ${validationErrors.join(' ')}`);
  return backup;
}
