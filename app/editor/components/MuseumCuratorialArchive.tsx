'use client';

import { useEffect, useMemo, useState, type ChangeEvent, type MouseEvent } from 'react';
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
import { getCuratorialPreviewEllipseSize, getCuratorialPreviewIrisRadii, getCuratorialPreviewMaxWidth, getNormalizedPreviewPoint } from '@/lib/museum-curatorial-preview';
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
  available: boolean;
  catalogReady: boolean;
  records: MuseumCuratorialDetail[];
  invalidRecords?: number;
  catalogCount?: number;
  message?: string | null;
};
type ParsedPreview = {
  result: MuseumCuratorialImportPreview;
  message?: string;
};

function newDetail(artwork: SeasonalArtwork): MuseumCuratorialDetail {
  const sourceUrl = artwork.imageSourceUrl || artwork.sourceUrl;
  const safeSource = (() => { try { return new URL(sourceUrl).protocol === 'https:' ? sourceUrl : ''; } catch { return ''; } })();
  return {
    id: crypto.randomUUID(), artworkId: artwork.id, title: '', note: '',
    evidence: 'visual', sources: [{ label: artwork.collection || artwork.artist || 'Fonte', url: safeSource }],
    focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.15, radiusY: 0.15 },
    referenceImage: {
      src: artwork.imageUrl, width: artwork.storageWidth ?? 1000, height: artwork.storageHeight ?? 1000,
    },
    status: 'draft', isPrimary: true, origin: 'manual', contentClass: 'descriptive',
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

export function MuseumCuratorialArchive({ config }: { config: SeasonalArtworkConfig }) {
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
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedArtworkId, setSelectedArtworkId] = useState('');
  const [selectedDetailId, setSelectedDetailId] = useState('');
  const [importText, setImportText] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [loadedPreviewImage, setLoadedPreviewImage] = useState<{ src: string; width: number; height: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/editor/museum-curatorial-details', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as ArchiveReply | null;
        if (!response.ok || !payload) throw new Error((payload as { message?: string } | null)?.message || 'Archivio curatoriale non disponibile.');
        if (cancelled) return;
        const loaded = Array.isArray(payload.records) ? payload.records : [];
        setRecords(loaded);
        setPersistedRecords(loaded.filter((record) => record.origin !== 'legacy'));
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
  const needsReview = invalidRecordCount + records.filter((record) => record.status === 'review'
    || catalog.some((artwork) => artwork.id === record.artworkId && isStale(record, artwork))).length;

  const filteredCatalog = useMemo(() => catalog.filter((artwork) => {
    const matchesQuery = `${artwork.artist} ${artwork.title}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
    const matchesSeason = seasonFilter === 'all' || artwork.season === seasonFilter;
    const artworkRecords = records.filter((record) => record.artworkId === artwork.id);
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'missing' && artworkRecords.length === 0)
      || artworkRecords.some((record) => record.status === statusFilter);
    return matchesQuery && matchesSeason && matchesStatus;
  }), [catalog, query, records, seasonFilter, statusFilter]);

  const activeArtworkId = filteredCatalog.some((artwork) => artwork.id === selectedArtworkId)
    ? selectedArtworkId
    : filteredCatalog[0]?.id ?? '';
  const selectedArtwork = catalog.find((artwork) => artwork.id === activeArtworkId);
  const selectedRecords = records.filter((record) => record.artworkId === activeArtworkId);
  const selectedDetail = selectedRecords.find((record) => record.id === selectedDetailId) ?? selectedRecords[0];
  const previewImageWidth = selectedArtwork && selectedDetail && loadedPreviewImage?.src === selectedArtwork.imageUrl
    ? loadedPreviewImage.width : selectedDetail?.referenceImage.width ?? 1;
  const previewImageHeight = selectedArtwork && selectedDetail && loadedPreviewImage?.src === selectedArtwork.imageUrl
    ? loadedPreviewImage.height : selectedDetail?.referenceImage.height ?? 1;
  const previewImageMaxWidth = getCuratorialPreviewMaxWidth(previewImageWidth, previewImageHeight);
  const previewIrisRadii = selectedDetail ? getCuratorialPreviewIrisRadii(selectedDetail) : null;
  const focusEllipseSize = selectedDetail ? getCuratorialPreviewEllipseSize(selectedDetail.focus) : null;
  const irisEllipseSize = previewIrisRadii ? getCuratorialPreviewEllipseSize(previewIrisRadii) : null;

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

  const editPreview = useMemo(() => {
    if (!selectedArtwork || !selectedDetail) return null;
    const candidate = records.filter((record) => record.artworkId === selectedArtwork.id).map((record) => ({ ...record }));
    const index = candidate.findIndex((record) => record.id === selectedDetail.id);
    if (index < 0) return null;
    candidate[index] = selectedDetail;
    if (selectedDetail.status === 'published' && selectedDetail.isPrimary) {
      for (let i = 0; i < candidate.length; i += 1) {
        if (i !== index && candidate[i].status === 'published' && candidate[i].isPrimary) {
          candidate[i] = { ...candidate[i], status: 'draft' };
        }
      }
    }
    return validateMuseumCuratorialImport(bundle(candidate), catalog, persistedRecords);
  }, [catalog, persistedRecords, records, selectedArtwork, selectedDetail]);

  const updateSelected = (patch: Partial<MuseumCuratorialDetail>) => {
    if (!selectedDetail) return;
    setSaveMessage('Modifiche non salvate');
    setSaveError(false);
    setRecords((current) => current.map((record) => record.id === selectedDetail.id ? { ...record, ...patch, origin: 'manual' } : record));
  };

  const refreshArchive = async () => {
    const response = await fetch('/api/editor/museum-curatorial-details', { cache: 'no-store' });
    const payload = await response.json().catch(() => null) as ArchiveReply | null;
    if (!response.ok || !payload) throw new Error('Rilettura dell’archivio non riuscita.');
    const loaded = payload.records ?? [];
    setRecords(loaded);
    setPersistedRecords(loaded.filter((record) => record.origin !== 'legacy'));
    setAvailable(payload.available === true);
    setCatalogReady(payload.catalogReady === true);
    setInvalidRecordCount(payload.invalidRecords ?? 0);
    setArchiveMessage(payload.message || 'Archivio ricaricato.');
  };

  const saveArtworkRecords = async () => {
    if (!selectedArtwork || !selectedDetail || !available || !catalogReady || !editPreview) return;
    if (editPreview.errors.length) {
      setSaveMessage(editPreview.errors[0]); setSaveError(true); return;
    }
    const changedIds = new Set(editPreview.details.filter((detail) => {
      const original = persistedRecords.find((record) => record.id === detail.id);
      return !original || !sameMuseumCuratorialContent(original, detail);
    }).map((detail) => detail.id));
    const details = editPreview.details.filter((detail) => changedIds.has(detail.id));
    if (!details.length) { setSaveMessage('Nessuna modifica da salvare.'); setSaveError(false); return; }
    setBusy(true); setSaveMessage('');
    try {
      const response = await fetch('/api/editor/museum-curatorial-details', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bundle(details)),
      });
      const payload = await response.json().catch(() => null) as { records?: MuseumCuratorialDetail[]; message?: string } | null;
      if (!response.ok) throw new Error(payload?.message || 'Salvataggio non riuscito.');
      await refreshArchive();
      setSaveMessage('Dettaglio salvato nell’archivio.'); setSaveError(false);
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Salvataggio non riuscito.'); setSaveError(true);
    } finally { setBusy(false); }
  };

  const addDetail = () => {
    if (!selectedArtwork) return;
    const detail = newDetail(selectedArtwork);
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
    if (!preview || preview.errors.length || !available || !catalogReady || !preview.changeCount) return;
    const existingById = new Map(persistedRecords.map((record) => [record.id, record]));
    const details = preview.details.filter((detail) => {
      const prior = existingById.get(detail.id);
      return !prior || !sameMuseumCuratorialContent(prior, detail);
    });
    setBusy(true); setSaveMessage('');
    try {
      const response = await fetch('/api/editor/museum-curatorial-details', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bundle(details)),
      });
      const payload = await response.json().catch(() => null) as { message?: string } | null;
      if (!response.ok) throw new Error(payload?.message || 'Importazione non riuscita.');
      await refreshArchive();
      setImportText(''); setSaveMessage(`${details.length} record importati o aggiornati atomicamente.`); setSaveError(false);
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Importazione non riuscita. Nessun salvataggio parziale.'); setSaveError(true);
    } finally { setBusy(false); }
  };

  const exportRecords = (scope: 'catalogo' | 'opera') => {
    const details = scope === 'opera' ? selectedRecords : records;
    if (!details.length) { setSaveMessage('Non ci sono record da esportare.'); setSaveError(false); return; }
    const blob = new Blob([`${JSON.stringify(bundle(details), null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = downloadableName(scope); anchor.click();
    URL.revokeObjectURL(url);
  };

  const setFocusFromImage = (event: MouseEvent<HTMLImageElement>) => {
    if (!selectedDetail || !selectedArtwork) return;
    const image = event.currentTarget;
    const bounds = image.getBoundingClientRect();
    const point = getNormalizedPreviewPoint(event.clientX, event.clientY, bounds);
    if (!point) return;
    const width = image.naturalWidth || selectedDetail.referenceImage.width;
    const height = image.naturalHeight || selectedDetail.referenceImage.height;
    updateSelected({
      focus: { ...selectedDetail.focus, ...point },
      referenceImage: { src: selectedArtwork.imageUrl, width, height },
    });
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
              <label className={styles.fileButton}>Scegli file .json<input type="file" accept="application/json,.json" onChange={(event) => void receiveFile(event)} /></label>
            </div>
            <p className={styles.sectionNote}>Puoi incollare un record o un gruppo di opere. Il catalogo non viene duplicato nel file; l’importazione non elimina i record assenti dal bundle.</p>
            <label className={styles.visuallyHidden} htmlFor="museum-curatorial-json">Testo JSON da validare e importare</label>
            <textarea id="museum-curatorial-json" className={styles.jsonInput} value={importText} onChange={(event) => setImportText(event.target.value)} placeholder={'{\n  "schemaVersion": 1,\n  "details": []\n}'} spellCheck={false} />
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
              {parsedPreview.result.errors.length === 0 && !parsedPreview.message && parsedPreview.result.changeCount === 0 ? <p className={styles.validationOkay}>Il bundle è valido e non introduce modifiche.</p> : null}
              <button
                type="button" className={styles.primaryButton}
                disabled={busy || !available || !catalogReady || Boolean(parsedPreview.message) || parsedPreview.result.errors.length > 0 || parsedPreview.result.changeCount === 0}
                onClick={() => void confirmImport()}
              >{busy ? 'Salvataggio…' : `Conferma importazione · ${parsedPreview.result.changeCount} modifiche`}</button>
            </div>
            ) : null}
          </div>
        </details>

        <div className={styles.archiveTools}>
          <div className={styles.sectionHeading}>
            <div><span className={styles.kicker}>CATALOGO ESISTENTE</span><h3>Dettagli per opera</h3></div>
            <div className={styles.exportActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => exportRecords('opera')} disabled={!selectedRecords.length}>Esporta opera</button>
              <button type="button" className={styles.secondaryButton} onClick={() => exportRecords('catalogo')} disabled={!records.length}>Esporta archivio</button>
            </div>
          </div>
          <div className={styles.filters}>
            <label className={styles.searchLabel}><span>Cerca artista o titolo</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Es. Monet" /></label>
            <label><span>Stagione</span><select value={seasonFilter} onChange={(event) => setSeasonFilter(event.target.value)}><option value="all">Tutte</option>{SEASONS.map((season) => <option key={season.id} value={season.id}>{season.label}</option>)}</select></label>
            <label><span>Stato curatoriale</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Tutti</option><option value="missing">Senza dettaglio</option>{Object.entries(STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
          </div>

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
              <section className={styles.detailEditor} aria-label={`Archivio curatoriale per ${selectedArtwork.title}`}>
                <div className={styles.artworkMeta}><strong>{selectedArtwork.title}</strong><span>{selectedArtwork.artist} · {selectedArtwork.year || 'data non indicata'}</span></div>
                {selectedRecords.length ? <div className={styles.detailTabs} aria-label="Approfondimenti dell’opera">{selectedRecords.map((record, index) => <button type="button" key={record.id} className={record.id === selectedDetail?.id ? styles.detailTabActive : styles.detailTab} onClick={() => setSelectedDetailId(record.id)}>{record.title || `Dettaglio ${index + 1}`}<small>{!persistedRecords.some((saved) => saved.id === record.id) ? record.origin === 'legacy' ? 'Dimostrativo locale · non salvato' : 'Bozza locale · non salvata' : record.status === 'published' && record.isPrimary && !isStale(record, selectedArtwork) ? 'Pubblicato nel Museo' : `Salvato · ${STATUS_LABELS[record.status]}`}</small></button>)}</div> : <p className={styles.emptyState}>Quest’opera non ha ancora approfondimenti.</p>}
                {!selectedDetail ? <button type="button" className={styles.secondaryButton} onClick={addDetail}>Crea una bozza curatoriale</button> : (
                  <>
                    <div className={styles.previewImageFrame}>
                      <div className={styles.previewArtwork} style={{ width: `${previewImageMaxWidth}px`, maxWidth: '100%', aspectRatio: `${previewImageWidth} / ${previewImageHeight}` }}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- only the selected existing seasonal asset is previewed */}
                        <img src={selectedArtwork.imageUrl} alt={`Anteprima focale: ${selectedArtwork.title}`} loading="lazy" onClick={setFocusFromImage} onLoad={(event) => setLoadedPreviewImage({ src: selectedArtwork.imageUrl, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} style={{ visibility: loadedPreviewImage?.src === selectedArtwork.imageUrl ? 'visible' : 'hidden' }} />
                        <span className={styles.focusMarker} style={{ left: `${selectedDetail.focus.focusX * 100}%`, top: `${selectedDetail.focus.focusY * 100}%`, width: `${focusEllipseSize!.width}%`, height: `${focusEllipseSize!.height}%` }} aria-hidden="true" />
                        <span className={styles.irisMarker} style={{ left: `${selectedDetail.focus.focusX * 100}%`, top: `${selectedDetail.focus.focusY * 100}%`, width: `${irisEllipseSize!.width}%`, height: `${irisEllipseSize!.height}%` }} aria-hidden="true" />
                      </div>
                      <small>Seleziona l’immagine per spostare il punto focale</small>
                    </div>
                    {isStale(selectedDetail, selectedArtwork) ? <p className={styles.validationWarning}>L’immagine di riferimento è diversa da quella attuale. Clicca l’immagine per riallineare il punto focale alla versione corrente.</p> : null}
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
                        <label><span>Stato</span><select value={selectedDetail.status} onChange={(event) => updateSelected({ status: event.target.value as MuseumDetailStatus })}>{Object.entries(STATUS_LABELS).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></label>
                        <label><span>Tipo di nota</span><select value={selectedDetail.evidence} onChange={(event) => updateSelected({ evidence: event.target.value as MuseumCuratorialDetail['evidence'] })}><option value="documented">Documentata</option><option value="visual">Osservazione visiva</option></select></label>
                      </div>
                      <label><span>Classe del contenuto</span><select value={selectedDetail.contentClass} onChange={(event) => updateSelected({ contentClass: event.target.value as MuseumCuratorialDetail['contentClass'] })}><option value="documented">Documentato</option><option value="descriptive">Descrittivo</option><option value="insufficient_sources">Fonti insufficienti · non pubblicabile</option></select></label>
                      <label className={styles.primaryToggle}><input type="checkbox" checked={selectedDetail.isPrimary} onChange={(event) => updateSelected({ isPrimary: event.target.checked })} /><span>Dettaglio principale per quest’opera</span></label>
                      <details className={styles.preciseFields}>
                        <summary>Regolazioni precise</summary>
                        <div className={styles.fieldPair}>
                          {(['focusX', 'focusY', 'radiusX', 'radiusY'] as const).map((key) => <label key={key}><span>{key}</span><input type="number" min={key.startsWith('radius') ? 0.001 : 0} max={key.startsWith('radius') ? 0.5 : 1} step="0.001" value={Number(selectedDetail.focus[key].toFixed(3))} onChange={(event) => updateSelected({ focus: { ...selectedDetail.focus, [key]: Number(event.target.value) } })} /></label>)}
                        </div>
                        <div className={styles.fieldPair}>
                          <label><span>Raggio iride X (facoltativo)</span><input type="number" min="0.001" max="0.5" step="0.001" value={selectedDetail.irisRadii ? Number(selectedDetail.irisRadii.radiusX.toFixed(3)) : ''} onChange={(event) => updateSelected({ irisRadii: event.target.value ? { ...(selectedDetail.irisRadii ?? { radiusX: 0.1, radiusY: 0.1 }), radiusX: Number(event.target.value) } : undefined })} /></label>
                          <label><span>Raggio iride Y (facoltativo)</span><input type="number" min="0.001" max="0.5" step="0.001" value={selectedDetail.irisRadii ? Number(selectedDetail.irisRadii.radiusY.toFixed(3)) : ''} onChange={(event) => updateSelected({ irisRadii: event.target.value ? { ...(selectedDetail.irisRadii ?? { radiusX: 0.1, radiusY: 0.1 }), radiusY: Number(event.target.value) } : undefined })} /></label>
                        </div>
                      </details>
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
                    {saveMessage ? <p className={saveError ? styles.validationError : styles.validationOkay} role="status">{saveMessage}</p> : null}
                    {editPreview?.details.some((record) => record.artworkId === selectedArtwork.id && record.status === 'draft' && record.id !== selectedDetail.id && persistedRecords.some((prior) => prior.id === record.id && prior.status === 'published' && prior.isPrimary))
                      ? <p className={styles.validationWarning}>Con questo salvataggio il precedente dettaglio principale verrà messo in bozza nella stessa operazione atomica.</p> : null}
                    {editPreview?.errors.map((error) => <p className={styles.validationError} key={error}>{error}</p>)}
                    <button type="button" className={styles.primaryButton} disabled={busy || !available || !catalogReady || !editPreview || editPreview.errors.length > 0 || !editPreview.changeCount} onClick={() => void saveArtworkRecords()}>{busy ? 'Salvataggio…' : 'Salva dettaglio'}</button>
                  </>
                )}
                {selectedDetail ? <button type="button" className={styles.textButton} onClick={addDetail}>Aggiungi un altro dettaglio a quest’opera</button> : null}
              </section>
            ) : <p className={styles.emptyState}>Seleziona un’opera per consultare il suo archivio.</p>}
          </div>
        </div>
        {saveMessage && !selectedDetail ? <p className={saveError ? styles.validationError : styles.validationOkay} role="status">{saveMessage}</p> : null}
      </div>
    </details>
  );
}
