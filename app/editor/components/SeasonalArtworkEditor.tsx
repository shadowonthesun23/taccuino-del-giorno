'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarRange, Check, CircleOff, ExternalLink, Eye, Image as ImageIcon, Link2, LoaderCircle, Plus, Save, Trash2, Upload, X } from 'lucide-react';
import { PostcardFront } from '@/app/components/DailyPostcard';
import { formatBookmarkDate, getDayOfYearInfo } from '@/lib/date-utils';
import {
  EMPTY_SEASONAL_ARTWORK_CONFIG,
  getSeasonalArtwork,
  getSeasonalArtworkById,
  getSeasonalArtworkCollection,
  getSeasonalArtworkPeriods,
  sanitizeSeasonalArtworkConfig,
  type SeasonId,
  type SeasonalArtwork,
  type SeasonalArtworkConfig,
  type SeasonalArtworkMetadataOverride,
  type SeasonalArtworkPeriodOverride,
} from '@/lib/seasonal-artwork';
import type { SeasonalArtworkStorageAsset } from '@/lib/seasonal-artwork-storage';
import { EditorPanelHeader } from './EditorShell';
import styles from './SeasonalArtworkEditor.module.css';

const SEASONS: Array<{ id: SeasonId; label: string; note: string }> = [
  { id: 'spring', label: 'Primavera', note: '21 marzo — 20 giugno' },
  { id: 'summer', label: 'Estate', note: '21 giugno — 22 settembre' },
  { id: 'autumn', label: 'Autunno', note: '23 settembre — 20 dicembre' },
  { id: 'winter', label: 'Inverno', note: '21 dicembre — 20 marzo' },
];

const MONTH_NAMES = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

function todayInRome() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function monthDayLabel(value: string | null) {
  if (!value) return 'Non configurato';
  const [month, day] = value.split('-').map(Number);
  return Number.isInteger(month) && Number.isInteger(day)
    ? `${day} ${MONTH_NAMES[month - 1]}`
    : 'Non configurato';
}

function rangeLabel(start: string | null, end: string | null) {
  if (!start && !end) return 'Intervallo non configurato';
  if (!start) return `Fino al ${monthDayLabel(end)}`;
  if (!end) return `Dal ${monthDayLabel(start)}`;
  return `${monthDayLabel(start)} → ${monthDayLabel(end)}`;
}

function dateInputValue(value: string | null) {
  return value ? `2028-${value}` : '';
}

function monthDayFromDateInput(value: string) {
  return value ? value.slice(5) : null;
}

function imageSourceLabel(artwork: SeasonalArtwork) {
  return artwork.imageSourceUrl || (artwork.linkKind === 'source' ? artwork.sourceUrl : '');
}

function updateArtworkConfig(
  current: SeasonalArtworkConfig,
  id: string,
  patch: Partial<SeasonalArtworkMetadataOverride>,
): SeasonalArtworkConfig {
  return {
    ...current,
    artworks: {
      ...current.artworks,
      [id]: { ...current.artworks[id], ...patch },
    },
  };
}

function updatePeriodConfig(
  current: SeasonalArtworkConfig,
  season: SeasonId,
  id: string,
  field: 'start' | 'end',
  value: string | null,
): SeasonalArtworkConfig {
  const periods = current.periods[season] ?? [];
  const existing = periods.find((period) => period.id === id);
  const nextPeriod: SeasonalArtworkPeriodOverride = { ...(existing ?? { id }), [field]: value };
  const nextPeriods = existing
    ? periods.map((period) => period.id === id ? nextPeriod : period)
    : [...periods, nextPeriod];

  return {
    ...current,
    periods: { ...current.periods, [season]: nextPeriods },
  };
}

function assignArtworkToPeriod(
  current: SeasonalArtworkConfig,
  season: SeasonId,
  artworkId: string,
  periodId: string,
): SeasonalArtworkConfig {
  const effectivePeriods = getSeasonalArtworkPeriods(season, current);
  const existingOverrides = current.periods[season] ?? [];
  const changedPeriods = effectivePeriods.filter((period) => (
    period.id === periodId || period.artworkIds.includes(artworkId)
  ));
  const nextPeriods = existingOverrides.filter((period) => !changedPeriods.some((candidate) => candidate.id === period.id));

  for (const period of changedPeriods) {
    const artworkIds = period.artworkIds.filter((id) => id !== artworkId);
    if (period.id === periodId) artworkIds.push(artworkId);
    nextPeriods.push({
      ...existingOverrides.find((candidate) => candidate.id === period.id),
      id: period.id,
      artworkIds: [...new Set(artworkIds)],
    });
  }

  return {
    ...current,
    periods: { ...current.periods, [season]: nextPeriods },
  };
}

function isUploadedArtwork(artwork: SeasonalArtwork) {
  return artwork.id.startsWith('seasonal-');
}

function isHttpsUrl(value: string) {
  if (!value.trim()) return false;
  try {
    return new URL(value.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}

interface NewArtworkDraft {
  title: string;
  artist: string;
  year: string;
  collection: string;
  medium: string;
  museumUrl: string;
  imageSourceUrl: string;
  sourceLicenseStatus: string;
  season: SeasonId;
  active: boolean;
  file: File | null;
}

type PreviewDialog = 'tavola' | 'cartolina';

function createNewArtworkDraft(season: SeasonId): NewArtworkDraft {
  return {
    title: '',
    artist: '',
    year: '',
    collection: '',
    medium: '',
    museumUrl: '',
    imageSourceUrl: '',
    sourceLicenseStatus: '',
    season,
    active: true,
    file: null,
  };
}

function ArtworkLink({ href, label }: { href: string; label: string }) {
  if (!href) return <span className={styles.missingLink}>{label}: non configurato</span>;
  return (
    <a className={styles.artworkLink} href={href} target="_blank" rel="noopener noreferrer">
      <Link2 aria-hidden="true" />
      <span>{label}</span>
      <ExternalLink aria-hidden="true" />
    </a>
  );
}

function ArtworkCard({
  artwork,
  selected,
  outsideRotation = false,
  periodOptions = [],
  replacing = false,
  onSelect,
  onToggle,
  onChange,
  onAssign,
  onReplace,
  onManageStorage,
  onRemoveFromCatalog,
}: {
  artwork: SeasonalArtwork;
  selected: boolean;
  outsideRotation?: boolean;
  periodOptions?: ReadonlyArray<{ id: string; label: string; start: string | null; end: string | null }>;
  replacing?: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onChange: (patch: Partial<SeasonalArtworkMetadataOverride>) => void;
  onAssign?: (periodId: string) => void;
  onReplace: (file: File) => void;
  onManageStorage?: () => void;
  onRemoveFromCatalog?: () => void;
}) {
  const imageSource = imageSourceLabel(artwork);
  const isExcluded = artwork.active === false;

  return (
    <article className={`${styles.artworkCard} ${isExcluded ? styles.excludedCard : ''} ${outsideRotation ? styles.outsideRotationCard : ''} ${selected ? styles.selectedCard : ''}`}>
      <button
        type="button"
        className={styles.artworkImageButton}
        onClick={onSelect}
        aria-label={`Seleziona ${artwork.title} per l’anteprima`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- catalogo locale WebP */}
        <img src={artwork.imageUrl} alt="" className={styles.artworkImage} loading="lazy" />
        <span className={`${styles.statusPill} ${isExcluded || outsideRotation ? styles.statusExcluded : ''}`}>
          {isExcluded || outsideRotation ? <CircleOff aria-hidden="true" /> : <Check aria-hidden="true" />}
          {isExcluded ? 'Escluso dalla rotazione' : outsideRotation ? 'Fuori rotazione' : 'Attivo'}
        </span>
        <span className={styles.imageHint}><Eye aria-hidden="true" /> Anteprima</span>
      </button>

      <div className={styles.artworkBody}>
        <div className={styles.artworkHeading}>
          <div>
            <h4>{artwork.title}</h4>
            <p>{artwork.artist}</p>
          </div>
          <span className={styles.artworkYear}>{artwork.year || '—'}</span>
        </div>

        <label className={styles.rotationToggle}>
          <input
            type="checkbox"
            checked={artwork.active !== false}
            onChange={onToggle}
          />
          <span className={styles.toggleTrack} aria-hidden="true"><span /></span>
          <span>{isExcluded ? 'Riattiva opera' : outsideRotation ? 'Catalogata · fuori periodo' : 'In rotazione'}</span>
        </label>

        <dl className={styles.metadataList}>
          <div>
            <dt>Museo / collocazione</dt>
            <dd>{artwork.collection || 'Non indicato'}</dd>
          </div>
          <div>
            <dt>museumUrl</dt>
            <dd><ArtworkLink href={artwork.museumUrl ?? ''} label="Apri" /></dd>
          </div>
          <div>
            <dt>imageSourceUrl</dt>
            <dd><ArtworkLink href={imageSource} label="Apri" /></dd>
          </div>
          <div>
            <dt>Fonte / licenza</dt>
            <dd>{artwork.sourceLicenseStatus || 'Non indicato'}</dd>
          </div>
          <div>
            <dt>File WebP</dt>
            <dd><code>{artwork.storagePath || artwork.imageUrl}</code></dd>
          </div>
          {artwork.storageWidth && artwork.storageHeight ? (
            <div>
              <dt>Dimensioni</dt>
              <dd>{artwork.storageWidth} × {artwork.storageHeight} px{artwork.storageByteSize ? ` · ${(artwork.storageByteSize / 1024 / 1024).toFixed(2)} MB` : ''}</dd>
            </div>
          ) : null}
        </dl>

        <div className={styles.cardActions}>
          <label className={styles.fileAction}>
            {replacing ? <LoaderCircle aria-hidden="true" className={styles.spinIcon} /> : <Upload aria-hidden="true" />}
            {replacing ? 'Caricamento…' : 'Sostituisci immagine'}
            <input
              type="file"
              accept="image/webp,.webp"
              disabled={replacing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.currentTarget.value = '';
                if (file) onReplace(file);
              }}
            />
          </label>
          {artwork.storagePath && onManageStorage ? (
            <button type="button" className={styles.secondaryAction} onClick={onManageStorage}>
              <ImageIcon aria-hidden="true" /> Versioni Storage
            </button>
          ) : null}
          {onRemoveFromCatalog ? (
            <button type="button" className={styles.dangerAction} onClick={onRemoveFromCatalog}>
              <Trash2 aria-hidden="true" /> Rimuovi dal catalogo
            </button>
          ) : null}
        </div>

        {outsideRotation && onAssign ? (
          <label className={styles.assignmentControl}>
            <span>Assegna a un periodo</span>
            <select defaultValue="" onChange={(event) => { if (event.target.value) onAssign(event.target.value); }}>
              <option value="">Seleziona periodo…</option>
              {periodOptions.map((period) => (
                <option key={period.id} value={period.id}>{period.label}</option>
              ))}
            </select>
          </label>
        ) : null}

        <details className={styles.editDetails}>
          <summary>Modifica metadati</summary>
          <div className={styles.editGrid}>
            <label><span>Titolo</span><input value={artwork.title} onChange={(event) => onChange({ title: event.target.value })} /></label>
            <label><span>Autore</span><input value={artwork.artist} onChange={(event) => onChange({ artist: event.target.value })} /></label>
            <label><span>Anno</span><input value={artwork.year} onChange={(event) => onChange({ year: event.target.value })} /></label>
            <label><span>Museo / collocazione</span><input value={artwork.collection} onChange={(event) => onChange({ collection: event.target.value })} /></label>
            <label><span>Tecnica</span><input value={artwork.medium} onChange={(event) => onChange({ medium: event.target.value })} /></label>
            <label><span>Stato fonte/licenza</span><input value={artwork.sourceLicenseStatus ?? ''} onChange={(event) => onChange({ sourceLicenseStatus: event.target.value })} placeholder="Da verificare / verificata…" /></label>
            <label><span>museumUrl</span><input type="url" value={artwork.museumUrl ?? ''} onChange={(event) => onChange({ museumUrl: event.target.value || null })} placeholder="https://…" /></label>
            <label className={styles.fullField}><span>imageSourceUrl</span><input type="url" value={imageSource} onChange={(event) => onChange({ imageSourceUrl: event.target.value || null })} placeholder="https://…" /></label>
          </div>
        </details>
      </div>
    </article>
  );
}

export default function SeasonalArtworkEditor() {
  const [season, setSeason] = useState<SeasonId>('autumn');
  const [config, setConfig] = useState<SeasonalArtworkConfig>(EMPTY_SEASONAL_ARTWORK_CONFIG);
  const [savedSignature, setSavedSignature] = useState(JSON.stringify(EMPTY_SEASONAL_ARTWORK_CONFIG));
  const [storageReady, setStorageReady] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<'success' | 'error' | 'info'>('info');
  const [selectedArtworkId, setSelectedArtworkId] = useState('');
  const [previewDialog, setPreviewDialog] = useState<PreviewDialog | null>(null);
  const [rotationTestDate, setRotationTestDate] = useState(todayInRome);
  const [newArtworkOpen, setNewArtworkOpen] = useState(false);
  const [newArtworkDraft, setNewArtworkDraft] = useState<NewArtworkDraft>(() => createNewArtworkDraft('autumn'));
  const [newArtworkPreviewUrl, setNewArtworkPreviewUrl] = useState('');
  const [uploadingArtworkId, setUploadingArtworkId] = useState<string | null>(null);
  const [storageVersionsArtworkId, setStorageVersionsArtworkId] = useState<string | null>(null);
  const [storageVersions, setStorageVersions] = useState<SeasonalArtworkStorageAsset[]>([]);
  const [storageVersionsLoading, setStorageVersionsLoading] = useState(false);
  const homePreviewFrameRef = useRef<HTMLIFrameElement>(null);

  const collection = useMemo(() => getSeasonalArtworkCollection(season, config), [config, season]);
  const unassignedArtworks = useMemo(() => {
    const assignedIds = new Set(collection.periods.flatMap((period) => period.artworkIds));
    return collection.artworks.filter((artwork) => !assignedIds.has(artwork.id));
  }, [collection]);
  const selectedArtwork = useMemo(
    () => getSeasonalArtworkById(selectedArtworkId, config) ?? collection.artworks[0],
    [collection.artworks, config, selectedArtworkId],
  );
  const rotationArtwork = useMemo(
    () => getSeasonalArtwork(season, rotationTestDate, config),
    [config, rotationTestDate, season],
  );
  const postcardDate = useMemo(() => todayInRome(), []);
  const isDirty = JSON.stringify(config) !== savedSignature;

  useEffect(() => {
    if (!newArtworkDraft.file) {
      setNewArtworkPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(newArtworkDraft.file);
    setNewArtworkPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [newArtworkDraft.file]);

  const uploadArtworkFile = async (file: File, artworkId?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (artworkId) form.append('artworkId', artworkId);
    const response = await fetch('/api/editor/seasonal-artwork/assets', { method: 'POST', body: form });
    const payload = await response.json().catch(() => null) as {
      artworkId?: string;
      storagePath?: string;
      imageUrl?: string;
      originalName?: string;
      byteSize?: number;
      width?: number;
      height?: number;
      message?: string;
    } | null;
    if (!response.ok || !payload?.artworkId || !payload.storagePath) {
      throw new Error(payload?.message || 'Upload WebP non riuscito.');
    }
    return payload;
  };

  const replaceArtworkImage = async (artwork: SeasonalArtwork, file: File) => {
    setUploadingArtworkId(artwork.id);
    setMessage(null);
    try {
      const payload = await uploadArtworkFile(file, artwork.id);
      setConfig((current) => updateArtworkConfig(current, artwork.id, {
        storagePath: payload.storagePath,
        storageOriginalName: payload.originalName,
        storageByteSize: payload.byteSize,
        storageWidth: payload.width,
        storageHeight: payload.height,
      }));
      setMessage('Nuovo WebP caricato. Pubblica le modifiche per renderlo il file corrente dell’opera.');
      setMessageTone('info');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Upload WebP non riuscito.');
      setMessageTone('error');
    } finally {
      setUploadingArtworkId(null);
    }
  };

  const createNewArtwork = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const draft = newArtworkDraft;
    if (!draft.title.trim() || !draft.artist.trim() || !draft.file || !draft.imageSourceUrl.trim()) {
      setMessage('Titolo, autore, WebP e imageSourceUrl sono obbligatori.');
      setMessageTone('error');
      return;
    }
    if (!isHttpsUrl(draft.imageSourceUrl) || (draft.museumUrl.trim() && !isHttpsUrl(draft.museumUrl))) {
      setMessage('Le fonti devono usare URL HTTPS validi.');
      setMessageTone('error');
      return;
    }

    setUploadingArtworkId('new');
    setMessage(null);
    try {
      const payload = await uploadArtworkFile(draft.file);
      if (!payload.artworkId) throw new Error('Il server non ha restituito l’identificativo dell’opera.');
      const artworkId = payload.artworkId;
      const newEntry: SeasonalArtworkMetadataOverride = {
        title: draft.title.trim(),
        artist: draft.artist.trim(),
        year: draft.year.trim(),
        collection: draft.collection.trim(),
        medium: draft.medium.trim(),
        imageSourceUrl: draft.imageSourceUrl.trim(),
        museumUrl: draft.museumUrl.trim() || null,
        sourceLicenseStatus: draft.sourceLicenseStatus.trim(),
        season: draft.season,
        active: draft.active,
        storagePath: payload.storagePath,
        storageOriginalName: payload.originalName,
        storageByteSize: payload.byteSize,
        storageWidth: payload.width,
        storageHeight: payload.height,
      };
      setConfig((current) => ({
        ...current,
        artworks: { ...current.artworks, [artworkId]: newEntry },
      }));
      setSeason(draft.season);
      setSelectedArtworkId(artworkId);
      setNewArtworkOpen(false);
      setNewArtworkDraft(createNewArtworkDraft(draft.season));
      setMessage('Opera caricata nel Catalogo non assegnato. Pubblica le modifiche per salvarla nel catalogo.');
      setMessageTone('success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Impossibile creare la nuova opera.');
      setMessageTone('error');
    } finally {
      setUploadingArtworkId(null);
    }
  };

  const openStorageVersions = async (artwork: SeasonalArtwork) => {
    if (isDirty) {
      setMessage('Pubblica le modifiche prima di gestire le versioni Storage.');
      setMessageTone('info');
      return;
    }
    setStorageVersionsArtworkId(artwork.id);
    setStorageVersionsLoading(true);
    try {
      const response = await fetch(`/api/editor/seasonal-artwork/assets?artworkId=${encodeURIComponent(artwork.id)}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as { assets?: SeasonalArtworkStorageAsset[]; message?: string } | null;
      if (!response.ok) throw new Error(payload?.message || 'Impossibile leggere le versioni Storage.');
      setStorageVersions(payload?.assets ?? []);
    } catch (error) {
      setStorageVersions([]);
      setMessage(error instanceof Error ? error.message : 'Impossibile leggere le versioni Storage.');
      setMessageTone('error');
    } finally {
      setStorageVersionsLoading(false);
    }
  };

  const deleteStorageVersion = async (asset: SeasonalArtworkStorageAsset) => {
    if (!storageVersionsArtworkId || asset.isCurrent || !window.confirm('Eliminare definitivamente questo file Storage?')) return;
    const response = await fetch('/api/editor/seasonal-artwork/assets', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artworkId: storageVersionsArtworkId, storagePath: asset.path }),
    });
    const payload = await response.json().catch(() => null) as { message?: string } | null;
    if (!response.ok) {
      setMessage(payload?.message || 'Il file Storage non è stato eliminato.');
      setMessageTone('error');
      return;
    }
    setStorageVersions((current) => current.filter((candidate) => candidate.path !== asset.path));
    setMessage('File Storage eliminato.');
    setMessageTone('success');
  };

  const removeUploadedArtworkFromCatalog = (artwork: SeasonalArtwork) => {
    if (!isUploadedArtwork(artwork) || !window.confirm(`Rimuovere “${artwork.title}” dal catalogo? Il file Storage resterà conservato.`)) return;
    setConfig((current) => {
      const { [artwork.id]: _removed, ...remainingArtworks } = current.artworks;
      const periods = Object.fromEntries(
        Object.entries(current.periods).map(([periodSeason, seasonPeriods]) => [
          periodSeason,
          seasonPeriods?.map((period) => ({
            ...period,
            ...(period.artworkIds ? { artworkIds: period.artworkIds.filter((id) => id !== artwork.id) } : {}),
          })),
        ]),
      ) as SeasonalArtworkConfig['periods'];
      return { ...current, artworks: remainingArtworks, periods };
    });
    setSelectedArtworkId('');
    setMessage('Opera rimossa dal catalogo. Il file Storage resta disponibile per una successiva gestione esplicita. Pubblica le modifiche.');
    setMessageTone('info');
  };

  const postHomePreviewArtwork = useCallback(() => {
    if (previewDialog !== 'tavola' || !selectedArtwork || !homePreviewFrameRef.current?.contentWindow) return;
    homePreviewFrameRef.current.contentWindow.postMessage({
      type: 'day-atlas-seasonal-artwork-preview',
      artwork: selectedArtwork,
    }, window.location.origin);
  }, [previewDialog, selectedArtwork]);

  useEffect(() => {
    if (previewDialog !== 'tavola' || !selectedArtwork) return undefined;
    const timer = window.setTimeout(postHomePreviewArtwork, 50);
    return () => window.clearTimeout(timer);
  }, [previewDialog, postHomePreviewArtwork]);

  useEffect(() => {
    let cancelled = false;

    async function loadConfig() {
      setLoading(true);
      try {
        const response = await fetch('/api/editor/seasonal-artwork', { cache: 'no-store' });
        const payload = await response.json().catch(() => null) as { config?: unknown; storage_ready?: boolean } | null;
        if (!response.ok) throw new Error('Impossibile leggere la configurazione stagionale.');
        const nextConfig = sanitizeSeasonalArtworkConfig(payload?.config);
        if (cancelled) return;
        setConfig(nextConfig);
        setSavedSignature(JSON.stringify(nextConfig));
        setStorageReady(payload?.storage_ready !== false);
        setMessage(payload?.storage_ready === false ? 'Vista in sola lettura: applica la migrazione locale prima di pubblicare modifiche.' : null);
        setMessageTone('info');
      } catch (error) {
        if (cancelled) return;
        setStorageReady(false);
        setMessage(error instanceof Error ? error.message : 'Impossibile leggere la configurazione stagionale.');
        setMessageTone('error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadConfig();
    return () => { cancelled = true; };
  }, []);

  const saveConfig = async () => {
    if (!isDirty || saving || storageReady === false) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch('/api/editor/seasonal-artwork', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: sanitizeSeasonalArtworkConfig(config) }),
      });
      const payload = await response.json().catch(() => null) as { config?: unknown; message?: string } | null;
      if (!response.ok) throw new Error(payload?.message || 'Impossibile salvare la configurazione stagionale.');
      const nextConfig = sanitizeSeasonalArtworkConfig(payload?.config);
      setConfig(nextConfig);
      setSavedSignature(JSON.stringify(nextConfig));
      setStorageReady(true);
      setMessage('Configurazione stagionale pubblicata.');
      setMessageTone('success');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Impossibile salvare la configurazione stagionale.');
      setMessageTone('error');
    } finally {
      setSaving(false);
    }
  };

  const tavolaPreviewQuery = selectedArtwork
    ? `/?data=${encodeURIComponent(postcardDate)}&editorSeasonalPreview=1&season=${season}&seasonalArtwork=${encodeURIComponent(selectedArtwork.id)}`
    : '/';
  const { day, total } = getDayOfYearInfo(postcardDate);

  return (
    <div className={styles.root}>
      <EditorPanelHeader
        title="Stagioni"
        description="Una vista curatoriale del catalogo già presente nel progetto: immagini locali, metadati e rotazione giornaliera restano un unico sistema."
        aside={(
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.newButton}
              onClick={() => {
                setNewArtworkDraft(createNewArtworkDraft(season));
                setNewArtworkOpen(true);
              }}
            >
              <Plus aria-hidden="true" />
              Nuova opera
            </button>
            <button type="button" className={styles.saveButton} disabled={!isDirty || saving || loading || storageReady === false} onClick={() => void saveConfig()}>
              <Save aria-hidden="true" />
              {saving ? 'Pubblicazione…' : 'Pubblica modifiche'}
            </button>
          </div>
        )}
      />

      <div className={styles.introBar}>
        <div>
          <span className={styles.eyebrow}>COLLEZIONI ESISTENTI</span>
          <strong>{collection.artworks.length} opere · {collection.artworks.filter((artwork) => artwork.active !== false).length} attive</strong>
        </div>
        <div className={styles.storageState} data-state={storageReady === false ? 'readonly' : storageReady ? 'ready' : 'loading'}>
          <span aria-hidden="true" />
          {storageReady === false ? 'Storage non configurato' : storageReady ? 'Catalogo e Storage pronti' : 'Verifica persistenza…'}
        </div>
      </div>

      {message ? <p className={`${styles.message} ${messageTone === 'error' ? styles.errorMessage : ''} ${messageTone === 'success' ? styles.successMessage : ''}`} role="status">{message}</p> : null}

      <nav className={styles.seasonTabs} aria-label="Seleziona stagione">
        {SEASONS.map((item) => (
          <button key={item.id} type="button" className={season === item.id ? styles.seasonTabActive : styles.seasonTab} onClick={() => setSeason(item.id)}>
            <span>{item.label}</span>
            <small>{item.note}</small>
          </button>
        ))}
      </nav>

      <div className={styles.collectionLayout}>
        <div className={styles.catalogColumn}>
          {collection.periods.map((period) => (
            <section key={period.id} className={styles.periodSection}>
              <header className={styles.periodHeader}>
                <div>
                  <span className={styles.periodKicker}>{season === 'autumn' ? 'SOTTOPERIODO' : 'PERIODO'}</span>
                  <h3>{period.label}</h3>
                  <p><CalendarRange aria-hidden="true" /> {rangeLabel(period.start, period.end)}</p>
                </div>
                <span className={styles.periodCount}>{period.activeCount}/{period.artworks.length} attive</span>
              </header>

              {season === 'autumn' || period.id === season ? (
                <details className={styles.periodEditor}>
                  <summary>Modifica intervallo</summary>
                  <div className={styles.periodFields}>
                    <label><span>Dal</span><input type="date" value={dateInputValue(period.start)} onChange={(event) => setConfig((current) => updatePeriodConfig(current, season, period.id, 'start', monthDayFromDateInput(event.target.value)))} /></label>
                    <label><span>Al</span><input type="date" value={dateInputValue(period.end)} onChange={(event) => setConfig((current) => updatePeriodConfig(current, season, period.id, 'end', monthDayFromDateInput(event.target.value)))} /></label>
                  </div>
                  {period.id === 'late-autumn' ? <small>Questo sottoperiodo resta non configurato finché non vengono definite date e opere.</small> : null}
                </details>
              ) : null}

              {period.artworks.length ? (
                <div className={styles.artworkGrid}>
                  {period.artworks.map((artwork) => (
                    <ArtworkCard
                      key={artwork.id}
                      artwork={artwork}
                      selected={selectedArtwork?.id === artwork.id}
                      onSelect={() => setSelectedArtworkId(artwork.id)}
                      onToggle={() => setConfig((current) => updateArtworkConfig(current, artwork.id, { active: artwork.active === false }))}
                      onChange={(patch) => setConfig((current) => updateArtworkConfig(current, artwork.id, patch))}
                      periodOptions={collection.periods}
                      replacing={uploadingArtworkId === artwork.id}
                      onReplace={(file) => void replaceArtworkImage(artwork, file)}
                      onManageStorage={() => void openStorageVersions(artwork)}
                      onRemoveFromCatalog={isUploadedArtwork(artwork) ? () => removeUploadedArtworkFromCatalog(artwork) : undefined}
                    />
                  ))}
                </div>
              ) : (
                <div className={styles.emptyPeriod}>
                  <ImageIcon aria-hidden="true" />
                  <strong>Nessuna opera configurata</strong>
                  <span>Il periodo è pronto per nuove assegnazioni. Le opere possono restare nel catalogo non assegnato finché non definisci la finestra.</span>
                </div>
              )}
            </section>
          ))}

          {unassignedArtworks.length ? (
            <section className={`${styles.periodSection} ${styles.unassignedSection}`}>
              <header className={styles.periodHeader}>
                <div>
                  <span className={styles.periodKicker}>CATALOGO ESISTENTE</span>
                  <h3>Catalogo non assegnato</h3>
                  <p><CircleOff aria-hidden="true" /> Presente nel catalogo, senza una finestra della rotazione attuale.</p>
                </div>
                <span className={styles.periodCount}>{unassignedArtworks.length} fuori rotazione</span>
              </header>
              <div className={styles.artworkGrid}>
                {unassignedArtworks.map((artwork) => (
                  <ArtworkCard
                    key={artwork.id}
                    artwork={artwork}
                    outsideRotation
                    selected={selectedArtwork?.id === artwork.id}
                    onSelect={() => setSelectedArtworkId(artwork.id)}
                    onToggle={() => setConfig((current) => updateArtworkConfig(current, artwork.id, { active: artwork.active === false }))}
                    onChange={(patch) => setConfig((current) => updateArtworkConfig(current, artwork.id, patch))}
                    periodOptions={collection.periods}
                    onAssign={(periodId) => {
                      setConfig((current) => assignArtworkToPeriod(current, season, artwork.id, periodId));
                      setMessage('Opera assegnata al periodo. Pubblica le modifiche per salvarla nel catalogo.');
                      setMessageTone('info');
                    }}
                    replacing={uploadingArtworkId === artwork.id}
                    onReplace={(file) => void replaceArtworkImage(artwork, file)}
                    onManageStorage={() => void openStorageVersions(artwork)}
                    onRemoveFromCatalog={isUploadedArtwork(artwork) ? () => removeUploadedArtworkFromCatalog(artwork) : undefined}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className={styles.previewPanel} aria-label="Anteprima dell’opera selezionata">
          <div className={styles.previewPanelHeader}>
            <div>
              <span className={styles.eyebrow}>ANTEPRIMA REALE</span>
              <h3>{selectedArtwork?.title || 'Seleziona un’opera'}</h3>
              <p>{selectedArtwork ? `${selectedArtwork.artist} · ${selectedArtwork.year}` : 'Nessun quadro disponibile in questo periodo.'}</p>
            </div>
            {selectedArtwork ? <span className={styles.previewId}>{selectedArtwork.id}</span> : null}
          </div>

          <div className={styles.previewControls}>
            <div className={styles.previewLaunchers}>
              <button type="button" className={styles.previewLaunchPrimary} disabled={!selectedArtwork} onClick={() => setPreviewDialog('tavola')}>
                <Eye aria-hidden="true" /> Anteprima Tavola
              </button>
              <button type="button" className={styles.previewLaunchSecondary} disabled={!selectedArtwork} onClick={() => setPreviewDialog('cartolina')}>
                <ImageIcon aria-hidden="true" /> Anteprima Cartolina
              </button>
            </div>
          </div>

          <section className={styles.rotationTest} aria-labelledby="seasonal-rotation-test-title">
            <div className={styles.rotationTestHeader}>
              <div>
                <span className={styles.eyebrow}>CONTROLLO SEPARATO</span>
                <h4 id="seasonal-rotation-test-title">Test rotazione per data</h4>
              </div>
              <label className={styles.rotationTestDate}>
                <span>Data di prova</span>
                <input type="date" value={rotationTestDate} onChange={(event) => setRotationTestDate(event.target.value)} />
              </label>
            </div>
            <div className={styles.rotationResult}>
              <span>Scelta reale del sistema</span>
              {rotationArtwork ? <><strong>{rotationArtwork.title}</strong><small>{rotationArtwork.artist}</small></> : <strong>Nessuna opera prevista</strong>}
            </div>
            <p>Questo controllo interroga la rotazione reale. Non cambia l’opera mostrata nelle anteprime selezionate.</p>
          </section>
        </aside>
      </div>

      {previewDialog && selectedArtwork ? (
        <div className={`${styles.modalBackdrop} ${styles.previewModalBackdrop}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewDialog(null); }}>
          <section className={`${styles.modal} ${styles.previewModal} ${previewDialog === 'cartolina' ? styles.postcardModal : ''}`} role="dialog" aria-modal="true" aria-labelledby="seasonal-preview-title">
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>OPERA SELEZIONATA · PREVIEW</span>
                <h3 id="seasonal-preview-title">{previewDialog === 'tavola' ? 'Anteprima Tavola' : 'Anteprima Cartolina'}</h3>
                <p>{selectedArtwork.title} · {selectedArtwork.artist} · {selectedArtwork.year || 'anno non indicato'}</p>
              </div>
              <button type="button" className={styles.modalClose} aria-label="Chiudi anteprima" onClick={() => setPreviewDialog(null)}><X aria-hidden="true" /></button>
            </header>

            {previewDialog === 'tavola' ? (
              <div className={styles.tavolaPreviewStage}>
                <div className={styles.previewViewportMeta}><span>Viewport desktop reale</span><span>larghezza ampia · opera selezionata forzata</span></div>
                <iframe
                  key={selectedArtwork.id}
                  ref={homePreviewFrameRef}
                  className={styles.desktopPreviewFrame}
                  title={`Anteprima Tavola desktop di ${selectedArtwork.title}`}
                  src={tavolaPreviewQuery}
                  onLoad={postHomePreviewArtwork}
                />
              </div>
            ) : (
              <div className={styles.postcardModalStage}>
                <div className={`${styles.postcardPreviewStage} daily-postcard-stage`}>
                  <div className="daily-postcard-card">
                    <PostcardFront
                      artwork={selectedArtwork}
                      dateLabel={formatBookmarkDate(postcardDate, 'IT')}
                      seasonLabel={SEASONS.find((item) => item.id === season)?.label ?? 'Stagione'}
                      day={day}
                      total={total}
                      dayToKeep="Il giorno da custodire"
                    />
                  </div>
                </div>
              </div>
            )}

            <footer className={styles.previewModalFooter}>
              <p>L’anteprima mostra temporaneamente questa opera, indipendentemente dalla data e dal periodo della rotazione.</p>
              <div>
                {previewDialog === 'tavola' ? <a className={styles.openPreviewLink} href={tavolaPreviewQuery} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Apri in una scheda</a> : null}
                <button type="button" className={styles.secondaryAction} onClick={() => setPreviewDialog(null)}>Chiudi</button>
              </div>
            </footer>
          </section>
        </div>
      ) : null}

      {newArtworkOpen ? (
        <div className={styles.modalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setNewArtworkOpen(false); }}>
          <section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="new-artwork-title">
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>CATALOGO STAGIONALE</span>
                <h3 id="new-artwork-title">Nuova opera</h3>
                <p>Carica un WebP già pronto e pubblicalo nel catalogo quando i metadati sono completi.</p>
              </div>
              <button type="button" className={styles.modalClose} aria-label="Chiudi nuova opera" onClick={() => setNewArtworkOpen(false)}><X aria-hidden="true" /></button>
            </header>

            <form className={styles.modalForm} onSubmit={(event) => void createNewArtwork(event)}>
              <div className={styles.newArtworkGrid}>
                <label><span>Titolo *</span><input required value={newArtworkDraft.title} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, title: event.target.value }))} /></label>
                <label><span>Autore *</span><input required value={newArtworkDraft.artist} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, artist: event.target.value }))} /></label>
                <label><span>Anno</span><input value={newArtworkDraft.year} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, year: event.target.value }))} placeholder="es. 1890" /></label>
                <label><span>Museo / collocazione</span><input value={newArtworkDraft.collection} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, collection: event.target.value }))} /></label>
                <label><span>Tecnica</span><input value={newArtworkDraft.medium} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, medium: event.target.value }))} /></label>
                <label><span>Stato fonte/licenza</span><input value={newArtworkDraft.sourceLicenseStatus} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, sourceLicenseStatus: event.target.value }))} placeholder="Da verificare / verificata…" /></label>
                <label><span>museumUrl</span><input type="url" value={newArtworkDraft.museumUrl} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, museumUrl: event.target.value }))} placeholder="https://…" /></label>
                <label><span>imageSourceUrl *</span><input required type="url" value={newArtworkDraft.imageSourceUrl} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, imageSourceUrl: event.target.value }))} placeholder="https://…" /></label>
                <label><span>Stagione di appartenenza</span><select value={newArtworkDraft.season} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, season: event.target.value as SeasonId }))}>{SEASONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
                <label className={styles.activeField}><input type="checkbox" checked={newArtworkDraft.active} onChange={(event) => setNewArtworkDraft((current) => ({ ...current, active: event.target.checked }))} /><span>Attiva nel catalogo</span></label>
                <label className={`${styles.fileField} ${styles.fullField}`}>
                  <span>File WebP * · massimo 4 MB</span>
                  <input required type="file" accept="image/webp,.webp" onChange={(event) => setNewArtworkDraft((current) => ({ ...current, file: event.target.files?.[0] ?? null }))} />
                  <small>{newArtworkDraft.file ? `${newArtworkDraft.file.name} · ${(newArtworkDraft.file.size / 1024 / 1024).toFixed(2)} MB` : 'Il server verificherà formato, integrità, dimensioni e animazione.'}</small>
                </label>
                <div className={`${styles.newArtworkPreview} ${styles.fullField}`}>
                  <span>Preview locale</span>
                  {newArtworkPreviewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- preview del file scelto prima dell'upload
                    <img src={newArtworkPreviewUrl} alt="Anteprima del nuovo WebP" />
                  ) : <small>Seleziona un WebP per vedere l’anteprima prima del caricamento.</small>}
                </div>
              </div>
              <p className={styles.modalNote}>La nuova opera viene salvata inizialmente in <strong>Catalogo non assegnato</strong>; non entra nella rotazione finché non la assegni a un periodo.</p>
              <div className={styles.modalActions}>
                <button type="button" className={styles.secondaryAction} onClick={() => setNewArtworkOpen(false)}>Annulla</button>
                <button type="submit" className={styles.saveButton} disabled={uploadingArtworkId === 'new'}>
                  {uploadingArtworkId === 'new' ? <LoaderCircle aria-hidden="true" className={styles.spinIcon} /> : <Upload aria-hidden="true" />}
                  {uploadingArtworkId === 'new' ? 'Caricamento…' : 'Carica e aggiungi'}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {storageVersionsArtworkId ? (
        <div className={styles.modalBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setStorageVersionsArtworkId(null); }}>
          <section className={`${styles.modal} ${styles.storageModal}`} role="dialog" aria-modal="true" aria-labelledby="storage-versions-title">
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>STORAGE VERSIONATO</span>
                <h3 id="storage-versions-title">Versioni dell’immagine</h3>
                <p>{getSeasonalArtworkById(storageVersionsArtworkId, config)?.title ?? storageVersionsArtworkId}</p>
              </div>
              <button type="button" className={styles.modalClose} aria-label="Chiudi versioni Storage" onClick={() => setStorageVersionsArtworkId(null)}><X aria-hidden="true" /></button>
            </header>
            {storageVersionsLoading ? <div className={styles.versionEmpty}><LoaderCircle aria-hidden="true" className={styles.spinIcon} /> Lettura versioni…</div> : storageVersions.length ? (
              <div className={styles.storageVersions}>
                {storageVersions.map((asset) => (
                  <div key={asset.path} className={`${styles.storageVersionRow} ${asset.isCurrent ? styles.currentVersion : ''}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- preview dell'asset reale in Storage */}
                    <img src={asset.url} alt="" />
                    <div>
                      <strong>{asset.isCurrent ? 'File corrente' : 'Versione precedente'}</strong>
                      <code>{asset.path}</code>
                      <small>{asset.originalName || 'Nome originale non disponibile'}{asset.byteSize ? ` · ${(asset.byteSize / 1024 / 1024).toFixed(2)} MB` : ''}</small>
                    </div>
                    {asset.isCurrent ? <span className={styles.versionBadge}>In uso</span> : <button type="button" className={styles.dangerAction} onClick={() => void deleteStorageVersion(asset)}><Trash2 aria-hidden="true" /> Elimina</button>}
                  </div>
                ))}
              </div>
            ) : <div className={styles.versionEmpty}>Nessuna versione disponibile.</div>}
            <p className={styles.modalNote}>Il file corrente non può essere eliminato. Le versioni precedenti vengono rimosse solo con un’azione esplicita e dopo la verifica dei riferimenti nel catalogo.</p>
          </section>
        </div>
      ) : null}
    </div>
  );
}
