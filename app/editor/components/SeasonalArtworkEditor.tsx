'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { BookOpenText, CalendarRange, Check, ChevronDown, ChevronUp, CircleOff, Download, ExternalLink, Eye, GripVertical, Image as ImageIcon, Landmark, Link2, LoaderCircle, Plus, Save, Search, Trash2, Upload, X } from 'lucide-react';
import {
  EMPTY_SEASONAL_ARTWORK_CONFIG,
  getAllSeasonalArtworkCatalog,
  getSeasonalArtwork,
  getSeasonalArtworkById,
  getSeasonalArtworkCollection,
  removeUploadedArtworkConfig,
  getSeasonalArtworkDatesForYear,
  getSeasonalArtworkPeriods,
  getSeasonalArtworkPostcardPosition,
  sanitizeSeasonalArtworkConfig,
  type SeasonId,
  type SeasonalArtwork,
  type SeasonalArtworkConfig,
  type SeasonalArtworkMetadataOverride,
  type SeasonalArtworkPeriodOverride,
  type SeasonalArtworkTone,
} from '@/lib/seasonal-artwork';
import { getSeason } from '@/lib/date-utils';
import type { SeasonalArtworkStorageAsset } from '@/lib/seasonal-artwork-storage';
import { EditorPanelHeader } from './EditorShell';
import { MuseumCuratorialArchive } from './MuseumCuratorialArchive';
import styles from './SeasonalArtworkEditor.module.css';
import { validateDayAtlasSeasonalBackup } from '@/lib/day-atlas-seasonal-backup';
import { filterSeasonalArtworkSearch, normalizeSeasonalArtworkSearchText } from '@/lib/seasonal-artwork-search';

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

function rotationDateLabel(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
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

function monthDayParts(value: string | null) {
  if (!value) return { month: '', day: '' };
  const [month, day] = value.split('-');
  return { month: month ?? '', day: day ?? '' };
}

function daysInMonth(month: string) {
  if (!month) return 31;
  return new Date(Date.UTC(2028, Number(month), 0)).getUTCDate();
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

function updatePeriodDatePart(
  current: SeasonalArtworkConfig,
  season: SeasonId,
  id: string,
  field: 'start' | 'end',
  part: 'month' | 'day',
  value: string,
): SeasonalArtworkConfig {
  const effectivePeriod = getSeasonalArtworkPeriods(season, current).find((period) => period.id === id);
  const override = current.periods[season]?.find((period) => period.id === id);
  const currentValue = override && Object.prototype.hasOwnProperty.call(override, field)
    ? override[field] ?? null
    : effectivePeriod?.[field] ?? null;
  const currentParts = monthDayParts(currentValue);
  const month = part === 'month' ? value : currentParts.month;
  const day = part === 'day' ? value : currentParts.day;
  const isValid = Boolean(month && day) && Number(day) <= daysInMonth(month);
  const nextValue = isValid ? `${month}-${day}` : null;
  return updatePeriodConfig(current, season, id, field, nextValue);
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

function updatePeriodArtworkOrder(
  current: SeasonalArtworkConfig,
  season: SeasonId,
  periodId: string,
  orderedArtworkIds: readonly string[],
): SeasonalArtworkConfig {
  const period = getSeasonalArtworkPeriods(season, current).find((candidate) => candidate.id === periodId);
  if (!period) return current;

  const knownIds = new Set(period.artworkIds);
  const nextArtworkIds = [
    ...orderedArtworkIds.filter((id) => knownIds.has(id)),
    ...period.artworkIds.filter((id) => !orderedArtworkIds.includes(id)),
  ];
  const existingPeriods = current.periods[season] ?? [];
  const nextPeriods = existingPeriods.some((candidate) => candidate.id === periodId)
    ? existingPeriods.map((candidate) => candidate.id === periodId ? { ...candidate, artworkIds: nextArtworkIds } : candidate)
    : [...existingPeriods, { id: periodId, artworkIds: nextArtworkIds }];

  return {
    ...current,
    periods: { ...current.periods, [season]: nextPeriods },
  };
}

function moveArtworkInPeriod(
  current: SeasonalArtworkConfig,
  season: SeasonId,
  periodId: string,
  artworkId: string,
  offset: -1 | 1,
): SeasonalArtworkConfig {
  const period = getSeasonalArtworkPeriods(season, current).find((candidate) => candidate.id === periodId);
  if (!period) return current;
  const currentIndex = period.artworkIds.indexOf(artworkId);
  const targetIndex = currentIndex + offset;
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= period.artworkIds.length) return current;
  const nextArtworkIds = [...period.artworkIds];
  const [movedArtworkId] = nextArtworkIds.splice(currentIndex, 1);
  nextArtworkIds.splice(targetIndex, 0, movedArtworkId);
  return updatePeriodArtworkOrder(current, season, periodId, nextArtworkIds);
}

function isUploadedArtwork(artwork: SeasonalArtwork) {
  return artwork.id.startsWith('seasonal-');
}

type CardNavigationRequest = { artworkId: string; season: SeasonId; sequence: number };
type ArchiveNavigationRequest = { artworkId: string; sequence: number };
type RemovalDialogState = {
  artwork: SeasonalArtwork;
  serverArtwork?: { id: string; title: string; artist: string };
  detailCount: number | null;
  status: 'checking' | 'ready' | 'error';
  error?: string;
  backupExported?: boolean;
};

function isHttpsUrl(value: string) {
  if (!value.trim()) return false;
  try {
    return new URL(value.trim()).protocol === 'https:';
  } catch {
    return false;
  }
}

function clampPercent(value: number) {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function parseFocalToken(value: string | undefined, axis: 'x' | 'y') {
  if (!value) return 50;
  if (/^-?\d+(?:\.\d+)?%$/u.test(value)) return clampPercent(Number.parseFloat(value));

  const normalized = value.toLowerCase();
  if (axis === 'x') {
    if (normalized === 'left') return 0;
    if (normalized === 'right') return 100;
  } else {
    if (normalized === 'top') return 0;
    if (normalized === 'bottom') return 100;
  }
  return 50;
}

function parseFocalPosition(value: string | undefined) {
  const [x, y] = (value || CENTER_FOCAL_POSITION).trim().split(/\s+/u);
  return { x: parseFocalToken(x, 'x'), y: parseFocalToken(y, 'y') };
}

function formatFocalPosition(x: number, y: number) {
  return `${clampPercent(x)}% ${clampPercent(y)}%`;
}

function FocalPositionEditor({
  label,
  artwork,
  position,
  onChange,
  onReset,
  secondaryAction,
}: {
  label: string;
  artwork: SeasonalArtwork;
  position: string;
  onChange: (position: string) => void;
  onReset: () => void;
  secondaryAction?: { label: string; onClick: () => void };
}) {
  const focal = parseFocalPosition(position);

  const updateFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    onChange(formatFocalPosition(x, y));
  };

  return (
    <div className={styles.focalEditor}>
      <div className={styles.focalEditorHeader}>
        <span>{label}</span>
        <code>{formatFocalPosition(focal.x, focal.y)}</code>
      </div>
      <div
        className={styles.focalStage}
        data-focal-editor="true"
        role="group"
        tabIndex={0}
        aria-label={`${label}: trascina il punto focale sull’immagine`}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          updateFromPointer(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- curatoriale focal-point control uses the real artwork asset */}
        <img src={artwork.imageUrl} alt="" draggable={false} style={{ objectPosition: position }} />
        <span className={styles.focalPoint} style={{ left: `${focal.x}%`, top: `${focal.y}%` }} aria-hidden="true" />
        <span className={styles.focalStageHint}>Trascina il punto</span>
      </div>
      <div className={styles.focalSliders}>
        <label>
          <span>X</span>
          <input type="range" min="0" max="100" step="1" value={focal.x} aria-label={`${label} X`} onChange={(event) => onChange(formatFocalPosition(Number(event.target.value), focal.y))} />
          <output>{focal.x}%</output>
        </label>
        <label>
          <span>Y</span>
          <input type="range" min="0" max="100" step="1" value={focal.y} aria-label={`${label} Y`} onChange={(event) => onChange(formatFocalPosition(focal.x, Number(event.target.value)))} />
          <output>{focal.y}%</output>
        </label>
      </div>
      <div className={styles.focalActions}>
        <button type="button" className={styles.inlineAction} onClick={onReset}>Ripristina centro</button>
        {secondaryAction ? <button type="button" className={styles.inlineAction} onClick={secondaryAction.onClick}>{secondaryAction.label}</button> : null}
      </div>
    </div>
  );
}

function TicketAlignmentEditor({
  value,
  onChange,
}: {
  value: SeasonalArtwork['ticketAlignment'];
  onChange: (value: SeasonalArtwork['ticketAlignment']) => void;
}) {
  return (
    <div className={styles.ticketAlignmentEditor} role="radiogroup" aria-label="Posizione Biglietto">
      {TICKET_ALIGNMENT_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? styles.ticketAlignmentActive : styles.ticketAlignmentButton}
          aria-label={option.label}
          aria-pressed={value === option.value}
          title={`${option.label} · ${option.value}`}
          onClick={() => onChange(option.value)}
        >
          <span aria-hidden="true">{option.shortLabel}</span>
          <small>{option.label}</small>
        </button>
      ))}
    </div>
  );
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

interface NewArtworkFileInfo {
  width: number;
  height: number;
}

type PreviewDialog = 'tavola' | 'museo' | 'cartolina' | 'biglietto';

const CENTER_FOCAL_POSITION = '50% 50%';
const DESKTOP_PREVIEW_WIDTH = 1280;
const DESKTOP_PREVIEW_HEIGHT = 720;
const TICKET_ALIGNMENT_OPTIONS: Array<{ value: SeasonalArtwork['ticketAlignment']; label: string; shortLabel: string }> = [
  { value: 'xMinYMin', label: 'Alto sinistra', shortLabel: '↖' },
  { value: 'xMidYMin', label: 'Alto centro', shortLabel: '↑' },
  { value: 'xMaxYMin', label: 'Alto destra', shortLabel: '↗' },
  { value: 'xMinYMid', label: 'Centro sinistra', shortLabel: '←' },
  { value: 'xMidYMid', label: 'Centro', shortLabel: '•' },
  { value: 'xMaxYMid', label: 'Centro destra', shortLabel: '→' },
  { value: 'xMinYMax', label: 'Basso sinistra', shortLabel: '↙' },
  { value: 'xMidYMax', label: 'Basso centro', shortLabel: '↓' },
  { value: 'xMaxYMax', label: 'Basso destra', shortLabel: '↘' },
];

const TICKET_TONE_OPTIONS: Array<{ value: SeasonalArtworkTone; label: string }> = [
  { value: 'bright', label: 'Leggero' },
  { value: 'balanced', label: 'Bilanciato' },
  { value: 'dense', label: 'Più coprente' },
];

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
  position,
  periodId,
  onMoveEarlier,
  onMoveLater,
  onReorder,
  periodOptions = [],
  replacing = false,
  onSelect,
  onToggle,
  onChange,
  onAssign,
  onReplace,
  onManageStorage,
  onRemoveFromCatalog,
  onOpenCuratorialArchive,
  navigationTarget = false,
}: {
  artwork: SeasonalArtwork;
  selected: boolean;
  outsideRotation?: boolean;
  position?: number;
  periodId?: string;
  onMoveEarlier?: () => void;
  onMoveLater?: () => void;
  onReorder?: (draggedArtworkId: string, targetArtworkId: string) => void;
  periodOptions?: ReadonlyArray<{ id: string; label: string; start: string | null; end: string | null }>;
  replacing?: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onChange: (patch: Partial<SeasonalArtworkMetadataOverride>) => void;
  onAssign?: (periodId: string) => void;
  onReplace: (file: File) => void;
  onManageStorage?: () => void;
  onRemoveFromCatalog?: () => void;
  onOpenCuratorialArchive: () => void;
  navigationTarget?: boolean;
}) {
  const imageSource = imageSourceLabel(artwork);
  const isExcluded = artwork.active === false;
  const canReorder = Boolean(onReorder && periodId && position);
  const dragHandleArmedRef = useRef(false);

  return (
    <article
      id={`seasonal-artwork-${artwork.id}`}
      data-artwork-id={artwork.id}
      tabIndex={-1}
      className={`${styles.artworkCard} ${isExcluded ? styles.excludedCard : ''} ${outsideRotation ? styles.outsideRotationCard : ''} ${selected ? styles.selectedCard : ''} ${navigationTarget ? styles.navigationTarget : ''}`}
      draggable={canReorder}
      onDragStart={(event) => {
        if (!canReorder || !dragHandleArmedRef.current) {
          event.preventDefault();
          return;
        }

        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', artwork.id);
      }}
      onDragEnd={() => {
        dragHandleArmedRef.current = false;
      }}
      onDragOver={(event) => {
        if (!canReorder) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(event) => {
        if (!canReorder) return;
        event.preventDefault();
        const draggedArtworkId = event.dataTransfer.getData('text/plain');
        if (draggedArtworkId && draggedArtworkId !== artwork.id) onReorder?.(draggedArtworkId, artwork.id);
      }}
    >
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

        {position ? (
          <div className={styles.orderRow}>
            <div className={styles.orderLabel}>
              <span className={styles.orderNumber}>{position}</span>
              <span><strong>Ordine rotazione</strong><small>Posizione nel pool</small></span>
            </div>
            {canReorder ? (
              <div className={styles.orderActions}>
                <span
                  className={styles.dragHint}
                  onPointerDown={(event) => {
                    if (!canReorder) return;
                    event.stopPropagation();
                    dragHandleArmedRef.current = true;
                  }}
                  onPointerUp={() => {
                    dragHandleArmedRef.current = false;
                  }}
                  onPointerCancel={() => {
                    dragHandleArmedRef.current = false;
                  }}
                ><GripVertical aria-hidden="true" /> Trascina</span>
                <button type="button" aria-label={`Sposta ${artwork.title} prima`} disabled={!onMoveEarlier} onClick={onMoveEarlier}><ChevronUp aria-hidden="true" /></button>
                <button type="button" aria-label={`Sposta ${artwork.title} dopo`} disabled={!onMoveLater} onClick={onMoveLater}><ChevronDown aria-hidden="true" /></button>
              </div>
            ) : null}
          </div>
        ) : null}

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
          <button type="button" className={styles.secondaryAction} onClick={onOpenCuratorialArchive}>
            <BookOpenText aria-hidden="true" /> Archivio curatoriale
          </button>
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
          <summary>Modifica metadati e posizionamento</summary>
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
          <section className={styles.positioningEditor} aria-label={`Posizionamento di ${artwork.title}`}>
            <span className={styles.positioningEyebrow}>POSIZIONAMENTO</span>
            <FocalPositionEditor
              label="Posizione Tavola"
              artwork={artwork}
              position={artwork.revealPosition}
              onChange={(position) => onChange({ revealPosition: position })}
              onReset={() => onChange({ revealPosition: CENTER_FOCAL_POSITION })}
              secondaryAction={{
                label: 'Copia posizione dalla Cartolina',
                onClick: () => onChange({ revealPosition: getSeasonalArtworkPostcardPosition(artwork) }),
              }}
            />
            <FocalPositionEditor
              label="Posizione Cartolina"
              artwork={artwork}
              position={getSeasonalArtworkPostcardPosition(artwork)}
              onChange={(position) => onChange({ postcardPosition: position })}
              onReset={() => onChange({ postcardPosition: CENTER_FOCAL_POSITION })}
              secondaryAction={{
                label: 'Copia posizione dalla Tavola',
                onClick: () => onChange({ postcardPosition: artwork.revealPosition }),
              }}
            />
            <div className={styles.ticketPositionBlock}>
              <div className={styles.focalEditorHeader}>
                <span>Posizione Biglietto</span>
                <code>{artwork.ticketAlignment}</code>
              </div>
              <TicketAlignmentEditor value={artwork.ticketAlignment} onChange={(value) => onChange({ ticketAlignment: value })} />
              <label className={styles.toneSelect}>
                <span>Leggibilità Biglietto</span>
                <select value={artwork.tone} onChange={(event) => onChange({ tone: event.target.value as SeasonalArtworkTone })}>
                  {TICKET_TONE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <small>Il tono modifica solo la copertura del Biglietto; Tavola e Cartolina restano inalterate.</small>
            </div>
          </section>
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
  const [artworkSearchQuery, setArtworkSearchQuery] = useState('');
  const [cardNavigationRequest, setCardNavigationRequest] = useState<CardNavigationRequest | null>(null);
  const [archiveNavigationRequest, setArchiveNavigationRequest] = useState<ArchiveNavigationRequest | null>(null);
  const [navigationHighlightId, setNavigationHighlightId] = useState('');
  const [pendingCuratorialArtworkIds, setPendingCuratorialArtworkIds] = useState<string[]>([]);
  const [curatorialArchiveBusy, setCuratorialArchiveBusy] = useState(true);
  const [curatorialRemovalNotice, setCuratorialRemovalNotice] = useState<ArchiveNavigationRequest | null>(null);
  const [removalDialog, setRemovalDialog] = useState<RemovalDialogState | null>(null);
  const [removalBusy, setRemovalBusy] = useState(false);
  const [removalPhrase, setRemovalPhrase] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [previewDialog, setPreviewDialog] = useState<PreviewDialog | null>(null);
  const [tavolaContentsHidden, setTavolaContentsHidden] = useState(false);
  const [rotationTestDate, setRotationTestDate] = useState(todayInRome);
  const [newArtworkOpen, setNewArtworkOpen] = useState(false);
  const [newArtworkDraft, setNewArtworkDraft] = useState<NewArtworkDraft>(() => createNewArtworkDraft('autumn'));
  const [newArtworkPreviewUrl, setNewArtworkPreviewUrl] = useState('');
  const [newArtworkFileInfo, setNewArtworkFileInfo] = useState<NewArtworkFileInfo | null>(null);
  const [uploadingArtworkId, setUploadingArtworkId] = useState<string | null>(null);
  const [storageVersionsArtworkId, setStorageVersionsArtworkId] = useState<string | null>(null);
  const [storageVersions, setStorageVersions] = useState<SeasonalArtworkStorageAsset[]>([]);
  const [storageVersionsLoading, setStorageVersionsLoading] = useState(false);
  const navigationSequenceRef = useRef(0);
  const navigationHighlightTimerRef = useRef<number | null>(null);
  const removalBusyRef = useRef(false);
  const removalCheckSequenceRef = useRef(0);
  const backupBusyRef = useRef(false);
  const homePreviewFrameRef = useRef<HTMLIFrameElement>(null);
  const previewFrameViewportRef = useRef<HTMLDivElement>(null);
  const [previewFrameScale, setPreviewFrameScale] = useState(1);

  const collection = useMemo(() => getSeasonalArtworkCollection(season, config), [config, season]);
  const allCatalog = useMemo(() => getAllSeasonalArtworkCatalog(config), [config]);
  const unassignedArtworks = useMemo(() => {
    const assignedIds = new Set(collection.periods.flatMap((period) => period.artworkIds));
    return collection.artworks.filter((artwork) => !assignedIds.has(artwork.id));
  }, [collection]);
  const hasArtworkSearch = normalizeSeasonalArtworkSearchText(artworkSearchQuery).length > 0;
  const filteredArtworks = useMemo(
    () => filterSeasonalArtworkSearch(collection.artworks, artworkSearchQuery),
    [artworkSearchQuery, collection.artworks],
  );
  const filteredArtworkIds = useMemo(() => new Set(filteredArtworks.map((artwork) => artwork.id)), [filteredArtworks]);
  const visiblePeriods = useMemo(() => collection.periods
    .map((period) => ({
      ...period,
      artworks: period.artworks.filter((artwork) => filteredArtworkIds.has(artwork.id)),
    }))
    .filter((period) => !hasArtworkSearch || period.artworks.length > 0),
  [collection.periods, filteredArtworkIds, hasArtworkSearch]);
  const visibleUnassignedArtworks = useMemo(
    () => unassignedArtworks.filter((artwork) => filteredArtworkIds.has(artwork.id)),
    [filteredArtworkIds, unassignedArtworks],
  );
  const selectedArtwork = useMemo(
    () => getSeasonalArtworkById(selectedArtworkId, config) ?? collection.artworks[0],
    [collection.artworks, config, selectedArtworkId],
  );
  const rotationSeason = useMemo(() => getSeason(rotationTestDate), [rotationTestDate]);
  const rotationArtwork = useMemo(
    () => getSeasonalArtwork(rotationSeason, rotationTestDate, config),
    [config, rotationSeason, rotationTestDate],
  );
  const rotationYear = /^\d{4}-\d{2}-\d{2}$/u.test(rotationTestDate) ? Number(rotationTestDate.slice(0, 4)) : null;
  const rotationArtworkId = selectedArtwork?.id;
  const rotationArtworkIsActive = selectedArtwork?.active !== false;
  const selectedArtworkRotationDates = useMemo(
    () => rotationArtworkId && rotationYear !== null
      ? getSeasonalArtworkDatesForYear(rotationArtworkId, rotationYear, config)
      : [],
    [config, rotationArtworkId, rotationYear],
  );
  const selectedArtworkIsAssigned = useMemo(
    () => rotationArtworkId
      ? SEASONS.some(({ id }) => getSeasonalArtworkPeriods(id, config).some((period) => period.artworkIds.includes(rotationArtworkId)))
      : false,
    [config, rotationArtworkId],
  );
  const rotationSeasonLabel = SEASONS.find((item) => item.id === rotationSeason)?.label ?? rotationSeason;
  const postcardDate = useMemo(() => todayInRome(), []);
  const isDirty = JSON.stringify(config) !== savedSignature;

  const navigateToSeasonalArtwork = useCallback((artworkId: string, seasonHint?: SeasonId) => {
    const artwork = allCatalog.find((candidate) => candidate.id === artworkId);
    const targetSeason = seasonHint ?? artwork?.season ?? season;
    const sequence = ++navigationSequenceRef.current;
    setArtworkSearchQuery('');
    setSeason(targetSeason);
    setSelectedArtworkId(artworkId);
    setCardNavigationRequest({ artworkId, season: targetSeason, sequence });
  }, [allCatalog, season]);

  const navigateToCuratorialArchive = useCallback((artworkId: string) => {
    setArchiveNavigationRequest({ artworkId, sequence: ++navigationSequenceRef.current });
  }, []);

  const reportPendingCuratorialChanges = useCallback((artworkIds: string[]) => {
    setPendingCuratorialArtworkIds((current) => (
      current.length === artworkIds.length && current.every((id, index) => id === artworkIds[index])
        ? current
        : artworkIds
    ));
  }, []);

  const reportCuratorialArchiveActivity = useCallback((busy: boolean) => setCuratorialArchiveBusy(busy), []);

  useEffect(() => {
    if (!cardNavigationRequest) return undefined;
    let attempts = 0;
    let frame = 0;
    const request = cardNavigationRequest;
    const findAndScroll = () => {
      const card = document.getElementById(`seasonal-artwork-${request.artworkId}`);
      if (!card) {
        if (attempts++ < 5) frame = window.requestAnimationFrame(findAndScroll);
        return;
      }
      setNavigationHighlightId(request.artworkId);
      card.focus({ preventScroll: true });
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center', inline: 'nearest' });
      if (navigationHighlightTimerRef.current !== null) window.clearTimeout(navigationHighlightTimerRef.current);
      navigationHighlightTimerRef.current = window.setTimeout(() => setNavigationHighlightId(''), 1700);
    };
    frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(findAndScroll);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [cardNavigationRequest]);

  useEffect(() => () => {
    if (navigationHighlightTimerRef.current !== null) window.clearTimeout(navigationHighlightTimerRef.current);
  }, []);

  useEffect(() => {
    if (!newArtworkDraft.file) {
      setNewArtworkPreviewUrl('');
      setNewArtworkFileInfo(null);
      return undefined;
    }
    setNewArtworkFileInfo(null);
    const url = URL.createObjectURL(newArtworkDraft.file);
    setNewArtworkPreviewUrl(url);
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled) setNewArtworkFileInfo({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      if (!cancelled) setNewArtworkFileInfo(null);
    };
    image.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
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
        revealPosition: CENTER_FOCAL_POSITION,
        postcardPosition: CENTER_FOCAL_POSITION,
        ticketAlignment: 'xMidYMid',
        tone: 'balanced',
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

  const verifyArtworkRemoval = async (artwork: SeasonalArtwork) => {
    const checkSequence = ++removalCheckSequenceRef.current;
    setRemovalDialog({ artwork, detailCount: null, status: 'checking' });
    try {
      const response = await fetch(`/api/editor/seasonal-artwork/removal?artworkId=${encodeURIComponent(artwork.id)}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as {
        artwork?: { id: string; title: string; artist: string };
        detailCount?: number;
        message?: string;
      } | null;
      if (!response.ok || !payload?.artwork || !Number.isInteger(payload.detailCount)) {
        throw new Error(payload?.message || 'Verifica server non riuscita. La rimozione è stata bloccata.');
      }
      if (checkSequence !== removalCheckSequenceRef.current) return;
      setRemovalDialog({ artwork, serverArtwork: payload.artwork, detailCount: payload.detailCount!, status: 'ready' });
    } catch (error) {
      if (checkSequence !== removalCheckSequenceRef.current) return;
      setRemovalDialog({
        artwork,
        detailCount: null,
        status: 'error',
        error: error instanceof Error ? error.message : 'Verifica server non riuscita. La rimozione è stata bloccata.',
      });
    }
  };

  const removeUploadedArtworkFromCatalog = (artwork: SeasonalArtwork) => {
    if (!isUploadedArtwork(artwork) || removalBusyRef.current) return;
    setRemovalPhrase('');
    void verifyArtworkRemoval(artwork);
  };

  const cancelArtworkRemoval = () => {
    if (removalBusyRef.current) return;
    removalCheckSequenceRef.current += 1;
    setRemovalDialog(null);
    setRemovalPhrase('');
  };

  const removeArtworkConservatively = () => {
    if (!removalDialog || removalDialog.status !== 'ready' || removalDialog.detailCount === null) return;
    if (isDirty || curatorialArchiveBusy || uploadingArtworkId === removalDialog.artwork.id
      || pendingCuratorialArtworkIds.includes(removalDialog.artwork.id)) return;
    const artworkId = removalDialog.artwork.id;
    setConfig((current) => removeUploadedArtworkConfig(current, artworkId));
    setSelectedArtworkId((current) => current === artworkId ? '' : current);
    setRemovalDialog(null);
    setMessage(`Opera rimossa dalla bozza del catalogo. ${removalDialog.detailCount} ${removalDialog.detailCount === 1 ? 'approfondimento curatoriale resta conservato' : 'approfondimenti curatorali restano conservati'}. Pubblica le modifiche per completare la rimozione.`);
    setMessageTone('info');
  };

  const removeArtworkAndCuratorialDetails = async () => {
    if (!removalDialog || removalDialog.status !== 'ready' || removalDialog.detailCount === null
      || removalPhrase !== 'ELIMINA' || isDirty || curatorialArchiveBusy
      || uploadingArtworkId === removalDialog.artwork.id
      || pendingCuratorialArtworkIds.includes(removalDialog.artwork.id)
      || removalBusyRef.current) return;
    const { artwork, detailCount } = removalDialog;
    removalBusyRef.current = true;
    setRemovalBusy(true);
    setRemovalDialog((current) => current ? { ...current, error: undefined } : current);
    try {
      const response = await fetch('/api/editor/seasonal-artwork/removal', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artworkId: artwork.id, expectedDetailCount: detailCount }),
      });
      const payload = await response.json().catch(() => null) as {
        config?: unknown;
        removedCuratorialCount?: number;
        currentDetailCount?: number;
        message?: string;
      } | null;
      if (!response.ok) {
        setRemovalDialog((current) => current ? {
          ...current,
          status: 'error',
          detailCount: null,
          error: payload?.message || 'La rimozione non è stata completata. Verifica di nuovo il conteggio.',
        } : current);
        return;
      }
      const nextConfig = sanitizeSeasonalArtworkConfig(payload?.config);
      setConfig(nextConfig);
      setSavedSignature(JSON.stringify(nextConfig));
      setStorageReady(true);
      setSelectedArtworkId((current) => current === artwork.id ? '' : current);
      setRemovalDialog(null);
      setRemovalPhrase('');
      setCuratorialRemovalNotice({ artworkId: artwork.id, sequence: ++navigationSequenceRef.current });
      setMessage(`Opera rimossa dal catalogo e ${payload?.removedCuratorialCount ?? detailCount} approfondimenti curatorali eliminati. I file WebP restano nello Storage.`);
      setMessageTone('success');
    } catch (error) {
      setRemovalDialog((current) => current ? {
        ...current,
        status: 'error',
        detailCount: null,
        error: error instanceof Error ? error.message : 'Rimozione non riuscita. Verifica di nuovo il conteggio.',
      } : current);
    } finally {
      removalBusyRef.current = false;
      setRemovalBusy(false);
    }
  };

  const postSelectedPreviewArtwork = useCallback(() => {
    if (!previewDialog || !selectedArtwork || !homePreviewFrameRef.current?.contentWindow) return;
    homePreviewFrameRef.current.contentWindow.postMessage({
      type: 'day-atlas-seasonal-artwork-preview',
      artwork: selectedArtwork,
      hideContent: previewDialog === 'tavola' && tavolaContentsHidden,
    }, window.location.origin);
  }, [previewDialog, selectedArtwork, tavolaContentsHidden]);

  useEffect(() => {
    if (!previewDialog || !selectedArtwork) return undefined;
    const timer = window.setTimeout(postSelectedPreviewArtwork, 50);
    return () => window.clearTimeout(timer);
  }, [previewDialog, postSelectedPreviewArtwork]);

  useEffect(() => {
    if (!previewDialog) {
      setPreviewFrameScale(1);
      return undefined;
    }

    const viewport = previewFrameViewportRef.current;
    if (!viewport) return undefined;

    const updateScale = () => {
      setPreviewFrameScale(Math.min(1, viewport.clientWidth / DESKTOP_PREVIEW_WIDTH));
    };
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [previewDialog]);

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

  const downloadSeasonalBackup = async () => {
    if (backupBusyRef.current) return false;
    const hasUnsavedChanges = isDirty || pendingCuratorialArtworkIds.length > 0;
    if (hasUnsavedChanges && !window.confirm('Sono presenti modifiche non pubblicate. Il backup includerà soltanto i dati attualmente salvati. Premi Annulla per salvare prima le modifiche.')) {
      return false;
    }
    backupBusyRef.current = true;
    setBackupBusy(true);
    try {
      const response = await fetch('/api/editor/seasonal-artwork/backup', { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as unknown;
      if (!response.ok) {
        const message = payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message?: unknown }).message ?? '')
          : '';
        throw new Error(message || 'Backup completo non disponibile.');
      }
      const validationErrors = validateDayAtlasSeasonalBackup(payload);
      if (validationErrors.length) throw new Error(`Backup non valido: ${validationErrors.join(' ')}`);

      const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `day-atlas-stagioni-backup-${todayInRome()}.json`;
      anchor.style.display = 'none';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      const orphanCount = (payload as { counts: { curatorialOrphanRecordCount: number } }).counts.curatorialOrphanRecordCount;
      setMessage(orphanCount > 0
        ? `Backup completo scaricato. Contiene ${orphanCount} approfondimenti curatorali collegati a opere assenti dal catalogo.`
        : 'Backup completo scaricato e verificato.');
      setMessageTone('success');
      setRemovalDialog((current) => current ? { ...current, backupExported: true } : current);
      return true;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Backup completo non riuscito.';
      setMessage(errorMessage);
      setMessageTone('error');
      setRemovalDialog((current) => current ? { ...current, error: errorMessage } : current);
      return false;
    } finally {
      backupBusyRef.current = false;
      setBackupBusy(false);
    }
  };

  const removalBlockReason = removalDialog
    ? isDirty
      ? 'Sono presenti modifiche stagionali non pubblicate. Chiudi questo dialogo e pubblicale prima della rimozione.'
      : curatorialArchiveBusy
        ? 'L’Archivio curatoriale sta caricando o salvando dati. Attendi il completamento prima della rimozione.'
        : uploadingArtworkId === removalDialog.artwork.id
          ? 'È in corso l’aggiornamento dell’immagine di quest’opera. Attendi il completamento prima della rimozione.'
          : pendingCuratorialArtworkIds.includes(removalDialog.artwork.id)
          ? 'Quest’opera ha approfondimenti con modifiche locali non salvate. Salvali o annulla le modifiche prima della rimozione.'
          : null
    : null;
  const removalCanProceed = Boolean(removalDialog?.status === 'ready'
    && removalDialog.detailCount !== null && !removalBlockReason && !removalBusy);

  const tavolaPreviewQuery = selectedArtwork
    ? `/?data=${encodeURIComponent(postcardDate)}&editorSeasonalPreview=1&editorTavolaPreview=1&season=${season}&seasonalArtwork=${encodeURIComponent(selectedArtwork.id)}`
    : '/';
  const museumPreviewQuery = selectedArtwork
    ? `/?data=${encodeURIComponent(postcardDate)}&editorSeasonalPreview=1&editorMuseumPreview=1&season=${season}&seasonalArtwork=${encodeURIComponent(selectedArtwork.id)}`
    : '/';
  const postcardPreviewQuery = selectedArtwork
    ? `/?data=${encodeURIComponent(postcardDate)}&editorSeasonalPreview=1&editorPostcardPreview=1&season=${season}&seasonalArtwork=${encodeURIComponent(selectedArtwork.id)}`
    : '/';
  const ticketPreviewQuery = selectedArtwork
    ? `/?data=${encodeURIComponent(postcardDate)}&editorSeasonalPreview=1&editorTicketPreview=1&season=${season}&seasonalArtwork=${encodeURIComponent(selectedArtwork.id)}`
    : '/';
  const openPreview = (mode: PreviewDialog) => {
    setTavolaContentsHidden(false);
    setPreviewDialog(mode);
  };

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
            <button type="button" className={styles.backupButton} disabled={backupBusy || loading} onClick={() => void downloadSeasonalBackup()}>
              <Download aria-hidden="true" />
              {backupBusy ? 'Esportazione…' : 'Esporta backup'}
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

      <MuseumCuratorialArchive
        config={config}
        navigationRequest={archiveNavigationRequest}
        removalNotice={curatorialRemovalNotice}
        onNavigateToSeasonalArtwork={navigateToSeasonalArtwork}
        onPendingChanges={reportPendingCuratorialChanges}
        onActivityChange={reportCuratorialArchiveActivity}
      />

      {message ? <p className={`${styles.message} ${messageTone === 'error' ? styles.errorMessage : ''} ${messageTone === 'success' ? styles.successMessage : ''}`} role="status">{message}</p> : null}

      <nav className={styles.seasonTabs} aria-label="Seleziona stagione">
        {SEASONS.map((item) => (
          <button key={item.id} type="button" className={season === item.id ? styles.seasonTabActive : styles.seasonTab} onClick={() => setSeason(item.id)}>
            <span>{item.label}</span>
            <small>{item.note}</small>
          </button>
        ))}
      </nav>

      <div className={styles.artworkSearchBlock}>
        <label className={styles.artworkSearch}>
          <Search aria-hidden="true" />
          <span className={styles.screenReaderOnly}>Cerca opere per titolo, artista o anno</span>
          <input
            type="search"
            value={artworkSearchQuery}
            onChange={(event) => setArtworkSearchQuery(event.target.value)}
            placeholder="Cerca titolo, artista o anno"
            aria-label="Cerca opere per titolo, artista o anno"
          />
          {artworkSearchQuery ? (
            <button type="button" className={styles.clearArtworkSearch} onClick={() => setArtworkSearchQuery('')} aria-label="Cancella la ricerca delle opere">
              <X aria-hidden="true" />
            </button>
          ) : null}
        </label>
        <p className={styles.artworkSearchStatus} role="status" aria-live="polite">
          {hasArtworkSearch
            ? `${filteredArtworks.length} ${filteredArtworks.length === 1 ? 'opera trovata' : 'opere trovate'}`
            : `${collection.artworks.length} opere nella stagione selezionata`}
        </p>
      </div>

      <div className={styles.collectionLayout}>
        <div className={styles.catalogColumn}>
          {hasArtworkSearch && filteredArtworks.length === 0 ? (
            <div className={styles.searchEmptyState}>
              <Search aria-hidden="true" />
              <strong>Nessuna opera corrisponde alla ricerca</strong>
              <span>Prova con un titolo, un artista o un anno.</span>
            </div>
          ) : null}

          {visiblePeriods.map((period) => (
            <section key={period.id} className={styles.periodSection}>
              <header className={styles.periodHeader}>
                <div>
                  <span className={styles.periodKicker}>{season === 'autumn' ? 'SOTTOPERIODO' : 'PERIODO'}</span>
                  <h3>{period.label}</h3>
                  <p><CalendarRange aria-hidden="true" /> {rangeLabel(period.start, period.end)}</p>
                </div>
                <span className={styles.periodCount}>{hasArtworkSearch
                  ? `${period.artworks.filter((artwork) => artwork.active !== false).length}/${period.artworks.length} risultati attivi`
                  : `${period.activeCount}/${period.artworks.length} attive`}</span>
              </header>

              {season === 'autumn' || period.id === season ? (
                <details className={styles.periodEditor}>
                  <summary>Modifica intervallo</summary>
                  <div className={styles.periodFields}>
                    {(['start', 'end'] as const).map((field) => {
                      const parts = monthDayParts(period[field]);
                      return (
                        <label key={field}>
                          <span>{field === 'start' ? 'Dal' : 'Al'}</span>
                          <div className={styles.periodDateParts}>
                            <select
                              aria-label={`${field === 'start' ? 'Mese di inizio' : 'Mese di fine'} ${period.label}`}
                              value={parts.month}
                              onChange={(event) => setConfig((current) => updatePeriodDatePart(current, season, period.id, field, 'month', event.target.value))}
                            >
                              <option value="">Mese</option>
                              {MONTH_NAMES.map((month, index) => {
                                const monthValue = String(index + 1).padStart(2, '0');
                                return <option key={monthValue} value={monthValue}>{month}</option>;
                              })}
                            </select>
                            <select
                              aria-label={`${field === 'start' ? 'Giorno di inizio' : 'Giorno di fine'} ${period.label}`}
                              value={parts.day}
                              onChange={(event) => setConfig((current) => updatePeriodDatePart(current, season, period.id, field, 'day', event.target.value))}
                            >
                              <option value="">Giorno</option>
                              {Array.from({ length: daysInMonth(parts.month) }, (_, index) => {
                                const dayValue = String(index + 1).padStart(2, '0');
                                return <option key={dayValue} value={dayValue}>{index + 1}</option>;
                              })}
                            </select>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  {period.id === 'late-autumn' && (!period.start || !period.end) ? <small>Questo sottoperiodo resta non configurato finché non vengono definite date e opere.</small> : null}
                </details>
              ) : null}

              {period.artworks.length ? (
                <div className={styles.artworkGrid}>
                  {period.artworks.map((artwork, artworkIndex) => (
                    <ArtworkCard
                      key={artwork.id}
                      artwork={artwork}
                      position={!hasArtworkSearch ? artworkIndex + 1 : undefined}
                      periodId={period.id}
                      selected={selectedArtwork?.id === artwork.id}
                      navigationTarget={navigationHighlightId === artwork.id}
                      onOpenCuratorialArchive={() => navigateToCuratorialArchive(artwork.id)}
                      onSelect={() => setSelectedArtworkId(artwork.id)}
                      onToggle={() => setConfig((current) => updateArtworkConfig(current, artwork.id, { active: artwork.active === false }))}
                      onChange={(patch) => setConfig((current) => updateArtworkConfig(current, artwork.id, patch))}
                      onMoveEarlier={!hasArtworkSearch && artworkIndex > 0 ? () => setConfig((current) => moveArtworkInPeriod(current, season, period.id, artwork.id, -1)) : undefined}
                      onMoveLater={!hasArtworkSearch && artworkIndex < period.artworks.length - 1 ? () => setConfig((current) => moveArtworkInPeriod(current, season, period.id, artwork.id, 1)) : undefined}
                      onReorder={!hasArtworkSearch ? (draggedArtworkId, targetArtworkId) => setConfig((current) => {
                        const currentPeriod = getSeasonalArtworkPeriods(season, current).find((candidate) => candidate.id === period.id);
                        if (!currentPeriod || draggedArtworkId === targetArtworkId) return current;
                        const nextArtworkIds = currentPeriod.artworkIds.filter((id) => id !== draggedArtworkId);
                        const targetIndex = nextArtworkIds.indexOf(targetArtworkId);
                        if (targetIndex < 0) return current;
                        nextArtworkIds.splice(targetIndex, 0, draggedArtworkId);
                        return updatePeriodArtworkOrder(current, season, period.id, nextArtworkIds);
                      }) : undefined}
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

          {visibleUnassignedArtworks.length ? (
            <section className={`${styles.periodSection} ${styles.unassignedSection}`}>
              <header className={styles.periodHeader}>
                <div>
                  <span className={styles.periodKicker}>CATALOGO ESISTENTE</span>
                  <h3>Catalogo non assegnato</h3>
                  <p><CircleOff aria-hidden="true" /> Presente nel catalogo, senza una finestra della rotazione attuale.</p>
                </div>
                <span className={styles.periodCount}>{hasArtworkSearch ? `${visibleUnassignedArtworks.length} risultati` : `${unassignedArtworks.length} fuori rotazione`}</span>
              </header>
              <div className={styles.artworkGrid}>
                {visibleUnassignedArtworks.map((artwork) => (
                  <ArtworkCard
                    key={artwork.id}
                    artwork={artwork}
                    outsideRotation
                    selected={selectedArtwork?.id === artwork.id}
                    navigationTarget={navigationHighlightId === artwork.id}
                    onOpenCuratorialArchive={() => navigateToCuratorialArchive(artwork.id)}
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
              {selectedArtwork && rotationYear !== null ? <div className={styles.assignedRotation}>
                <span className={styles.assignedRotationLabel}>Giorno assegnato ·</span>
                {!rotationArtworkIsActive
                  ? <span className={styles.assignedRotationEmpty}>Opera esclusa dalla rotazione</span>
                  : !selectedArtworkIsAssigned
                    ? <span className={styles.assignedRotationEmpty}>Opera non assegnata</span>
                    : selectedArtworkRotationDates.length
                      ? <div className={styles.assignedRotationDates} aria-label={`Date assegnate nel ${rotationYear}`}>
                        {selectedArtworkRotationDates.map((date) => <button
                          key={date}
                          type="button"
                          className={styles.assignedRotationDate}
                          aria-pressed={rotationTestDate === date}
                          onClick={() => setRotationTestDate(date)}
                        >{rotationDateLabel(date)}</button>)}
                      </div>
                      : <span className={styles.assignedRotationEmpty}>Nessuna data prevista nel {rotationYear}</span>}
              </div> : null}
            </div>
            {selectedArtwork ? <span className={styles.previewId}>{selectedArtwork.id}</span> : null}
          </div>

          <div className={styles.previewControls}>
            <div className={styles.previewLaunchers}>
              <button type="button" className={styles.previewLaunchPrimary} disabled={!selectedArtwork} onClick={() => openPreview('tavola')}>
                <Eye aria-hidden="true" /> Anteprima Tavola
              </button>
              <button type="button" className={styles.previewLaunchSecondary} disabled={!selectedArtwork} onClick={() => openPreview('museo')}>
                <Landmark aria-hidden="true" /> Anteprima Museo
              </button>
              <button type="button" className={styles.previewLaunchSecondary} disabled={!selectedArtwork} onClick={() => openPreview('cartolina')}>
                <ImageIcon aria-hidden="true" /> Anteprima Cartolina
              </button>
              <button type="button" className={styles.previewLaunchSecondary} disabled={!selectedArtwork} onClick={() => openPreview('biglietto')}>
                <CalendarRange aria-hidden="true" /> Anteprima Biglietto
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
              <small>{rotationDateLabel(rotationTestDate)} · {rotationSeasonLabel}</small>
              {rotationArtwork ? <>
                <strong>
                  <button
                    type="button"
                    className={styles.rotationArtworkLink}
                    onClick={() => navigateToSeasonalArtwork(rotationArtwork.id, rotationArtwork.season ?? rotationSeason)}
                    aria-label={`Vai alla scheda stagionale di ${rotationArtwork.title}, ${rotationArtwork.artist}`}
                  >{rotationArtwork.title}</button>
                </strong>
                <small>{rotationArtwork.artist}</small>
              </> : <strong>Nessuna opera prevista</strong>}
            </div>
            <p>Questo controllo interroga la rotazione reale. Non cambia l’opera mostrata nelle anteprime selezionate.</p>
          </section>
        </aside>
      </div>

      {removalDialog ? (
        <div
          className={`${styles.modalBackdrop} ${styles.removalModalBackdrop}`}
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) cancelArtworkRemoval(); }}
          onKeyDown={(event) => { if (event.key === 'Escape') cancelArtworkRemoval(); }}
        >
          <section className={`${styles.modal} ${styles.removalModal}`} role="dialog" aria-modal="true" aria-labelledby="seasonal-removal-title" aria-busy={removalBusy || removalDialog.status === 'checking'}>
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>RIMOZIONE PROTETTA</span>
                <h3 id="seasonal-removal-title">Rimuovi dal catalogo</h3>
                <p>{removalDialog.serverArtwork?.title ?? removalDialog.artwork.title} · {removalDialog.serverArtwork?.artist ?? removalDialog.artwork.artist}</p>
              </div>
              <button type="button" className={styles.modalClose} aria-label="Chiudi rimozione" disabled={removalBusy} onClick={cancelArtworkRemoval}><X aria-hidden="true" /></button>
            </header>

            {removalDialog.status === 'checking' ? (
              <p className={styles.removalStatus} role="status"><LoaderCircle aria-hidden="true" className={styles.spinIcon} /> Verifica sul server i dettagli curatorali in tutti gli stati…</p>
            ) : null}
            {removalDialog.status === 'error' ? (
              <div className={styles.removalError} role="alert">
                <p>{removalDialog.error || 'Verifica non riuscita. La rimozione è bloccata.'}</p>
                <button type="button" className={styles.secondaryAction} disabled={removalBusy} onClick={() => void verifyArtworkRemoval(removalDialog.artwork)}>Verifica di nuovo</button>
              </div>
            ) : null}
            {removalDialog.status === 'ready' ? (
              <>
                <p className={styles.removalCount}>
                  Il server ha trovato <strong>{removalDialog.detailCount}</strong> {removalDialog.detailCount === 1 ? 'approfondimento curatoriale' : 'approfondimenti curatorali'} associati all’ID <code>{removalDialog.artwork.id}</code>. Il conteggio comprende bozze, revisioni, pubblicati e rifiutati.
                </p>
                {removalBlockReason ? <p className={styles.removalWarning} role="status">{removalBlockReason}</p> : null}

                <section className={styles.removalChoice} aria-labelledby="seasonal-removal-preserve-title">
                  <div>
                    <h4 id="seasonal-removal-preserve-title">Rimuovi conservando i dati</h4>
                    <p>Rimuove l’opera e i suoi riferimenti dalla bozza del catalogo. Gli approfondimenti restano recuperabili nell’Archivio curatoriale; i file WebP restano nello Storage. La rimozione diventa effettiva dopo «Pubblica modifiche».</p>
                  </div>
                  <button type="button" className={styles.secondaryAction} disabled={!removalCanProceed} onClick={removeArtworkConservatively}>
                    <Trash2 aria-hidden="true" /> Rimuovi e conserva i dati
                  </button>
                </section>

                <section className={styles.removalChoiceDanger} aria-labelledby="seasonal-removal-delete-title">
                  <div>
                    <h4 id="seasonal-removal-delete-title">Rimuovi opera e dati curatorali</h4>
                    <p>Operazione irreversibile senza un backup. Elimina tutti i record curatorali con questo ID in un’unica transazione. I file WebP nello Storage non vengono cancellati.</p>
                  </div>
                  <button type="button" className={styles.secondaryAction} disabled={backupBusy || loading} onClick={() => void downloadSeasonalBackup()}>
                    <Download aria-hidden="true" />
                    {backupBusy ? 'Esportazione…' : removalDialog.backupExported ? 'Backup esportato · esporta di nuovo' : 'Esporta backup completo'}
                  </button>
                  {removalDialog.backupExported ? <p className={styles.validationOkay} role="status">Backup completo scaricato e verificato.</p> : null}
                  <label className={styles.removalConfirmation}>
                    <span>Per confermare, digita <strong>ELIMINA</strong>.</span>
                    <input value={removalPhrase} onChange={(event) => setRemovalPhrase(event.target.value)} autoComplete="off" spellCheck={false} disabled={removalBusy} />
                  </label>
                  <button type="button" className={styles.dangerConfirmButton} disabled={!removalCanProceed || removalPhrase !== 'ELIMINA'} onClick={() => void removeArtworkAndCuratorialDetails()}>
                    {removalBusy ? <><LoaderCircle aria-hidden="true" className={styles.spinIcon} /> Rimozione atomica…</> : <><Trash2 aria-hidden="true" /> Rimuovi opera e dati curatorali</>}
                  </button>
                </section>
                {removalDialog.error ? <p className={styles.removalError} role="alert">{removalDialog.error}</p> : null}
              </>
            ) : null}

            <footer className={styles.removalFooter}>
              <span>{removalBusy ? 'Attendi il completamento della transazione…' : 'Puoi annullare senza modificare i dati.'}</span>
              <button type="button" className={styles.textButton} disabled={removalBusy} onClick={cancelArtworkRemoval}>Annulla</button>
            </footer>
          </section>
        </div>
      ) : null}

      {previewDialog && selectedArtwork ? (
        <div className={`${styles.modalBackdrop} ${styles.previewModalBackdrop}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewDialog(null); }}>
          <section className={`${styles.modal} ${styles.previewModal} ${previewDialog === 'cartolina' ? styles.postcardModal : ''}`} role="dialog" aria-modal="true" aria-labelledby="seasonal-preview-title">
            <header className={styles.modalHeader}>
              <div>
                <span className={styles.eyebrow}>OPERA SELEZIONATA · PREVIEW</span>
                <h3 id="seasonal-preview-title">{previewDialog === 'tavola' ? 'Anteprima Tavola' : previewDialog === 'museo' ? 'Anteprima Museo' : previewDialog === 'cartolina' ? 'Anteprima Cartolina' : 'Anteprima Biglietto'}</h3>
                <p>{selectedArtwork.title} · {selectedArtwork.artist} · {selectedArtwork.year || 'anno non indicato'}</p>
              </div>
              <button type="button" className={styles.modalClose} aria-label="Chiudi anteprima" onClick={() => setPreviewDialog(null)}><X aria-hidden="true" /></button>
            </header>

            <nav className={styles.previewModeTabs} aria-label="Modalità di anteprima">
              <button type="button" className={previewDialog === 'tavola' ? styles.previewModeActive : styles.previewMode} onClick={() => openPreview('tavola')}><Eye aria-hidden="true" /> Tavola</button>
              <button type="button" className={previewDialog === 'museo' ? styles.previewModeActive : styles.previewMode} onClick={() => openPreview('museo')}><Landmark aria-hidden="true" /> Museo</button>
              <button type="button" className={previewDialog === 'cartolina' ? styles.previewModeActive : styles.previewMode} onClick={() => openPreview('cartolina')}><ImageIcon aria-hidden="true" /> Cartolina</button>
              <button type="button" className={previewDialog === 'biglietto' ? styles.previewModeActive : styles.previewMode} onClick={() => openPreview('biglietto')}><CalendarRange aria-hidden="true" /> Biglietto</button>
            </nav>

            {previewDialog === 'tavola' ? (
              <div className={styles.tavolaPreviewStage}>
                <div className={styles.previewViewportMeta}>
                  <span>Viewport desktop reale</span>
                  <button type="button" className={styles.previewContentsToggle} onClick={() => setTavolaContentsHidden((hidden) => !hidden)}>
                    {tavolaContentsHidden ? 'Mostra contenuti' : 'Nascondi contenuti'}
                  </button>
                  <span>opera selezionata forzata</span>
                </div>
                <div className={styles.previewFrameViewport} ref={previewFrameViewportRef} style={{ height: `${DESKTOP_PREVIEW_HEIGHT * previewFrameScale}px` }}>
                  <iframe
                    key={`tavola-${selectedArtwork.id}`}
                    ref={homePreviewFrameRef}
                    className={styles.desktopPreviewFrame}
                    style={{ width: `${DESKTOP_PREVIEW_WIDTH}px`, height: `${DESKTOP_PREVIEW_HEIGHT}px`, transform: `scale(${previewFrameScale})` }}
                    title={`Anteprima Tavola desktop di ${selectedArtwork.title}`}
                    src={tavolaPreviewQuery}
                    onLoad={postSelectedPreviewArtwork}
                  />
                </div>
              </div>
            ) : previewDialog === 'museo' ? (
              <div className={styles.tavolaPreviewStage}>
                <div className={styles.previewViewportMeta}><span>Stanza Museale reale</span><span>quadro, luce e targhetta · opera selezionata forzata</span></div>
                <div className={styles.previewFrameViewport} ref={previewFrameViewportRef} style={{ height: `${DESKTOP_PREVIEW_HEIGHT * previewFrameScale}px` }}>
                  <iframe
                    key={`museo-${selectedArtwork.id}`}
                    ref={homePreviewFrameRef}
                    className={styles.desktopPreviewFrame}
                    style={{ width: `${DESKTOP_PREVIEW_WIDTH}px`, height: `${DESKTOP_PREVIEW_HEIGHT}px`, transform: `scale(${previewFrameScale})` }}
                    title={`Anteprima Museo di ${selectedArtwork.title}`}
                    src={museumPreviewQuery}
                    onLoad={postSelectedPreviewArtwork}
                  />
                </div>
              </div>
            ) : previewDialog === 'cartolina' ? (
              <div className={styles.tavolaPreviewStage}>
                <div className={styles.previewViewportMeta}><span>Cartolina reale</span><span>opera selezionata forzata</span></div>
                <div className={styles.previewFrameViewport} ref={previewFrameViewportRef} style={{ height: `${DESKTOP_PREVIEW_HEIGHT * previewFrameScale}px` }}>
                  <iframe
                    key={`cartolina-${selectedArtwork.id}`}
                    ref={homePreviewFrameRef}
                    className={styles.desktopPreviewFrame}
                    style={{ width: `${DESKTOP_PREVIEW_WIDTH}px`, height: `${DESKTOP_PREVIEW_HEIGHT}px`, transform: `scale(${previewFrameScale})` }}
                    title={`Anteprima Cartolina di ${selectedArtwork.title}`}
                    src={postcardPreviewQuery}
                    onLoad={postSelectedPreviewArtwork}
                  />
                </div>
              </div>
            ) : (
              <div className={styles.tavolaPreviewStage}>
                <div className={styles.previewViewportMeta}><span>Biglietto reale</span><span>opera selezionata forzata</span></div>
                <div className={styles.previewFrameViewport} ref={previewFrameViewportRef} style={{ height: `${DESKTOP_PREVIEW_HEIGHT * previewFrameScale}px` }}>
                  <iframe
                    key={`biglietto-${selectedArtwork.id}`}
                    ref={homePreviewFrameRef}
                    className={styles.desktopPreviewFrame}
                    style={{ width: `${DESKTOP_PREVIEW_WIDTH}px`, height: `${DESKTOP_PREVIEW_HEIGHT}px`, transform: `scale(${previewFrameScale})` }}
                    title={`Anteprima Biglietto di ${selectedArtwork.title}`}
                    src={ticketPreviewQuery}
                    onLoad={postSelectedPreviewArtwork}
                  />
                </div>
              </div>
            )}

            <footer className={styles.previewModalFooter}>
              <p>L’anteprima mostra temporaneamente questa opera, indipendentemente dalla data e dal periodo della rotazione.</p>
              <div>
                {previewDialog === 'tavola' ? <a className={styles.openPreviewLink} href={tavolaPreviewQuery} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Apri in una scheda</a> : previewDialog === 'museo' ? <a className={styles.openPreviewLink} href={museumPreviewQuery} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Apri in una scheda</a> : previewDialog === 'cartolina' ? <a className={styles.openPreviewLink} href={postcardPreviewQuery} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Apri in una scheda</a> : <a className={styles.openPreviewLink} href={ticketPreviewQuery} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" /> Apri in una scheda</a>}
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
                  <span>File WebP *</span>
                  <input required type="file" accept="image/webp,.webp" onChange={(event) => setNewArtworkDraft((current) => ({ ...current, file: event.target.files?.[0] ?? null }))} />
                  <small>WebP · Max 4 MB · larghezza consigliata: 3200–3840 px · ideale: 3840 px · minimo consigliato: 2400 px</small>
                  <small aria-live="polite">
                    {newArtworkDraft.file
                      ? `${newArtworkFileInfo ? `${newArtworkFileInfo.width} × ${newArtworkFileInfo.height} px · ` : ''}${(newArtworkDraft.file.size / 1024 / 1024).toFixed(2)} MB${newArtworkFileInfo && newArtworkFileInfo.width < 2400 ? ' · Risoluzione inferiore a quella consigliata per Tavola desktop/Retina.' : ''}`
                      : 'Il server verificherà formato, integrità, dimensioni e animazione.'}
                  </small>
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
