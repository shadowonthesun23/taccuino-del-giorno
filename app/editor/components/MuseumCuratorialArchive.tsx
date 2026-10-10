'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import {
  getAllSeasonalArtworkCatalog,
  type SeasonId,
  type SeasonalArtwork,
  type SeasonalArtworkConfig,
} from '@/lib/seasonal-artwork';
import {
  MUSEUM_CURATORIAL_SCHEMA_VERSION,
  MUSEUM_LANGUAGES,
  museumCuratorialDetailsToBundle,
  sameMuseumCuratorialContent,
  validateMuseumCuratorialImport,
  type MuseumCuratorialDetail,
  type MuseumCuratorialImportPreview,
  type MuseumDetailStatus,
  type MuseumLanguage,
} from '@/lib/museum-curatorial-archive';
import {
  assertMuseumCuratorialPublicationVerified,
  filterMuseumCuratorialArtworks,
  filterMuseumCuratorialDetails,
  getAuthoritativeMuseumCuratorialRecords,
  getMuseumCuratorialImportImpactSignature,
  getMuseumCuratorialImportImpacts,
  getMuseumCuratorialPrimaryTransfer,
  getPersistedMuseumCuratorialStatus,
  isPersistedMuseumCuratorialPublicationTransition,
  mergeMuseumCuratorialRecordsPreservingDrafts,
  resolveMuseumCuratorialPrimaryTransfer,
  saveMuseumCuratorialDetailsAndReadBack,
  shouldCreateMuseumCuratorialDetailAsPrimary,
  type MuseumCuratorialStatusFilter,
} from '@/lib/museum-curatorial-editor';
import type { PreviewGeometry } from '@/lib/museum-curatorial-preview';
import { MuseumCuratorialFocusEditor } from './MuseumCuratorialFocusEditor';
import styles from './MuseumCuratorialArchive.module.css';

const STATUS_LABELS: Record<MuseumDetailStatus, string> = {
  draft: 'Bozza', review: 'Da verificare', published: 'Pubblicato', rejected: 'Non pubblicabile',
};
const SEASONS: Array<{ id: SeasonId; label: string }> = [
  { id: 'spring', label: 'Primavera' }, { id: 'summer', label: 'Estate' },
  { id: 'autumn', label: 'Autunno' }, { id: 'winter', label: 'Inverno' },
];
const IMPORT_MAX_BYTES = 2_000_000;

type ArchiveReply = {
  available?: boolean;
  catalogReady?: boolean;
  records: MuseumCuratorialDetail[];
  persistedRecords?: MuseumCuratorialDetail[];
  invalidRecords?: number;
  catalogCount?: number;
  message?: string | null;
};
type ParsedPreview = {
  result: MuseumCuratorialImportPreview;
  message?: string;
};

type ArchiveNavigationRequest = { artworkId: string; sequence: number };

function newDetail(artwork: SeasonalArtwork, isPrimary: boolean): MuseumCuratorialDetail {
  const sourceUrl = artwork.imageSourceUrl || artwork.sourceUrl;
  const safeSource = (() => { try { return new URL(sourceUrl).protocol === 'https:' ? sourceUrl : ''; } catch { return ''; } })();
  return {
    id: crypto.randomUUID(), artworkId: artwork.id, title: '', note: '',
    evidence: 'visual', sources: [{ label: artwork.collection || artwork.artist || 'Fonte', url: safeSource }],
    focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.15, radiusY: 0.15 },
    referenceImage: {
      src: artwork.imageUrl, width: artwork.storageWidth ?? 1000, height: artwork.storageHeight ?? 1000,
    },
    status: 'draft', isPrimary, origin: 'manual', contentClass: 'descriptive',
  };
}

function bundle(details: MuseumCuratorialDetail[]) {
  return museumCuratorialDetailsToBundle(details);
}

function isStale(detail: MuseumCuratorialDetail, artwork: SeasonalArtwork) {
  return detail.referenceImage.src !== artwork.imageUrl
    || (artwork.storageWidth !== undefined && detail.referenceImage.width !== artwork.storageWidth)
    || (artwork.storageHeight !== undefined && detail.referenceImage.height !== artwork.storageHeight);
}

function downloadableName(scope: string) {
  return `day-atlas-archivio-curatoriale-${scope}.json`;
}

export function MuseumCuratorialArchive({
  config,
  navigationRequest,
  removalNotice,
  onNavigateToSeasonalArtwork,
  onPendingChanges,
  onActivityChange,
}: {
  config: SeasonalArtworkConfig;
  navigationRequest?: ArchiveNavigationRequest | null;
  removalNotice?: ArchiveNavigationRequest | null;
  onNavigateToSeasonalArtwork?: (artworkId: string, season?: SeasonId) => void;
  onPendingChanges?: (artworkIds: string[]) => void;
  onActivityChange?: (busy: boolean) => void;
}) {
  const catalog = useMemo(() => getAllSeasonalArtworkCatalog(config), [config]);
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState<MuseumCuratorialDetail[]>([]);
  const [persistedRecords, setPersistedRecords] = useState<MuseumCuratorialDetail[]>([]);
  const [available, setAvailable] = useState(false);
  const [catalogReady, setCatalogReady] = useState(false);
  const [invalidRecordCount, setInvalidRecordCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState('Caricamento archivio curatoriale…');
  const [query, setQuery] = useState('');
  const [seasonFilter, setSeasonFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<MuseumCuratorialStatusFilter>('all');
  const [selectedArtworkId, setSelectedArtworkId] = useState('');
  const [selectedDetailId, setSelectedDetailId] = useState('');
  const [importText, setImportText] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [confirmedImportSignature, setConfirmedImportSignature] = useState('');
  const busyRef = useRef(false);
  const navigationHandledRef = useRef(0);
  const navigationScrolledRef = useRef(0);
  const removalHandledRef = useRef(0);
  const detailEditorRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/editor/museum-curatorial-details', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as ArchiveReply | null;
        if (!response.ok || !payload) throw new Error((payload as { message?: string } | null)?.message || 'Archivio curatoriale non disponibile.');
        if (cancelled) return;
        const loaded = Array.isArray(payload.records) ? payload.records : [];
        const persisted = Array.isArray(payload.persistedRecords)
          ? payload.persistedRecords
          : loaded.filter((record) => record.origin !== 'legacy');
        setRecords((local) => mergeMuseumCuratorialRecordsPreservingDrafts(loaded, local, []));
        setPersistedRecords(persisted);
        setAvailable(payload.available === true);
        setCatalogReady(payload.catalogReady === true);
        setInvalidRecordCount(payload.invalidRecords ?? 0);
        setArchiveMessage(payload.message || (payload.available ? 'Archivio curatoriale persistente pronto.' : 'Archivio persistente non disponibile.'));
      })
      .catch((error: unknown) => {
        if (!cancelled) setArchiveMessage(error instanceof Error ? error.message : 'Archivio curatoriale non disponibile.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const recordCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of records) counts.set(record.artworkId, (counts.get(record.artworkId) ?? 0) + 1);
    return counts;
  }, [records]);
  const withDetails = catalog.filter((artwork) => recordCounts.has(artwork.id)).length;
  const savedArtworks = new Set(persistedRecords.map((record) => record.artworkId)).size;
  const demoArtworks = catalog.filter((artwork) => records.some((record) => record.artworkId === artwork.id && record.origin === 'legacy')).length;
  const pendingEditCount = records.filter((record) => record.origin !== 'legacy'
    && (!persistedRecords.some((saved) => saved.id === record.id)
      || !sameMuseumCuratorialContent(persistedRecords.find((saved) => saved.id === record.id)!, record))).length;
  const pendingArtworkIds = useMemo(() => [...new Set(records
    .filter((record) => (record.origin !== 'legacy' || persistedRecords.some((saved) => saved.id === record.id))
      && (!persistedRecords.some((saved) => saved.id === record.id)
        || !sameMuseumCuratorialContent(persistedRecords.find((saved) => saved.id === record.id)!, record)))
    .map((record) => record.artworkId))].sort(), [persistedRecords, records]);
  const catalogIds = useMemo(() => new Set(catalog.map((artwork) => artwork.id)), [catalog]);
  const orphanGroups = useMemo(() => {
    const groups = new Map<string, MuseumCuratorialDetail[]>();
    for (const record of persistedRecords) {
      if (catalogIds.has(record.artworkId)) continue;
      groups.set(record.artworkId, [...(groups.get(record.artworkId) ?? []), record]);
    }
    return [...groups.entries()].map(([artworkId, details]) => ({ artworkId, details }));
  }, [catalogIds, persistedRecords]);
  const needsReview = invalidRecordCount + records.filter((record) => record.status === 'review'
    || catalog.some((artwork) => artwork.id === record.artworkId && isStale(record, artwork))).length;

  useEffect(() => {
    onPendingChanges?.(pendingArtworkIds);
  }, [onPendingChanges, pendingArtworkIds]);

  useEffect(() => {
    onActivityChange?.(loading || busy);
  }, [busy, loading, onActivityChange]);

  useEffect(() => {
    if (!removalNotice || removalHandledRef.current === removalNotice.sequence) return;
    const frame = window.requestAnimationFrame(() => {
      removalHandledRef.current = removalNotice.sequence;
      setRecords((current) => current.filter((record) => record.artworkId !== removalNotice.artworkId));
      setPersistedRecords((current) => current.filter((record) => record.artworkId !== removalNotice.artworkId));
      setSelectedArtworkId((current) => current === removalNotice.artworkId ? '' : current);
      setSelectedDetailId('');
      setSaveMessage('Dati curatorali rimossi insieme all’opera.');
      setSaveError(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [removalNotice]);

  const filteredCatalog = useMemo(() => filterMuseumCuratorialArtworks(catalog, records, persistedRecords, statusFilter).filter((artwork) => {
    const matchesQuery = `${artwork.artist} ${artwork.title}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
    const matchesSeason = seasonFilter === 'all' || artwork.season === seasonFilter;
    return matchesQuery && matchesSeason;
  }), [catalog, persistedRecords, query, records, seasonFilter, statusFilter]);

  const activeArtworkId = filteredCatalog.some((artwork) => artwork.id === selectedArtworkId)
    ? selectedArtworkId
    : filteredCatalog[0]?.id ?? '';
  const selectedArtwork = catalog.find((artwork) => artwork.id === activeArtworkId);
  const selectedArtworkRecords = records.filter((record) => record.artworkId === activeArtworkId);
  const selectedRecords = filterMuseumCuratorialDetails(selectedArtworkRecords, persistedRecords, statusFilter);
  const selectedDetail = selectedRecords.find((record) => record.id === selectedDetailId) ?? selectedRecords[0];

  useEffect(() => {
    if (!navigationRequest || loading || navigationHandledRef.current === navigationRequest.sequence) return;
    const artwork = catalog.find((candidate) => candidate.id === navigationRequest.artworkId);
    if (!artwork) return;
    const request = navigationRequest;
    const frame = window.requestAnimationFrame(() => {
      if (navigationHandledRef.current === request.sequence) return;
      navigationHandledRef.current = request.sequence;
      const statusVisible = filterMuseumCuratorialArtworks(catalog, records, persistedRecords, statusFilter)
        .some((candidate) => candidate.id === artwork.id);
      if (!statusVisible) setStatusFilter('all');
      const queryVisible = `${artwork.artist} ${artwork.title}`.toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase());
      if (!queryVisible) setQuery('');
      if (seasonFilter !== 'all' && seasonFilter !== artwork.season) setSeasonFilter(artwork.season ?? 'all');
      setSelectedArtworkId(artwork.id);
      setOpen(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [catalog, loading, navigationRequest, persistedRecords, query, records, seasonFilter, statusFilter]);

  useEffect(() => {
    if (!navigationRequest || loading || !open || activeArtworkId !== navigationRequest.artworkId
      || navigationScrolledRef.current === navigationRequest.sequence) return undefined;
    navigationScrolledRef.current = navigationRequest.sequence;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        detailEditorRef.current?.scrollIntoView({
          behavior: reduceMotion ? 'instant' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [activeArtworkId, loading, navigationRequest, open]);

  const parsedPreview = useMemo<ParsedPreview | null>(() => {
    if (!importText.trim()) return null;
    if (new Blob([importText]).size > IMPORT_MAX_BYTES) {
      return { result: { details: [], errors: [], warnings: [], newCount: 0, updateCount: 0, unchangedCount: 0, changeCount: 0 }, message: 'Il JSON supera il limite di 2 MB.' };
    }
    try {
      const input = JSON.parse(importText) as unknown;
      return { result: validateMuseumCuratorialImport(input, catalog, persistedRecords) };
    } catch {
      return { result: { details: [], errors: [], warnings: [], newCount: 0, updateCount: 0, unchangedCount: 0, changeCount: 0 }, message: 'Il testo non è JSON valido.' };
    }
  }, [catalog, importText, persistedRecords]);

  const importImpacts = useMemo(() => parsedPreview
    ? getMuseumCuratorialImportImpacts(parsedPreview.result.details, persistedRecords)
    : [], [parsedPreview, persistedRecords]);
  const importImpactSignature = useMemo(() => parsedPreview && importImpacts.length > 0
    ? getMuseumCuratorialImportImpactSignature(parsedPreview.result.details, persistedRecords)
    : '', [importImpacts.length, parsedPreview, persistedRecords]);
  const importUpdatesConfirmed = importImpacts.length === 0 || confirmedImportSignature === importImpactSignature;

  const editPreview = (() => {
    if (!selectedArtwork || !selectedDetail) return null;
    const candidate = records.filter((record) => record.artworkId === selectedArtwork.id).map((record) => ({ ...record }));
    const index = candidate.findIndex((record) => record.id === selectedDetail.id);
    if (index < 0) return null;
    candidate[index] = selectedDetail;
    return validateMuseumCuratorialImport(bundle(candidate), catalog, persistedRecords);
  })();

  const authoritativeArtworkRecords = getAuthoritativeMuseumCuratorialRecords(selectedArtworkRecords, persistedRecords);
  const primaryTransfer = editPreview
    ? getMuseumCuratorialPrimaryTransfer(editPreview.details, authoritativeArtworkRecords)
    : undefined;
  const visibleEditErrors = editPreview?.errors.filter((error) => !(primaryTransfer
    && (error.includes('esiste già un dettaglio principale attivo')
      || error.includes('più dettagli principali published nel file')))) ?? [];

  const updateSelected = (patch: Partial<MuseumCuratorialDetail>) => {
    if (!selectedDetail || busyRef.current) return;
    setSaveMessage('Modifiche non salvate');
    setSaveError(false);
    setRecords((current) => current.map((record) => record.id === selectedDetail.id ? { ...record, ...patch, origin: 'manual' } : record));
  };

  const updateSelectedGeometry = (geometry: PreviewGeometry) => {
    if (!selectedDetail || busyRef.current) return;
    setSaveMessage('Modifiche non salvate');
    setSaveError(false);
    setRecords((current) => current.map((record) => record.id === selectedDetail.id ? { ...record, ...geometry } : record));
  };

  const refreshArchive = async (snapshot?: ArchiveReply) => {
    let payload = snapshot;
    if (!payload) {
      const response = await fetch('/api/editor/museum-curatorial-details', { cache: 'no-store' });
      payload = await response.json().catch(() => null) as ArchiveReply | null ?? undefined;
      if (!response.ok || !payload) throw new Error('Rilettura dell’archivio non riuscita.');
    }
    const loaded = Array.isArray(payload.records) ? payload.records : [];
    const persisted = Array.isArray(payload.persistedRecords)
      ? payload.persistedRecords
      : loaded.filter((record) => record.origin !== 'legacy');
    setRecords((local) => mergeMuseumCuratorialRecordsPreservingDrafts(loaded, local, persistedRecords));
    setPersistedRecords(persisted);
    setAvailable(payload.available === true);
    setCatalogReady(payload.catalogReady === true);
    setInvalidRecordCount(payload.invalidRecords ?? 0);
    setArchiveMessage(payload.message || 'Archivio ricaricato.');
    return { records: loaded, persistedRecords: persisted };
  };

  const saveCuratorialRecords = async (
    proposedRecords: MuseumCuratorialDetail[],
    options: { verifyPublishedDetailId?: string } = {},
  ) => {
    if (busyRef.current || !available || !catalogReady || !selectedArtwork) return false;
    const resolved = resolveMuseumCuratorialPrimaryTransfer(proposedRecords, authoritativeArtworkRecords, (transfer) => window.confirm(
      `«${transfer.next.title}» diventerà il dettaglio principale pubblicato e «${transfer.previous.title}» passerà in bozza. Confermi la sostituzione?`,
    ));
    if (!resolved) {
      const transfer = getMuseumCuratorialPrimaryTransfer(proposedRecords, authoritativeArtworkRecords);
      if (transfer) {
        setSaveMessage(`Sostituzione annullata: «${transfer.previous.title}» resta il dettaglio principale pubblicato.`);
        setSaveError(false);
      }
      return false;
    }
    const detailsToSave = resolved.records;

    const preview = validateMuseumCuratorialImport(bundle(detailsToSave), catalog, persistedRecords);
    if (preview.errors.length) {
      setSaveMessage(preview.errors[0]!);
      setSaveError(true);
      return false;
    }
    const changedIds = new Set(preview.details.filter((detail) => {
      const original = persistedRecords.find((record) => record.id === detail.id);
      return !original || !sameMuseumCuratorialContent(original, detail);
    }).map((detail) => detail.id));
    const changedDetails = preview.details.filter((detail) => changedIds.has(detail.id));
    if (!changedDetails.length) {
      setSaveMessage('Nessuna modifica da salvare.');
      setSaveError(false);
      return false;
    }

    busyRef.current = true;
    setBusy(true);
    setSaveMessage(options.verifyPublishedDetailId ? 'Pubblicazione in corso…' : 'Salvataggio in corso…');
    setSaveError(false);
    setRecords((current) => current.map((record) => {
      const planned = detailsToSave.find((detail) => detail.id === record.id);
      return planned ? { ...record, status: planned.status, isPrimary: planned.isPrimary } : record;
    }));
    try {
      const payload = await saveMuseumCuratorialDetailsAndReadBack(fetch, changedDetails, options.verifyPublishedDetailId);
      const refreshed = await refreshArchive(payload);
      if (options.verifyPublishedDetailId) {
        assertMuseumCuratorialPublicationVerified(refreshed.persistedRecords, options.verifyPublishedDetailId);
        setSaveMessage('Pubblicato nel Museo. Stato verificato rileggendo il server.');
      } else {
        setSaveMessage('Dettaglio salvato nell’archivio.');
      }
      setSaveError(false);
      return true;
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Salvataggio non riuscito.');
      setSaveError(true);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const saveArtworkRecords = async () => {
    if (!selectedArtwork || !selectedDetail || !available || !catalogReady || !editPreview || busyRef.current) return;
    if (visibleEditErrors.length) {
      setSaveMessage(visibleEditErrors[0]!);
      setSaveError(true);
      return;
    }
    const selectedWasPublished = persistedRecords.some((record) => record.id === selectedDetail.id && record.status === 'published');
    const verifyPublishedDetailId = selectedDetail.status === 'published' && !selectedWasPublished
      ? selectedDetail.id
      : undefined;
    await saveCuratorialRecords(editPreview.details, { verifyPublishedDetailId });
  };

  const changeSelectedStatus = (status: MuseumDetailStatus) => {
    if (!selectedDetail || busyRef.current || status === selectedDetail.status) return;
    const saved = persistedRecords.find((record) => record.id === selectedDetail.id);
    if (isPersistedMuseumCuratorialPublicationTransition(selectedDetail.id, status, persistedRecords)) {
      const proposed = selectedArtworkRecords.map((record) => record.id === selectedDetail.id
        ? { ...record, status: 'published' as const, origin: 'manual' as const }
        : record);
      void saveCuratorialRecords(proposed, { verifyPublishedDetailId: selectedDetail.id });
      return;
    }
    updateSelected({ status });
    if (status === 'published' && !saved) {
      setSaveMessage('Dettaglio non ancora salvato: completa i campi e usa «Salva e pubblica».');
      setSaveError(false);
    }
  };

  const addDetail = () => {
    if (!selectedArtwork || loading || busyRef.current) return;
    const currentDetails = getAuthoritativeMuseumCuratorialRecords(selectedArtworkRecords, persistedRecords);
    const detail = newDetail(selectedArtwork, shouldCreateMuseumCuratorialDetailAsPrimary(currentDetails));
    setStatusFilter('all');
    setRecords((current) => [...current, detail]);
    setSelectedDetailId(detail.id);
    setSaveMessage('Nuova bozza locale · completa titolo, nota e fonte prima del salvataggio.');
    setSaveError(false);
  };

  const receiveFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) { setImportText(''); setSaveMessage('Il file supera il limite di 2 MB.'); setSaveError(true); return; }
    try { setImportText(await file.text()); setSaveMessage('JSON caricato: controlla errori, avvisi e riepilogo prima di confermare.'); setSaveError(false); }
    catch { setImportText(''); setSaveMessage('Impossibile leggere il file JSON.'); setSaveError(true); }
  };

  const confirmImport = async () => {
    const preview = parsedPreview?.result;
    if (!preview || preview.errors.length || !available || !catalogReady || !preview.changeCount
      || !importUpdatesConfirmed || busyRef.current) return;
    const existingById = new Map(persistedRecords.map((record) => [record.id, record]));
    const details = preview.details.filter((detail) => {
      const prior = existingById.get(detail.id);
      return !prior || !sameMuseumCuratorialContent(prior, detail);
    });
    busyRef.current = true;
    setBusy(true); setSaveMessage('Importazione in corso…');
    try {
      const response = await fetch('/api/editor/museum-curatorial-details', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(importImpacts.length ? { 'X-Confirm-Existing-Curatorial-Impact': importImpactSignature } : {}),
        },
        body: JSON.stringify(bundle(details)),
      });
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) {
        if (response.status === 409 && payload && 'impacts' in payload) {
          setConfirmedImportSignature('');
          await refreshArchive();
        }
        throw new Error(payload?.message || 'Importazione non riuscita.');
      }
      await refreshArchive();
      setImportText(''); setConfirmedImportSignature(''); setSaveMessage(`${details.length} record importati o aggiornati atomicamente.`); setSaveError(false);
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Importazione non riuscita. Nessun salvataggio parziale.'); setSaveError(true);
    } finally { busyRef.current = false; setBusy(false); }
  };

  const exportRecords = (scope: 'catalogo' | 'opera') => {
    const details = scope === 'opera' ? selectedArtworkRecords : records;
    if (!details.length) { setSaveMessage('Non ci sono record da esportare.'); setSaveError(false); return; }
    const blob = new Blob([`${JSON.stringify(bundle(details), null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = downloadableName(scope); anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportOrphanArtwork = (artworkId: string) => {
    const details = persistedRecords.filter((record) => record.artworkId === artworkId && !catalogIds.has(artworkId));
    if (!details.length) return;
    const persistedBundle = {
      schemaVersion: MUSEUM_CURATORIAL_SCHEMA_VERSION,
      details: details.map((detail) => ({ ...detail })),
    };
    const blob = new Blob([`${JSON.stringify(persistedBundle, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `day-atlas-archivio-curatoriale-orfani-${artworkId}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <details className={styles.archive} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={styles.archiveSummary}>
        <span className={styles.summaryCopy}>
          <span className={styles.kicker}>EDITOR STAGIONI</span>
          <strong>Archivio curatoriale</strong>
          <small>{catalog.length} opere · {savedArtworks} con dati salvati · {demoArtworks} con esempio locale · {Math.max(0, catalog.length - withDetails)} senza</small>
        </span>
        <span className={styles.summaryAside}>{needsReview ? `${needsReview} da verificare` : 'Gestione e importazione JSON'}</span>
      </summary>

      <div className={styles.archiveBody}>
        <div className={`${styles.notice} ${available && catalogReady ? styles.noticeReady : styles.noticeOffline}`} role="status">
          <span className={styles.noticeDot} aria-hidden="true" />
          <span>{loading ? 'Caricamento archivio curatoriale…' : archiveMessage}</span>
          {available && catalogReady ? <strong>Salvataggio attivo</strong> : <strong>Anteprima disponibile · salvataggio disabilitato</strong>}
        </div>

        <details className={styles.importPanel}>
          <summary className={styles.importSummary}><span className={styles.kicker}>BUNDLE JSON · SCHEMA {MUSEUM_CURATORIAL_SCHEMA_VERSION}</span><strong id="museum-curatorial-import-title">Importa JSON</strong></summary>
          <div className={styles.importContent}>
            <div className={styles.sectionHeading}>
              <span className={styles.sectionNote}>Verifica il bundle prima di confermare.</span>
              <label className={styles.fileButton}>Scegli file .json<input type="file" accept="application/json,.json" disabled={busy} onChange={(event) => void receiveFile(event)} /></label>
            </div>
            <p className={styles.sectionNote}>Puoi incollare un record o un gruppo di opere. Il catalogo non viene duplicato nel file; l’importazione non elimina i record assenti dal bundle.</p>
            <label className={styles.visuallyHidden} htmlFor="museum-curatorial-json">Testo JSON da validare e importare</label>
            <textarea id="museum-curatorial-json" className={styles.jsonInput} value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={'{\n  "schemaVersion": 1,\n  "details": []\n}'} spellCheck={false} disabled={busy} />
            {parsedPreview ? (
            <div className={styles.preview} aria-live="polite">
              <div className={styles.previewCounts}>
                <span><strong>{parsedPreview.result.details.length}</strong> validi</span>
                <span><strong>{parsedPreview.result.newCount}</strong> nuovi</span>
                <span><strong>{parsedPreview.result.updateCount}</strong> aggiornamenti</span>
                <span><strong>{parsedPreview.result.unchangedCount}</strong> invariati</span>
                <span><strong>{parsedPreview.result.changeCount}</strong> modifiche</span>
              </div>
              {parsedPreview.message ? <p className={styles.validationError}>{parsedPreview.message}</p> : null}
              {parsedPreview.result.errors.map((error) => <p className={styles.validationError} key={error}>{error}</p>)}
              {parsedPreview.result.warnings.map((warning) => <p className={styles.validationWarning} key={warning}>{warning}</p>)}
              {importImpacts.length ? (
                <div className={styles.importImpact}>
                  <strong>Il bundle aggiorna {importImpacts.length} dettagli già salvati</strong>
                  <ul className={styles.importImpactList}>
                    {importImpacts.map((impact) => {
                      const changes = [
                        ...(impact.status ? [`stato ${STATUS_LABELS[impact.status.from]} → ${STATUS_LABELS[impact.status.to]}`] : []),
                        ...(impact.geometry ? ['coordinate focali, iride o immagine di riferimento'] : []),
                        ...(impact.primary ? ['ruolo di dettaglio principale'] : []),
                        ...(impact.content ? ['titolo, nota, fonti o traduzioni'] : []),
                        ...(impact.editorial ? ['origine o classificazione editoriale'] : []),
                      ];
                      const artwork = catalog.find((item) => item.id === impact.artworkId);
                      return <li key={impact.id}><span>{artwork?.artist} · {impact.title || artwork?.title}</span><small>{changes.join(' · ')}</small></li>;
                    })}
                  </ul>
                  <label className={styles.primaryToggle}>
                    <input type="checkbox" checked={confirmedImportSignature === importImpactSignature} disabled={busy}
                      onChange={(event) => setConfirmedImportSignature(event.target.checked ? importImpactSignature : '')} />
                    <span>Ho controllato queste modifiche e autorizzo la sovrascrittura dei record elencati.</span>
                  </label>
                </div>
              ) : null}
              {parsedPreview.result.errors.length === 0 && !parsedPreview.message && parsedPreview.result.changeCount === 0 ? <p className={styles.validationOkay}>Il bundle è valido e non introduce modifiche.</p> : null}
              <button
                type="button" className={styles.primaryButton}
                disabled={busy || !available || !catalogReady || Boolean(parsedPreview.message) || parsedPreview.result.errors.length > 0 || parsedPreview.result.changeCount === 0 || !importUpdatesConfirmed}
                onClick={() => void confirmImport()}
              >{busy ? 'Importazione in corso…' : `Conferma importazione · ${parsedPreview.result.changeCount} modifiche`}</button>
            </div>
            ) : null}
          </div>
        </details>

        <div className={styles.archiveTools}>
          <div className={styles.sectionHeading}>
            <div><span className={styles.kicker}>CATALOGO ESISTENTE</span><h3>Dettagli per opera</h3></div>
            <div className={styles.exportActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => exportRecords('opera')} disabled={!selectedArtworkRecords.length}>Esporta opera</button>
              <button type="button" className={styles.secondaryButton} onClick={() => exportRecords('catalogo')} disabled={!records.length}>Esporta archivio</button>
            </div>
          </div>
          <div className={styles.filters}>
            <label className={styles.searchLabel}><span>Cerca artista o titolo</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Es. Monet" /></label>
            <label><span>Stagione</span><select value={seasonFilter} onChange={(event) => setSeasonFilter(event.target.value)}><option value="all">Tutte</option>{SEASONS.map((season) => <option key={season.id} value={season.id}>{season.label}</option>)}</select></label>
            <label><span>Stato curatoriale</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as MuseumCuratorialStatusFilter)}><option value="all">Tutti</option><option value="missing">Senza dettaglio</option>{Object.entries(STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
          </div>
          {pendingEditCount > 0 ? <p className={styles.pendingEdits} role="status">{pendingEditCount} {pendingEditCount === 1 ? 'dettaglio ha' : 'dettagli hanno'} modifiche locali non salvate. Restano conservate mentre cambi filtro, opera o scheda.</p> : null}

          {orphanGroups.length ? (
            <section className={styles.orphanSection} aria-labelledby="museum-curatorial-orphans-title">
              <div>
                <span className={styles.kicker}>DATI PERSISTITI · NON ELIMINATI</span>
                <h3 id="museum-curatorial-orphans-title">Opere non più presenti nel catalogo</h3>
                <p>Questi approfondimenti sono stati letti da Supabase e conservano i loro ID originali. Se ripristini un’opera con lo stesso ID, si ricollegano automaticamente. Gli esempi locali non compaiono in questo elenco.</p>
              </div>
              <div className={styles.orphanList}>
                {orphanGroups.map(({ artworkId, details }) => (
                  <article className={styles.orphanCard} key={artworkId}>
                    <div>
                      <strong>{details[0]?.title || 'Approfondimenti curatorali'}</strong>
                      <span>ID opera: <code>{artworkId}</code></span>
                      <span>ID dettagli: {details.map((detail) => <code key={detail.id}>{detail.id}</code>)}</span>
                      <small>{details.length} {details.length === 1 ? 'record salvato' : 'record salvati'} · {details.map((detail) => STATUS_LABELS[detail.status]).join(' · ')}</small>
                    </div>
                    <button type="button" className={styles.secondaryButton} onClick={() => exportOrphanArtwork(artworkId)}>
                      <Download aria-hidden="true" /> Esporta JSON
                    </button>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          <div className={styles.catalogLayout}>
            <div className={styles.artworkList} aria-label="Opere del catalogo">
              {filteredCatalog.map((artwork) => {
                const count = recordCounts.get(artwork.id) ?? 0;
                return <button type="button" key={artwork.id} className={`${styles.artworkChoice} ${artwork.id === activeArtworkId ? styles.artworkChoiceActive : ''}`} onClick={() => setSelectedArtworkId(artwork.id)}>
                  <span><strong>{artwork.title}</strong><small>{artwork.artist} · {SEASONS.find((item) => item.id === artwork.season)?.label ?? 'Stagione non assegnata'}</small></span>
                  <em>{count || '—'}</em>
                </button>;
              })}
              {!filteredCatalog.length ? <p className={styles.emptyState}>Nessuna opera corrisponde ai filtri.</p> : null}
            </div>

            {selectedArtwork ? (
              <section ref={detailEditorRef} className={styles.detailEditor} aria-label={`Archivio curatoriale per ${selectedArtwork.title}`} aria-busy={busy}>
                <div className={styles.artworkMeta}>
                  <div><strong>{selectedArtwork.title}</strong><span>{selectedArtwork.artist} · {selectedArtwork.year || 'data non indicata'}</span></div>
                  <button type="button" className={styles.navigateArtworkButton} onClick={() => onNavigateToSeasonalArtwork?.(selectedArtwork.id, selectedArtwork.season)}>
                    <ArrowUpRight aria-hidden="true" /> Vai alla scheda
                  </button>
                </div>
                {selectedRecords.length ? <div className={styles.detailTabs} aria-label="Approfondimenti dell’opera">{selectedRecords.map((record, index) => {
                  const saved = persistedRecords.find((item) => item.id === record.id);
                  const savedStatus = getPersistedMuseumCuratorialStatus(record, persistedRecords);
                  const hasLocalChanges = !saved || !sameMuseumCuratorialContent(saved, record);
                  const statusLabel = record.origin === 'legacy' && !saved
                    ? 'Dimostrativo locale · non salvato'
                    : hasLocalChanges
                      ? `Modifiche non salvate · salvato ${STATUS_LABELS[savedStatus]}`
                      : savedStatus === 'published' && saved?.isPrimary && !isStale(record, selectedArtwork)
                        ? 'Pubblicato nel Museo'
                        : `Salvato · ${STATUS_LABELS[savedStatus]}`;
                  return <button type="button" key={record.id} className={record.id === selectedDetail?.id ? styles.detailTabActive : styles.detailTab} disabled={busy} onClick={() => setSelectedDetailId(record.id)}>{record.title || `Dettaglio ${index + 1}`}<small>{statusLabel}</small></button>;
                })}</div> : <p className={styles.emptyState}>{selectedArtworkRecords.length ? 'Nessun dettaglio corrisponde a questo filtro.' : 'Quest’opera non ha ancora approfondimenti.'}</p>}
                {!selectedDetail ? <button type="button" className={styles.secondaryButton} disabled={busy || loading} onClick={addDetail}>Crea una bozza curatoriale</button> : (
                  <>
                    <fieldset className={styles.editorFieldset} disabled={busy}>
                    <MuseumCuratorialFocusEditor key={`${selectedArtwork.id}:${selectedDetail.id}`} detail={selectedDetail} savedDetail={persistedRecords.find((record) => record.id === selectedDetail.id)} artwork={selectedArtwork} referenceImageStale={isStale(selectedDetail, selectedArtwork)} disabled={busy} onChange={updateSelectedGeometry} onAlignReferenceImage={(width, height) => updateSelected({ referenceImage: { src: selectedArtwork.imageUrl, width, height } })} />
                    {isStale(selectedDetail, selectedArtwork) ? <p className={styles.validationWarning}>L’immagine di riferimento è diversa da quella attuale. Verifica il punto focale e usa «Riallinea riferimento» per collegarlo alla versione corrente.</p> : null}
                    <div className={styles.detailFields}>
                      <label className={styles.fullField}><span>Titolo</span><input value={selectedDetail.title} maxLength={180} onChange={(event) => updateSelected({ title: event.target.value })} /></label>
                      <label className={styles.fullField}><span>Nota curatoriale</span><textarea value={selectedDetail.note} maxLength={6000} rows={5} onChange={(event) => updateSelected({ note: event.target.value })} /></label>
                      <div className={styles.sourcesField}>
                        <div className={styles.fieldHeading}><span>Fonti HTTPS</span><button type="button" className={styles.textButton} disabled={selectedDetail.sources.length >= 12} onClick={() => updateSelected({ sources: [...selectedDetail.sources, { label: '', url: '' }] })}>Aggiungi fonte</button></div>
                        {selectedDetail.sources.map((source, index) => <div className={styles.sourceRow} key={`${selectedDetail.id}-source-${index}`}>
                          <input aria-label={`Etichetta fonte ${index + 1}`} value={source.label} placeholder="Ente o scheda" maxLength={160} onChange={(event) => updateSelected({ sources: selectedDetail.sources.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item) })} />
                          <input aria-label={`URL fonte ${index + 1}`} value={source.url} placeholder="https://…" maxLength={2048} onChange={(event) => updateSelected({ sources: selectedDetail.sources.map((item, itemIndex) => itemIndex === index ? { ...item, url: event.target.value } : item) })} />
                          <button type="button" aria-label={`Rimuovi fonte ${index + 1}`} className={styles.removeSource} disabled={selectedDetail.sources.length === 1} onClick={() => updateSelected({ sources: selectedDetail.sources.filter((_, itemIndex) => itemIndex !== index) })}>×</button>
                        </div>)}
                      </div>
                      <div className={styles.fieldPair}>
                        <label><span>Stato</span><select value={selectedDetail.status} onChange={(event) => changeSelectedStatus(event.target.value as MuseumDetailStatus)}>{Object.entries(STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
                        <label><span>Tipo di nota</span><select value={selectedDetail.evidence} onChange={(event) => updateSelected({ evidence: event.target.value as MuseumCuratorialDetail['evidence'] })}><option value="documented">Documentata</option><option value="visual">Osservazione visiva</option></select></label>
                      </div>
                      <label><span>Classe del contenuto</span><select value={selectedDetail.contentClass} onChange={(event) => updateSelected({ contentClass: event.target.value as MuseumCuratorialDetail['contentClass'] })}><option value="documented">Documentato</option><option value="descriptive">Descrittivo</option><option value="insufficient_sources">Fonti insufficienti · non pubblicabile</option></select></label>
                      <label className={styles.primaryToggle}><input type="checkbox" checked={selectedDetail.isPrimary} onChange={(event) => updateSelected({ isPrimary: event.target.checked })} /><span>Dettaglio principale per quest’opera</span></label>
                      <details className={styles.translationFields}>
                        <summary>Traduzioni curate · IT / EN / FR / DE / ES / PT</summary>
                        <p>Non vengono generate automaticamente. Se una lingua manca, il Museo indica che il testo è in italiano.</p>
                        {MUSEUM_LANGUAGES.map((language: MuseumLanguage) => <fieldset key={language}><legend>{language}</legend>
                          <label><span>Titolo</span><input value={selectedDetail.translations?.[language]?.title ?? ''} maxLength={180} onChange={(event) => {
                            const current = selectedDetail.translations?.[language] ?? {};
                            const next = { ...current, ...(event.target.value ? { title: event.target.value } : {}) };
                            if (!event.target.value) delete next.title;
                            const translations = { ...(selectedDetail.translations ?? {}) };
                            if (!next.title && !next.note) delete translations[language]; else translations[language] = next;
                            updateSelected({ translations });
                          }} /></label>
                          <label><span>Nota</span><textarea value={selectedDetail.translations?.[language]?.note ?? ''} maxLength={6000} rows={2} onChange={(event) => {
                            const current = selectedDetail.translations?.[language] ?? {};
                            const next = { ...current, ...(event.target.value ? { note: event.target.value } : {}) };
                            if (!event.target.value) delete next.note;
                            const translations = { ...(selectedDetail.translations ?? {}) };
                            if (!next.title && !next.note) delete translations[language]; else translations[language] = next;
                            updateSelected({ translations });
                          }} /></label>
                        </fieldset>)}
                      </details>
                    </div>
                    </fieldset>
                    {saveMessage ? <p className={saveError ? styles.validationError : styles.validationOkay} role="status">{saveMessage}</p> : null}
                    {primaryTransfer ? <p className={styles.validationWarning}>«{primaryTransfer.next.title}» sostituirà «{primaryTransfer.previous.title}» come dettaglio principale: la nota attuale passerà in bozza solo dopo la tua conferma esplicita.</p> : null}
                    {visibleEditErrors.map((error) => <p className={styles.validationError} key={error}>{error}</p>)}
                    {selectedDetail && !persistedRecords.some((record) => record.id === selectedDetail.id)
                      ? <p className={styles.validationWarning}>Questa scheda non è ancora salvata. Le modifiche restano in memoria mentre cambi filtro o opera.</p>
                      : selectedDetail && persistedRecords.some((record) => record.id === selectedDetail.id && !sameMuseumCuratorialContent(record, selectedDetail))
                        ? <p className={styles.validationWarning}>Modifiche locali in attesa di salvataggio: restano conservate mentre cambi filtro, opera o dettaglio.</p>
                        : null}
                    <button type="button" className={styles.primaryButton} disabled={busy || !available || !catalogReady || !editPreview || visibleEditErrors.length > 0 || !editPreview.changeCount} onClick={() => void saveArtworkRecords()}>{busy ? (selectedDetail.status === 'published' ? 'Pubblicazione in corso…' : 'Salvataggio in corso…') : selectedDetail.status === 'published' && !persistedRecords.some((record) => record.id === selectedDetail.id && record.status === 'published') ? 'Salva e pubblica' : 'Salva dettaglio'}</button>
                  </>
                )}
                {selectedDetail ? <button type="button" className={styles.textButton} disabled={busy || loading} onClick={addDetail}>Aggiungi un altro dettaglio a quest’opera</button> : null}
              </section>
            ) : <p className={styles.emptyState}>Seleziona un’opera per consultare il suo archivio.</p>}
          </div>
        </div>
        {saveMessage && !selectedDetail ? <p className={saveError ? styles.validationError : styles.validationOkay} role="status">{saveMessage}</p> : null}
      </div>
    </details>
  );
}
