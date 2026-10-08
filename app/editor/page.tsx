'use client';

import { Fragment, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent, useEffect, useRef, useState } from 'react';
import { ExternalLink, ImagePlus, RotateCcw, Save, Sparkles, Upload } from 'lucide-react';
import type { DailyTraceCandidate, DatiTaccuino, ReadingMedia } from '@/lib/types';
import type { EditorialContentOverrides } from '@/lib/editorial-content';
import { applyEditorialContentOverrides, sanitizeEditorialContentOverrides } from '@/lib/editorial-content';
import { createClient as createSupabaseBrowserClient } from '@/lib/supabase/client';
import { resolveLocalAuthorArtwork } from '@/lib/local-author-artwork';
import type { GenerationMode } from '@/lib/generation-control';
import { sanitizeDailyTrace, sanitizeManualDayContent, type ManualDayContent } from '@/lib/manual-day';
import type { EditorialSaintDraft } from '@/lib/editorial-saint-draft';
import { activateEditorialDossier } from '@/lib/editorial-dossier';
import { normalizeEditorialQuoteText } from '@/lib/editorial-quote-text';
import { EditorialDossierPanel } from './components/EditorialDossierPanel';
import { EditorContentPanel, type EditorContentChange } from './components/EditorContentPanel';
import { EditorPanelHeader, EditorShell, type EditorArea } from './components/EditorShell';
import { EditorDayNavigation, useEditorDayIndex } from './components/EditorDayNavigation';
import SeasonalArtworkEditor from './components/SeasonalArtworkEditor';
import MusicMomentsEditor from './components/MusicMomentsEditor';
import ArchivePortraitPositionEditor from './components/ArchivePortraitPositionEditor';
import { ShareRevealEditor } from './components/ShareRevealEditor';
import { QuotePortraitEditor } from './components/QuotePortraitEditor';
import { createHomeSharePayload } from '@/lib/share/home';
import { sanitizeQuotePortraitConfig, type QuotePortraitConfig } from '@/lib/share/quote-portrait';
import { createSaintSharePayload } from '@/lib/share/saint';
import { createPoemSharePayload } from '@/lib/share/poem';
import type { SaintArtwork } from '@/lib/saint-artwork';
import { sanitizeEditorialShareReveals, type EditorialShareReveals, type ShareRevealConfig } from '@/lib/share/reveal';
import { getEditorialShareCardStyleConfig, sanitizeEditorialShareStyles, type EditorialShareStyles } from '@/lib/share/card-style';
import { POET_IMAGE_TYPES, readEditorialImageFile } from '@/lib/editorial-image-upload';
import type { ArchivePortraitPosition } from '@/lib/archive-portrait-position';
import workspaceStyles from './editorWorkspace.module.css';
import { EDITORIAL_MEDIA_FIELDS } from '@/lib/editorial-order';
import type { EditorialQualityContext } from '@/lib/editorial-quality';
import type { EditorialQualityHistory } from '@/lib/editorial-quality-history';
import {
  clearEditorialMediaOverrides,
  DEFAULT_EDITORIAL_MEDIA_CROP,
  getEditorialMediaCropImageStyle,
  getEditorialAuthorImage,
  getEditorialPoemMedia,
  getEditorialAuthorManualSource,
  getEditorialAuthorSource,
  getEditorialMediaDocument,
  hasEditorialAuthorArtwork,
  normalizeEditorialMediaAttribution,
  normalizeEditorialMediaValue,
  replaceEditorialAuthorSource,
  sanitizeEditorialMediaCrops,
  sanitizeEditorialMediaOverrides,
  saveEditorialMediaDocument,
  type EditorialMediaCrop,
  type EditorialMediaCropId,
  type EditorialMediaCrops,
  type EditorialMediaAttributionId,
  type EditorialMediaOverrides,
  type EditorialMediaFieldId,
} from '@/lib/editorial-media';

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

function snapshotKey(date: string) {
  return `taccuino-editor-snapshot-${date}`;
}

const EDITORIAL_MEDIA_REQUEST_TIMEOUT_MS = 25 * 1_000;

type EditorPreviewData = DatiTaccuino & {
  keyword_arte_en?: string | null;
  editorial_media?: unknown;
  editorial_media_crops?: unknown;
  editorial_content?: unknown;
};

const MEDIA_FIELDS = EDITORIAL_MEDIA_FIELDS;
const SAINT_ARTWORK_ATTRIBUTION_FIELDS = [
  { key: 'santi_artwork_author', label: 'Autore / attribuzione' },
  { key: 'santi_artwork_title', label: 'Titolo dell’opera' },
  { key: 'santi_artwork_source', label: 'Collocazione / fonte' },
] as const;
const POET_ARTWORK_ATTRIBUTION_FIELDS = [
  { key: 'poesia_artwork_author', label: 'Autore / attribuzione' },
  { key: 'poesia_artwork_title', label: 'Titolo dell’immagine' },
  { key: 'poesia_artwork_source', label: 'Collocazione / fonte' },
] as const;

function mediaSearchQuery(id: EditorialMediaFieldId, preview: EditorPreviewData | null, author: string, date: string) {
  const currentAuthor = preview?.autore_giorno?.trim() || author.trim() || 'figura del giorno';

  switch (id) {
    case 'autore':
      return `${currentAuthor} ritratto`;
    case 'santi':
      return `${preview?.santi?.[0]?.nome?.trim() || 'santo del giorno'} immagine`;
    case 'poesia':
      return `${preview?.poesia?.autore?.trim() || 'poeta'} ritratto`;
    case 'opera':
      return `${preview?.keyword_arte_en?.trim() || 'artwork museum'} painting`;
    case 'musica':
      return `${preview?.musica?.brano?.trim() || 'album'} ${preview?.musica?.autore?.trim() || ''} cover`.trim();
    case 'apod':
      return `astronomy ${date} NASA`;
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function isRecordValue(value: unknown): value is Record<string, string> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function MediaCropEditor({
  src,
  crop,
  onChange,
  onReset,
  title,
  ariaLabel,
  imageAlt,
  zoomLabel,
}: {
  src: string;
  crop: EditorialMediaCrop;
  onChange: (crop: EditorialMediaCrop) => void;
  onReset: () => void;
  title?: string;
  ariaLabel: string;
  imageAlt: string;
  zoomLabel: string;
}) {
  const dragRef = useRef<{ startX: number; startY: number; cropX: number; cropY: number } | null>(null);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startY: event.clientY, cropX: crop.x, cropY: crop.y };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const deltaX = ((event.clientX - drag.startX) / Math.max(1, bounds.width)) * 100;
    const deltaY = ((event.clientY - drag.startY) / Math.max(1, bounds.height)) * 100;
    onChange({
      x: clamp(drag.cropX - deltaX, 0, 100),
      y: clamp(drag.cropY - deltaY, 0, 100),
      zoom: crop.zoom,
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    onChange({ ...crop, zoom: clamp(crop.zoom + (event.deltaY < 0 ? 0.05 : -0.05), 1, 3) });
  }

  return (
    <div className="editor-author-crop">
      {title ? <strong className="editor-author-crop-title">{title}</strong> : null}
      <div
        className="editor-author-crop-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        role="application"
        aria-label={ariaLabel}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- crop preview accepts author-supplied remote URLs and local data URLs */}
        <img
          src={src}
          alt={imageAlt}
          draggable={false}
          style={getEditorialMediaCropImageStyle(crop)}
        />
        <span className="editor-author-crop-guides" aria-hidden="true" />
      </div>
      <div className="editor-author-crop-controls">
        <label>
          <span>Zoom <strong>{crop.zoom.toFixed(2)}×</strong></span>
          <input
            type="range"
            min="1"
            max="3"
            step="0.05"
            value={crop.zoom}
            aria-label={zoomLabel}
            onChange={(event) => onChange({ ...crop, zoom: Number(event.target.value) })}
          />
        </label>
        <button type="button" onClick={onReset}>Ripristina inquadratura</button>
      </div>
      <p className="editor-author-crop-hint">Trascina la foto per scegliere il punto da mettere in evidenza. Puoi anche usare la rotellina sul computer.</p>
    </div>
  );
}

function TableCropField({
  label,
  hint,
  src,
  crop,
  onChange,
  onReset,
  ariaLabel,
  imageAlt,
  zoomLabel,
}: {
  label: string;
  hint: string;
  src: string;
  crop: EditorialMediaCrop;
  onChange: (crop: EditorialMediaCrop) => void;
  onReset: () => void;
  ariaLabel: string;
  imageAlt: string;
  zoomLabel: string;
}) {
  return (
    <fieldset className="editor-media-field editor-table-crop-field">
      <div className="editor-media-field-heading">
        <legend>{label}</legend>
      </div>
      <p className="editor-media-hint">{hint}</p>
      <MediaCropEditor
        src={src}
        crop={crop}
        onChange={onChange}
        onReset={onReset}
        title="Inquadratura dedicata alla tavola"
        ariaLabel={ariaLabel}
        imageAlt={imageAlt}
        zoomLabel={zoomLabel}
      />
    </fieldset>
  );
}

export default function EditorPage() {
  const [date, setDate] = useState(todayInRome);
  const [author, setAuthor] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [previewData, setPreviewData] = useState<EditorPreviewData | null>(null);
  const [qualityContext, setQualityContext] = useState<EditorialQualityContext>({ date: '', historyStatus: 'loading' });
  const [previewLoading, setPreviewLoading] = useState(false);
  const [mediaOverrides, setMediaOverrides] = useState<EditorialMediaOverrides>({});
  const [mediaCrops, setMediaCrops] = useState<EditorialMediaCrops>({});
  const [shareReveals, setShareReveals] = useState<EditorialShareReveals>({});
  const [publishedShareReveals, setPublishedShareReveals] = useState<EditorialShareReveals>({});
  const [shareStyles, setShareStyles] = useState<EditorialShareStyles>({});
  const [quotePortrait, setQuotePortrait] = useState<QuotePortraitConfig>({});
  const [saintImageSource, setSaintImageSource] = useState('');
  const [saintPreviewArtwork, setSaintPreviewArtwork] = useState<(SaintArtwork & { saintName: string }) | null>(null);
  const [poetPreviewMedia, setPoetPreviewMedia] = useState<{ media: ReadingMedia; poetName: string } | null>(null);
  const [mediaStatus, setMediaStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [mediaMessage, setMediaMessage] = useState('');
  const [artworkLoading, setArtworkLoading] = useState(false);
  const [contentOverrides, setContentOverrides] = useState<EditorialContentOverrides>({});
  const [automaticSaintDraft, setAutomaticSaintDraft] = useState<EditorialSaintDraft | null>(null);
  const [contentStatus, setContentStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [contentMessage, setContentMessage] = useState('');
  const [maintenanceEnabled, setMaintenanceEnabled] = useState<boolean | null>(null);
  const [maintenanceStatus, setMaintenanceStatus] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [activeArea, setActiveArea] = useState<EditorArea>('day');
  const dayIndex = useEditorDayIndex(activeArea === 'day');
  const [dayExists, setDayExists] = useState(false);
  const [generationMode, setGenerationMode] = useState<GenerationMode>('automatic');
  const [generationAutomationEnabled, setGenerationAutomationEnabled] = useState<boolean | null>(null);
  const [generationControlStatus, setGenerationControlStatus] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [generationControlMessage, setGenerationControlMessage] = useState('');
  const [manualDraft, setManualDraft] = useState<ManualDayContent>(() => sanitizeManualDayContent({}));
  const [dossierTheme, setDossierTheme] = useState({ date: '', theme: '' });
  const [pendingDailyTrace, setPendingDailyTrace] = useState<ManualDayContent['traccia_giorno'] | null>(null);
  const [manualSavedSignature, setManualSavedSignature] = useState(() => JSON.stringify(sanitizeManualDayContent({})));
  const [manualSaveStatus, setManualSaveStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [manualSaveMessage, setManualSaveMessage] = useState('');
  const [automaticContentDirty, setAutomaticContentDirty] = useState(false);
  const previewSaintName = previewData?.santi?.[0]?.nome?.trim() ?? '';
  const previewPoetName = (generationMode === 'manual' ? manualDraft.poesia.autore
    : contentOverrides.poesia?.autore ?? previewData?.poesia?.autore)?.trim() ?? '';
  const poetImageSource = getEditorialPoemMedia(mediaOverrides,
    poetPreviewMedia?.poetName === previewPoetName ? poetPreviewMedia.media : null)?.imageUrl ?? '';

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    let cancelled = false;
    fetch(`/api/editor/editorial-quality-context?data=${encodeURIComponent(date)}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Storico editoriale non disponibile.');
        return response.json() as Promise<EditorialQualityHistory>;
      })
      .then((result) => {
        if (result.date !== date) throw new Error('La data dello storico non coincide.');
        if (!cancelled) setQualityContext({ ...result, historyStatus: 'available', musicHistoryStatus: 'available' });
      })
      .catch(() => {
        if (!cancelled) setQualityContext({ date, historyStatus: 'unavailable', musicHistoryStatus: 'unavailable' });
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { cancelled = true; window.clearTimeout(timeout); controller.abort(); };
  }, [date]);

  useEffect(() => {
    // Remove the legacy secret that older editor versions stored in localStorage.
    window.localStorage.removeItem('taccuino-editor-secret');
  }, []);

  useEffect(() => {
    let cancelled = false;
    const dataIso = date.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- selected date controls remote editor state
      setDayExists(false);
      setGenerationMode('automatic');
      setGenerationControlStatus('error');
      return () => {
        cancelled = true;
      };
    }

    setGenerationControlStatus('loading');
    setGenerationControlMessage('');
    setAutomaticContentDirty(false);
    setPendingDailyTrace(null);

    fetch(`/api/editor/generation-control?data=${encodeURIComponent(dataIso)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error(await response.text() || 'Impossibile leggere lo stato della giornata.');
        return response.json() as Promise<{
          generation_automation_enabled?: unknown;
          day_exists?: unknown;
          generation_mode?: unknown;
        }>;
      })
      .then(async (control) => {
        if (cancelled) return;
        const exists = control.day_exists === true;
        const mode: GenerationMode = control.generation_mode === 'manual' ? 'manual' : 'automatic';
        setDayExists(exists);
        setGenerationMode(mode);
        setGenerationAutomationEnabled(control.generation_automation_enabled !== false);

        if (exists && mode === 'manual') {
          const response = await fetch(`/api/editor/manual-day?data=${encodeURIComponent(dataIso)}`, { cache: 'no-store' });
          if (!response.ok) throw new Error(await response.text() || 'Impossibile leggere la giornata manuale.');
          const result = await response.json() as { content?: unknown };
          if (cancelled) return;
          const content = sanitizeManualDayContent(result.content);
          setManualDraft(content);
          setManualSavedSignature(JSON.stringify(content));
        }

        if (!cancelled) setGenerationControlStatus('ready');
      })
      .catch((error) => {
        if (!cancelled) {
          setGenerationControlStatus('error');
          setGenerationControlMessage(error instanceof Error ? error.message : 'Impossibile leggere lo stato della giornata.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [date]);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/site-status', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Impossibile leggere lo stato del sito.');
        return response.json() as Promise<{ maintenance_enabled?: unknown }>;
      })
      .then((result) => {
        if (!cancelled) {
          setMaintenanceEnabled(result.maintenance_enabled === true);
          setMaintenanceStatus('ready');
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setMaintenanceStatus('error');
          setMaintenanceMessage(error instanceof Error ? error.message : 'Impossibile leggere lo stato del sito.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // Snapshot availability is an external localStorage value keyed by the selected date.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHasSnapshot(Boolean(window.localStorage.getItem(snapshotKey(date))));
  }, [date]);

  useEffect(() => {
    let cancelled = false;

    if (!previewSaintName) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSaintImageSource('');
      setSaintPreviewArtwork(null);
      return () => {
        cancelled = true;
      };
    }

    setSaintImageSource('');
    setSaintPreviewArtwork(null);
    fetch(`/api/santo-immagine?nome=${encodeURIComponent(previewSaintName)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 204 || !response.ok) return null;
        return response.json() as Promise<SaintArtwork>;
      })
      .then((result) => {
        if (!cancelled) {
          setSaintImageSource(normalizeEditorialMediaValue(result?.imageUrl));
          setSaintPreviewArtwork(result ? { ...result, saintName: previewSaintName } : null);
        }
      })
      .catch(() => {
        if (!cancelled) { setSaintImageSource(''); setSaintPreviewArtwork(null); }
      });

    return () => {
      cancelled = true;
    };
  }, [previewSaintName]);

  useEffect(() => {
    let cancelled = false;

    if (!previewPoetName) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPoetPreviewMedia(null);
      return () => {
        cancelled = true;
      };
    }

    setPoetPreviewMedia(null);
    fetch(`/api/reading-media?autore=${encodeURIComponent(previewPoetName)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ poesia?: ReadingMedia | null }>;
      })
      .then((result) => {
        if (!cancelled) setPoetPreviewMedia(result?.poesia?.imageUrl ? { media: result.poesia, poetName: previewPoetName } : null);
      })
      .catch(() => {
        if (!cancelled) setPoetPreviewMedia(null);
      });

    return () => {
      cancelled = true;
    };
  }, [previewPoetName]);

  useEffect(() => {
    // Manual media is an external localStorage value keyed by the selected date.
    const localDocument = getEditorialMediaDocument(date);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMediaOverrides(localDocument.overrides);
    setMediaCrops(localDocument.crops);
    setShareReveals(localDocument.shareReveals ?? {});
    setPublishedShareReveals(localDocument.shareReveals ?? {});
    setShareStyles(localDocument.shareStyles ?? {});
    setQuotePortrait(localDocument.quotePortrait ?? {});
    setArtworkLoading(false);
    setContentOverrides({});
    setAutomaticSaintDraft(null);
    setMediaStatus('idle');
    setMediaMessage('');
    setContentStatus('idle');
    setContentMessage('');
  }, [date]);

  useEffect(() => {
    let cancelled = false;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      // Clear stale preview content while the date input is temporarily incomplete.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPreviewData(null);
      setPreviewLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setPreviewLoading(true);
    fetch(`/api/oggi?data=${encodeURIComponent(date.trim())}`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<EditorPreviewData> : null)
      .then((nextPreview) => {
        if (!cancelled) {
          setPreviewData(nextPreview);
          if (nextPreview) {
            const remoteOverrides = sanitizeEditorialMediaOverrides(nextPreview.editorial_media);
            const remoteCrops = sanitizeEditorialMediaCrops(nextPreview.editorial_media_crops);
            const remoteReveals = sanitizeEditorialShareReveals(nextPreview.editorial_share_reveals);
            const remoteStyles = sanitizeEditorialShareStyles(nextPreview.editorial_share_styles);
            const remotePortrait = sanitizeQuotePortraitConfig(nextPreview.editorial_quote_portrait);
            const localDocument = getEditorialMediaDocument(date.trim());
            const hasRemoteMedia = Object.keys(remoteOverrides).length > 0 || Object.keys(remoteCrops).length > 0 || Object.keys(remoteReveals).length > 0 || Object.keys(remoteStyles).length > 0 || Object.keys(remotePortrait).length > 0;
            setMediaOverrides(hasRemoteMedia ? remoteOverrides : localDocument.overrides);
            setMediaCrops(hasRemoteMedia ? remoteCrops : localDocument.crops);
            setShareReveals(hasRemoteMedia ? remoteReveals : localDocument.shareReveals ?? {});
            setPublishedShareReveals(hasRemoteMedia ? remoteReveals : localDocument.shareReveals ?? {});
            setShareStyles(hasRemoteMedia ? remoteStyles : localDocument.shareStyles ?? {});
            setQuotePortrait(hasRemoteMedia ? remotePortrait : localDocument.quotePortrait ?? {});
            setContentOverrides(sanitizeEditorialContentOverrides(nextPreview.editorial_content));
            setAutomaticSaintDraft(null);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setPreviewData(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [date]);

  async function fetchCurrentDay() {
    const response = await fetch(`/api/oggi?data=${encodeURIComponent(date.trim())}`, { cache: 'no-store' });
    if (!response.ok) return null;
    return response.json();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('loading');
    setMessage('Salvo una copia locale e poi rigenero il giorno…');

    try {
      if (!date.trim()) throw new Error('Inserisci una data.');

      const currentDay = await fetchCurrentDay();
      if (currentDay) {
        window.localStorage.setItem(snapshotKey(date.trim()), JSON.stringify({
          savedAt: new Date().toISOString(),
          data: currentDay,
        }));
        setHasSnapshot(true);
      }

      const params = new URLSearchParams({ data: date.trim() });
      if (author.trim()) params.set('autore', author.trim());
      if (notes.trim()) params.set('note', notes.trim());

      const response = await fetch(`/api/generate?${params.toString()}`, {
        method: 'POST',
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      setStatus('success');
      setMessage(`Giorno ${date} rigenerato. Ora puoi aprire la home con ?data=${date}.`);
      setDayExists(true);
      setGenerationMode('automatic');
      const refreshedPreview = await refreshEditorPreview();
      if (refreshedPreview) setPreviewData(refreshedPreview);
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Rigenerazione non riuscita.');
    }
  }

  async function handleRestore() {
    setStatus('loading');
    setMessage('Ripristino la copia locale salvata prima della rigenerazione…');

    try {
      const rawSnapshot = window.localStorage.getItem(snapshotKey(date.trim()));
      if (!rawSnapshot) throw new Error('Non c’è una copia locale da ripristinare per questa data.');
      const snapshot = JSON.parse(rawSnapshot) as { data?: Record<string, unknown> };
      if (!snapshot.data) throw new Error('La copia locale non è valida.');

      const response = await fetch('/api/editor/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), contenuto: snapshot.data }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      setStatus('success');
      setMessage(`Ripristinata la versione precedente del ${date}.`);
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Ripristino non riuscito.');
    }
  }

  function updateMediaOverride(section: EditorialMediaFieldId, value: string) {
    setMediaOverrides((current) => section === 'autore'
      ? replaceEditorialAuthorSource(current, value)
      : { ...current, [section]: value });
    if (section === 'autore' || section === 'santi' || section === 'poesia') {
      setMediaCrops((current) => {
        const next = { ...current };
        if (section === 'autore') {
          delete next.autore;
          delete next.tavola_autore;
        } else if (section === 'santi') {
          delete next.tavola_santi;
        } else {
          delete next.tavola_poesia;
        }
        return next;
      });
    }
    setMediaStatus('idle');
    setMediaMessage('');
  }

  function updateSaintArtworkAttribution(field: EditorialMediaAttributionId, value: string) {
    setMediaOverrides((current) => ({ ...current, [field]: value }));
    setMediaStatus('idle');
    setMediaMessage('');
  }

  function updateAuthorCrop(crop: EditorialMediaCrop) {
    updateMediaCrop('autore', crop);
  }

  function updateMediaCrop(cropId: Exclude<EditorialMediaCropId, 'autore_archivio'>, crop: EditorialMediaCrop) {
    setMediaCrops((current) => ({ ...current, [cropId]: crop }));
    setMediaStatus('idle');
    setMediaMessage('');
  }

  function updateArchivePosition(position: ArchivePortraitPosition) {
    setMediaCrops((current) => ({ ...current, autore_archivio: position }));
    setMediaStatus('idle');
    setMediaMessage('');
  }

  function resetMediaCrop(cropId: Exclude<EditorialMediaCropId, 'autore_archivio'>) {
    updateMediaCrop(cropId, DEFAULT_EDITORIAL_MEDIA_CROP);
  }

  function updateAuthorDescription(value: string) {
    setContentOverrides((current) => ({ ...current, breve_descrizione: value }));
    setContentStatus('idle');
    setContentMessage('');
    setAutomaticContentDirty(true);
  }

  function updateContentOverride(section: Exclude<keyof EditorialContentOverrides, 'avvenimenti' | 'breve_descrizione'>, field: string, value: string) {
    const normalizedValue = section === 'citazione' && field === 'testo'
      ? normalizeEditorialQuoteText(value)
      : value;
    setContentOverrides((current) => {
      const next = { ...current } as Record<string, unknown>;
      const group = isRecordValue(next[section]) ? { ...(next[section] as Record<string, string>) } : {};
      group[field] = normalizedValue;
      next[section] = group;
      return next as EditorialContentOverrides;
    });
    setContentStatus('idle');
    setContentMessage('');
    setAutomaticContentDirty(true);
  }

  async function handleMediaFileChange(section: EditorialMediaFieldId, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const dataUrl = await readEditorialImageFile(file, section === 'poesia' ? POET_IMAGE_TYPES : undefined);
      updateMediaOverride(section, dataUrl);
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Impossibile usare questa immagine.');
    }
  }

  async function persistMediaDocument(nextOverrides: EditorialMediaOverrides, nextCrops: EditorialMediaCrops, publishShare = false) {
    const overrides = sanitizeEditorialMediaOverrides(nextOverrides);
    const crops = sanitizeEditorialMediaCrops(nextCrops);
    const reveals = sanitizeEditorialShareReveals(shareReveals);
    const styles = sanitizeEditorialShareStyles({ saint: saintStyleConfig, poem: poemStyleConfig });
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), EDITORIAL_MEDIA_REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch('/api/editorial-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), overrides, crops,
          ...(publishShare ? { shareReveals: reveals, shareStyles: styles, quotePortrait: sanitizeQuotePortraitConfig(quotePortrait) } : {}) }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      const result = await response.json() as { overrides?: unknown; crops?: unknown; shareReveals?: unknown; shareStyles?: unknown; quotePortrait?: unknown };
      const savedOverrides = sanitizeEditorialMediaOverrides(result.overrides ?? overrides);
      const savedCrops = sanitizeEditorialMediaCrops(result.crops ?? crops);
      const savedReveals = sanitizeEditorialShareReveals(result.shareReveals ?? previewData?.editorial_share_reveals);
      const savedStyles = sanitizeEditorialShareStyles(result.shareStyles ?? previewData?.editorial_share_styles);
      const savedPortrait = sanitizeQuotePortraitConfig(result.quotePortrait ?? previewData?.editorial_quote_portrait);
      saveEditorialMediaDocument(date.trim(), { overrides: savedOverrides, crops: savedCrops, shareReveals: savedReveals, shareStyles: savedStyles, quotePortrait: savedPortrait });
      setMediaOverrides(savedOverrides);
      setMediaCrops(savedCrops);
      if (publishShare) { setShareReveals(savedReveals); setShareStyles(savedStyles); setQuotePortrait(savedPortrait); }
      setPublishedShareReveals(savedReveals);
      return { savedOverrides, savedCrops };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new Error('Il salvataggio delle immagini non ha risposto entro 25 secondi.');
      }
      if (error instanceof TypeError) {
        throw new Error('Il salvataggio delle immagini non è raggiungibile. Controlla la connessione e riprova.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async function handleActivateAuthorArtwork() {
    const dataIso = date.trim();
    const currentAuthor = previewData?.autore_giorno?.trim() ?? '';
    const rawManualSource = mediaOverrides.autore_source?.trim() ?? '';
    const manualSource = getEditorialAuthorManualSource(mediaOverrides);
    const sourcePhoto = getEditorialAuthorSource(mediaOverrides, previewData?.foto_autore_url);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
      setMediaStatus('error');
      setMediaMessage('Inserisci una data valida prima di attivare il disegno.');
      return;
    }

    if (rawManualSource && !normalizeEditorialMediaValue(rawManualSource)) {
      setMediaStatus('error');
      setMediaMessage('La foto sorgente non è valida. Usa un URL https diretto oppure carica il file.');
      return;
    }

    if (!currentAuthor || !sourcePhoto) {
      setMediaStatus('error');
      setMediaMessage('Per questa data non è ancora disponibile una foto verificata della figura.');
      return;
    }

    setArtworkLoading(true);
    setMediaStatus('loading');
    setMediaMessage(`Cerco il disegno già pronto di ${currentAuthor}…`);
    const expectedArtwork = { dataIso, authorName: currentAuthor, sourceUrl: sourcePhoto };

    try {
      const sourceOverrides = manualSource
        ? replaceEditorialAuthorSource(mediaOverrides, manualSource)
        : { ...mediaOverrides };
      delete sourceOverrides.autore;
      const sourceCrops = { ...mediaCrops };
      delete sourceCrops.autore;
      delete sourceCrops.tavola_autore;
      await persistMediaDocument(sourceOverrides, sourceCrops);

      const artworkDataUrl = await resolveLocalAuthorArtwork(expectedArtwork, {
        onPreviewMissing: () => setMediaMessage('Nessun disegno pronto. Lo genero ora sul Mac…'),
        onGenerationStarted: (previewStatus) => setMediaMessage(previewStatus === 'stale'
          ? 'Il disegno parcheggiato appartiene a una foto precedente. Lo rigenero…'
          : 'Generazione del ritratto in corso…'),
        onGenerationInProgress: () => setMediaMessage('La generazione è già in corso. Attendo il risultato…'),
      });

      const savedArtwork = await persistMediaDocument({ ...sourceOverrides, autore: artworkDataUrl }, sourceCrops);
      if (
        savedArtwork.savedOverrides.autore !== artworkDataUrl
        || !/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/i.test(savedArtwork.savedOverrides.autore)
      ) {
        throw new Error('Il salvataggio editoriale non ha conservato il WebP generato.');
      }
      setMediaStatus('success');
      setMediaMessage(`Disegno di ${currentAuthor} attivato in WebP per il ${dataIso}.`);
    } catch (error) {
      const message = error instanceof TypeError
        ? 'Il ponte locale non è attivo. Avvia sul Mac “npm run author-artwork:bridge”.'
        : error instanceof Error
          ? error.message
          : 'Attivazione del disegno non riuscita.';
      setMediaStatus('error');
      setMediaMessage(message);
    } finally {
      setArtworkLoading(false);
    }
  }

  async function handleRestoreOriginalAuthor() {
    if (!normalizeEditorialMediaValue(mediaOverrides.autore)) {
      setMediaStatus('error');
      setMediaMessage('La foto originale è già attiva per questa data.');
      return;
    }

    if (!window.confirm(`Ripristinare la foto originale della figura per il ${date}?`)) return;

    setMediaStatus('loading');
    setMediaMessage('Ripristino la foto originale della figura…');
    const nextOverrides = { ...mediaOverrides };
    delete nextOverrides.autore;
    const nextCrops = { ...mediaCrops };
    delete nextCrops.autore;
    delete nextCrops.tavola_autore;

    try {
      await persistMediaDocument(nextOverrides, nextCrops);
      setMediaStatus('success');
      setMediaMessage(normalizeEditorialMediaValue(nextOverrides.autore_source)
        ? 'Foto manuale ripristinata. Il disegno parcheggiato resta disponibile.'
        : 'Foto automatica ripristinata. Il disegno parcheggiato resta disponibile.');
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Ripristino della foto originale non riuscito.');
    }
  }

  async function handleSaveMedia() {
    const invalidField = MEDIA_FIELDS.find(({ id }) => {
      const value = id === 'autore' ? mediaOverrides.autore_source : mediaOverrides[id];
      return Boolean(value?.trim()) && !normalizeEditorialMediaValue(value);
    });

    if (invalidField) {
      setMediaStatus('error');
      setMediaMessage(`L’immagine per “${invalidField.label}” non è un URL https valido. Usa un URL diretto oppure carica il file.`);
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      setMediaStatus('error');
      setMediaMessage('Inserisci una data valida prima di salvare le immagini.');
      return;
    }

    setMediaStatus('loading');
    setMediaMessage('Pubblico media e impostazioni della share…');

    try {
      await persistMediaDocument(mediaOverrides, mediaCrops, true);
      setMediaStatus('success');
      setMediaMessage('Media e impostazioni share pubblicati per questa data.');
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Pubblicazione delle immagini non riuscita.');
    }
  }

  async function handleClearMedia() {
    if (!window.confirm(`Rimuovere immagini manuali, inquadrature e impostazioni share del ${date}?`)) return;
    setMediaStatus('loading');
    setMediaMessage('Rimuovo le immagini dalla tavola condivisa…');

    try {
      const response = await fetch('/api/editorial-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), overrides: {}, crops: {}, shareReveals: {}, shareStyles: {}, quotePortrait: {} }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      clearEditorialMediaOverrides(date.trim());
      setMediaOverrides({});
      setMediaCrops({});
      setShareReveals({});
      setPublishedShareReveals({});
      setShareStyles({});
      setQuotePortrait({});
      setMediaStatus('success');
      setMediaMessage('Media e impostazioni share rimossi per questa data.');
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Rimozione delle immagini non riuscita.');
    }
  }

  async function refreshEditorPreview() {
    const response = await fetch(`/api/oggi?data=${encodeURIComponent(date.trim())}`, { cache: 'no-store' });
    if (!response.ok) return null;
    return response.json() as Promise<EditorPreviewData>;
  }

  async function handleSaveContent() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      setContentStatus('error');
      setContentMessage('Inserisci una data valida prima di salvare il contenuto.');
      return;
    }

    setContentStatus('loading');
    setContentMessage('Pubblico il contenuto nella tavola condivisa…');

    try {
      const overrides = sanitizeEditorialContentOverrides(contentOverrides);
      const response = await fetch('/api/editorial-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), overrides }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      const result = await response.json() as { overrides?: unknown };
      const savedOverrides = sanitizeEditorialContentOverrides(result.overrides ?? overrides);
      setContentOverrides(savedOverrides);
      setAutomaticSaintDraft(null);
      const refreshedPreview = await refreshEditorPreview();
      if (refreshedPreview) setPreviewData(refreshedPreview);
      setContentStatus('success');
      setContentMessage('Contenuto pubblicato in Supabase: ora vale per tutti i visitatori.');
      setAutomaticContentDirty(false);
    } catch (error) {
      setContentStatus('error');
      setContentMessage(error instanceof Error ? error.message : 'Pubblicazione del contenuto non riuscita.');
    }
  }

  async function handleClearContent() {
    if (!window.confirm(`Ripristinare il contenuto automatico del ${date}?`)) return;
    setContentStatus('loading');
    setContentMessage('Ripristino il contenuto automatico…');

    try {
      const response = await fetch('/api/editorial-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), overrides: {} }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      setContentOverrides({});
      const refreshedPreview = await refreshEditorPreview();
      if (refreshedPreview) setPreviewData(refreshedPreview);
      setContentStatus('success');
      setContentMessage('Contenuto automatico ripristinato per questa data.');
      setAutomaticContentDirty(false);
    } catch (error) {
      setContentStatus('error');
      setContentMessage(error instanceof Error ? error.message : 'Ripristino del contenuto non riuscito.');
    }
  }

  async function handleLogout() {
    await createSupabaseBrowserClient().auth.signOut();
    window.location.replace('/login');
  }

  async function handleMaintenanceChange() {
    if (maintenanceEnabled === null || maintenanceStatus === 'saving') return;
    const nextEnabled = !maintenanceEnabled;
    if (nextEnabled && !window.confirm('Mettere Day Atlas in modalità manutenzione?')) return;

    setMaintenanceStatus('saving');
    setMaintenanceMessage('');

    try {
      const response = await fetch('/api/site-status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maintenance_enabled: nextEnabled }),
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || 'Impossibile aggiornare lo stato del sito.');
      }
      const result = await response.json() as { maintenance_enabled?: unknown };
      setMaintenanceEnabled(result.maintenance_enabled === true);
      setMaintenanceStatus('ready');
    } catch (error) {
      setMaintenanceStatus('error');
      setMaintenanceMessage(error instanceof Error ? error.message : 'Impossibile aggiornare lo stato del sito.');
    }
  }

  async function handleCreateManualDay() {
    setGenerationControlStatus('saving');
    setGenerationControlMessage('Proteggo la giornata dal cron…');

    try {
      const response = await fetch('/api/editor/manual-day', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: date.trim() }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Impossibile creare la giornata manuale.');
      const result = await response.json() as { content?: unknown };
      const content = sanitizeManualDayContent(dayExists && previewData ? previewData : result.content);
      const contentWithSelectedTrace = pendingDailyTrace
        ? { ...content, traccia_giorno: pendingDailyTrace }
        : content;
      setManualDraft(contentWithSelectedTrace);
      setManualSavedSignature(JSON.stringify(contentWithSelectedTrace));
      setPendingDailyTrace(null);
      setDayExists(true);
      setGenerationMode('manual');
      setGenerationControlStatus('ready');
      setGenerationControlMessage('Giornata manuale protetta dal cron.');
      setActiveArea('content');
      const refreshedPreview = await refreshEditorPreview();
      if (refreshedPreview) setPreviewData(refreshedPreview);
      return true;
    } catch (error) {
      setGenerationControlStatus('error');
      setGenerationControlMessage(error instanceof Error ? error.message : 'Impossibile creare la giornata manuale.');
      return false;
    }
  }

  async function handleMakeAutomatic() {
    if (JSON.stringify(manualDraft) !== manualSavedSignature && !window.confirm('Ci sono modifiche non salvate. Rendere comunque automatica la giornata?')) return;
    setGenerationControlStatus('saving');
    setGenerationControlMessage('Rendo la giornata nuovamente automatica…');

    try {
      const response = await fetch('/api/editor/generation-control', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'day-mode', data: date.trim(), mode: 'automatic' }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Impossibile aggiornare la modalità.');
      setGenerationMode('automatic');
      setPendingDailyTrace(null);
      setGenerationControlStatus('ready');
      setGenerationControlMessage('La giornata può essere gestita nuovamente dal cron.');
    } catch (error) {
      setGenerationControlStatus('error');
      setGenerationControlMessage(error instanceof Error ? error.message : 'Impossibile aggiornare la modalità.');
    }
  }

  async function handleGenerationAutomationChange() {
    if (generationAutomationEnabled === null || generationControlStatus === 'saving') return;
    const nextEnabled = !generationAutomationEnabled;
    setGenerationControlStatus('saving');
    setGenerationControlMessage('');

    try {
      const response = await fetch('/api/editor/generation-control', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'automation', enabled: nextEnabled }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Impossibile aggiornare la generazione automatica.');
      const result = await response.json() as { generation_automation_enabled?: unknown };
      setGenerationAutomationEnabled(result.generation_automation_enabled !== false);
      setGenerationControlStatus('ready');
    } catch (error) {
      setGenerationControlStatus('error');
      setGenerationControlMessage(error instanceof Error ? error.message : 'Impossibile aggiornare la generazione automatica.');
    }
  }

  function handleEditorContentChange(change: EditorContentChange) {
    if (generationMode === 'manual') {
      const value = change.section === 'citazione' && change.field === 'testo' && typeof change.value === 'string'
        ? normalizeEditorialQuoteText(change.value)
        : change.value;
      setManualDraft((current) => {
        if (change.section === 'root') return { ...current, [change.field]: value };
        if (change.section === 'avvenimenti' || change.section === 'santi') {
          return { ...current, [change.section]: value };
        }
        return {
          ...current,
          [change.section]: {
            ...current[change.section],
            [change.field]: value,
          },
        };
      });
      setManualSaveStatus('idle');
      setManualSaveMessage('');
      return;
    }

    if (change.section === 'traccia_giorno') {
      const currentTrace = pendingDailyTrace ?? sanitizeDailyTrace(previewData?.traccia_giorno);
      setPendingDailyTrace(sanitizeDailyTrace({ ...currentTrace, [change.field]: change.value }));
      setGenerationControlMessage('Traccia caricata nel draft. Proteggi la giornata come manuale per modificarla e salvarla.');
      return;
    }

    if (change.section === 'root' && change.field === 'breve_descrizione') {
      updateAuthorDescription(change.value);
      return;
    }
    if (change.section === 'avvenimenti') {
      setContentOverrides((current) => ({ ...current, avvenimenti: change.value }));
      setAutomaticContentDirty(true);
      return;
    }
    if (change.section === 'santi') {
      setAutomaticSaintDraft(change.value);
      setContentOverrides((current) => ({ ...current, santi: change.value }));
      setAutomaticContentDirty(true);
      return;
    }
    if (change.section === 'citazione' || change.section === 'parola_giorno' || change.section === 'bibbia' || change.section === 'poesia') {
      updateContentOverride(change.section, change.field, change.value);
    }
  }

  function handleUseDailyTrace(candidate: DailyTraceCandidate) {
    const trace = sanitizeDailyTrace(candidate);
    if (generationMode === 'manual') {
      setManualDraft((current) => ({ ...current, traccia_giorno: trace }));
      setManualSaveStatus('idle');
      setManualSaveMessage('');
      return;
    }
    setPendingDailyTrace(trace);
    setGenerationControlMessage('Traccia caricata nel draft. Proteggi la giornata come manuale per modificarla e salvarla.');
  }

  function handleInsertTraceManually() {
    const trace = sanitizeDailyTrace({ enabled: false });
    if (generationMode === 'manual') {
      setManualDraft((current) => ({ ...current, traccia_giorno: trace }));
      setManualSaveStatus('idle');
      setManualSaveMessage('');
      return;
    }
    setPendingDailyTrace(trace);
    setGenerationControlMessage('Draft manuale pronto. Proteggi la giornata per compilare la Traccia del giorno.');
  }

  async function handleSaveManualDay() {
    setManualSaveStatus('loading');
    setManualSaveMessage('Salvataggio in corso…');

    try {
      const response = await fetch('/api/editor/manual-day', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: date.trim(), content: manualDraft }),
      });
      if (!response.ok) throw new Error(await response.text() || 'Impossibile salvare la giornata manuale.');
      const result = await response.json() as { content?: unknown };
      const content = sanitizeManualDayContent(result.content);
      setManualDraft(content);
      setManualSavedSignature(JSON.stringify(content));
      setPendingDailyTrace(null);
      setManualSaveStatus('success');
      setManualSaveMessage('Giornata manuale salvata.');
      const refreshedPreview = await refreshEditorPreview();
      if (refreshedPreview) setPreviewData(refreshedPreview);
    } catch (error) {
      setManualSaveStatus('error');
      setManualSaveMessage(error instanceof Error ? error.message : 'Impossibile salvare la giornata manuale.');
    }
  }

  const automaticContentValue = sanitizeManualDayContent(
    previewData ? applyEditorialContentOverrides(previewData, contentOverrides) : {},
  );
  const editorContentValue = generationMode === 'manual'
    ? manualDraft
    : automaticSaintDraft
      ? { ...automaticContentValue, santi: automaticSaintDraft }
    : pendingDailyTrace
      ? { ...automaticContentValue, traccia_giorno: pendingDailyTrace }
      : automaticContentValue;
  const contentUnsaved = generationMode === 'manual'
    ? JSON.stringify(manualDraft) !== manualSavedSignature
    : automaticContentDirty;
  const saintPreviewPayload = !previewLoading && previewData?.data === date.trim()
    && editorContentValue.santi.length > 0
    && editorContentValue.santi.every(saint => saint.nome.trim() && saint.biografia.trim())
    ? createSaintSharePayload(editorContentValue, { date: date.trim(), shareReveal: shareReveals.saint, shareStyles: shareStyles.saint, saintMedia: {
      overrides: mediaOverrides, crop: mediaCrops.tavola_santi,
      artwork: saintPreviewArtwork?.saintName === editorContentValue.santi[0]?.nome.trim() ? saintPreviewArtwork : null,
    } }) : undefined;
  const poemPreviewPayload = !previewLoading && previewData?.data === date.trim() && editorContentValue.poesia.testo.trim()
    ? createPoemSharePayload(editorContentValue, { date: date.trim(), title: editorContentValue.poesia.fonte || undefined, includeNote: false,
      shareReveal: shareReveals.poem, shareStyles: shareStyles.poem,
      poemMedia: { artwork: poetPreviewMedia?.poetName === editorContentValue.poesia.autore.trim() ? poetPreviewMedia.media : null,
        overrides: mediaOverrides, crop: mediaCrops.tavola_poesia } }) : undefined;
  const saintStyleConfig = getEditorialShareCardStyleConfig({ artwork: saintPreviewPayload?.artwork,
    shareReveal: publishedShareReveals.saint, shareStyles: shareStyles.saint });
  const poemStyleConfig = getEditorialShareCardStyleConfig({ artwork: poemPreviewPayload?.artwork,
    shareReveal: publishedShareReveals.poem, shareStyles: shareStyles.poem });
  const quotePreviewPayload = !previewLoading && previewData?.data === date.trim() && editorContentValue.citazione.testo.trim()
    ? createHomeSharePayload('quote', { ...previewData, ...editorContentValue,
      foto_autore_url: getEditorialAuthorImage(mediaOverrides, previewData.foto_autore_url),
      editorial_quote_portrait: quotePortrait }, { date: date.trim() }) : undefined;

  return (
    <EditorShell
      activeArea={activeArea}
      onAreaChange={setActiveArea}
      date={date}
      dayExists={dayExists}
      generationMode={generationMode}
      automationEnabled={generationAutomationEnabled}
      onLogout={() => void handleLogout()}
    >
      {activeArea === 'day' ? (
        <div>
          <EditorPanelHeader
            title="Giornata"
            description="Scegli una data, controllane lo stato e avvia soltanto l’azione necessaria."
            aside={generationMode === 'manual' && dayExists ? <span className={workspaceStyles.manualNotice}>MANUALE · protetta dal cron</span> : null}
          />
          <form className={workspaceStyles.dayForm} onSubmit={handleSubmit}>
            <EditorDayNavigation date={date} onDateChange={setDate} index={dayIndex} />
            <div className={workspaceStyles.daySummary}>
              <div>
                <span className={workspaceStyles.summaryLabel}>Stato giornata</span>
                <strong>{generationControlStatus === 'loading' ? 'Verifica…' : !dayExists ? 'Non creata' : generationMode === 'manual' ? 'Manuale' : 'Automatica'}</strong>
              </div>
              <div>
                <span className={workspaceStyles.summaryLabel}>Figura corrente</span>
                <strong>{previewData?.autore_giorno?.trim() || '—'}</strong>
              </div>
            </div>

            {generationMode !== 'manual' ? (
              <details className={workspaceStyles.generationDetails}>
                <summary>Direzione per la generazione automatica</summary>
                <div className={workspaceStyles.generationFields}>
                  <label className={workspaceStyles.field}>
                    <span>Figura da forzare</span>
                    <input value={author} onChange={(event) => setAuthor(event.target.value)} placeholder="Facoltativo" />
                  </label>
                  <label className={workspaceStyles.field}>
                    <span>Nota curatoriale</span>
                    <textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Facoltativa" />
                  </label>
                </div>
              </details>
            ) : <p className={workspaceStyles.protectionNote}>Questa data non verrà modificata dalla generazione automatica.</p>}

            <div className={workspaceStyles.dayActions}>
              <div className={workspaceStyles.primaryActions}>
                {generationMode === 'manual' && dayExists ? (
                  <>
                    <button type="button" className={workspaceStyles.primaryButton} disabled={manualSaveStatus === 'loading' || JSON.stringify(manualDraft) === manualSavedSignature} onClick={() => void handleSaveManualDay()}>
                      Salva
                    </button>
                    <button type="button" className={workspaceStyles.secondaryButton} disabled={generationControlStatus === 'saving'} onClick={() => void handleMakeAutomatic()}>
                      Rendi automatica
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className={workspaceStyles.secondaryButton} disabled={generationControlStatus === 'saving'} onClick={() => void handleCreateManualDay()}>
                      Crea manualmente
                    </button>
                    <button type="submit" className={workspaceStyles.primaryButton} disabled={status === 'loading'}>
                      {status === 'loading' ? 'Generazione…' : dayExists ? 'Rigenera' : 'Genera automaticamente'}
                    </button>
                  </>
                )}
              </div>
              <button type="button" className={workspaceStyles.quietButton} disabled={status === 'loading' || !hasSnapshot} onClick={handleRestore}>
                Ripristina snapshot
              </button>
            </div>
          </form>
          {contentUnsaved && generationMode === 'manual' ? <p className={workspaceStyles.unsaved} role="status">Modifiche non salvate</p> : null}
          {generationControlMessage ? <p className={generationControlStatus === 'error' ? workspaceStyles.error : workspaceStyles.message} role="status">{generationControlMessage}</p> : null}
          {manualSaveMessage ? <p className={manualSaveStatus === 'error' ? workspaceStyles.error : workspaceStyles.message} role="status">{manualSaveMessage}</p> : null}
          {message ? <p className={status === 'error' ? workspaceStyles.error : workspaceStyles.message} role="status">{message}</p> : null}
        </div>
      ) : null}

      {activeArea === 'media' ? (
        <section id="editor-section-media" className="editor-media-panel editor-section" aria-labelledby="editor-media-title">
          <EditorPanelHeader
            title="Media"
            description="Foto figura, disegno, santo, opera, musica, APOD, upload, override e crop della data selezionata."
            aside={<span className="editor-media-date-note">{previewLoading ? 'Lettura…' : previewData ? date : 'Nessun contenuto'}</span>}
          />
          <p className="editor-media-intro">
            Le immagini pubblicate qui valgono per la data scelta e per tutti i visitatori. Il disegno della figura viene preparato automaticamente sul Mac e resta parcheggiato finché non scegli di attivarlo.
          </p>
          <div className="editor-media-note">
            <strong>Nota pratica.</strong> Dal pulsante “Cerca immagini” apri una ricerca, poi copia l’URL del file immagine; se il sito non offre un URL diretto, scarica l’immagine e usa “Carica file”.
          </div>

          <div className="editor-media-grid">
            {MEDIA_FIELDS.map((field) => {
              const value = field.id === 'autore'
                ? mediaOverrides.autore_source ?? getEditorialAuthorManualSource(mediaOverrides)
                : mediaOverrides[field.id] ?? '';
              const hasManualSaintArtwork = Boolean(normalizeEditorialMediaValue(mediaOverrides.santi));
              const hasSaintArtworkAttribution = SAINT_ARTWORK_ATTRIBUTION_FIELDS.some(({ key }) =>
                Boolean(normalizeEditorialMediaAttribution(mediaOverrides[key])));
              const query = mediaSearchQuery(field.id, previewData, author, date);
              const cropSource = field.id === 'autore'
                ? getEditorialAuthorImage(mediaOverrides, previewData?.foto_autore_url)
                : '';
              const authorCrop = mediaCrops.autore ?? DEFAULT_EDITORIAL_MEDIA_CROP;
              return (
                <Fragment key={field.id}>
                  {field.id === 'autore' ? (
                    <div className="editor-grid-section-heading">
                      <p className="editor-grid-section-kicker">Immagine principale</p>
                      <h3>Ritratto della figura</h3>
                      <p>URL, upload, disegno preparato sul Mac e inquadratura della card principale.</p>
                    </div>
                  ) : field.id === 'santi' ? (
                    <div className="editor-grid-section-heading">
                      <p className="editor-grid-section-kicker">Immagini di supporto</p>
                      <h3>Altri elementi visivi</h3>
                      <p>Santi, musica, foto astronomica e opera del giorno possono essere sostituiti singolarmente.</p>
                    </div>
                  ) : null}
                  <fieldset className={`editor-media-field ${field.id === 'autore' ? 'editor-media-author-field' : ''}`}>
                  <div className="editor-media-field-heading">
                    <legend>{field.label}</legend>
                    <div className="editor-media-field-tools">
                      <a
                        href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="editor-media-search"
                      >
                        <span>Cerca immagini</span>
                        <ExternalLink aria-hidden="true" />
                      </a>
                      {field.id === 'autore' ? (
                        <button
                          type="button"
                          className="editor-media-artwork-action"
                          onClick={() => void handleActivateAuthorArtwork()}
                          disabled={mediaStatus === 'loading' || artworkLoading || !getEditorialAuthorSource(mediaOverrides, previewData?.foto_autore_url)}
                          title="Attiva il disegno già preparato sul Mac per questa data"
                        >
                          <Sparkles aria-hidden="true" />
                          <span>{artworkLoading ? 'Attivo…' : 'Attiva disegno'}</span>
                        </button>
                      ) : null}
                      {field.id === 'autore' && hasEditorialAuthorArtwork(mediaOverrides) ? (
                        <button
                          type="button"
                          className="editor-media-artwork-action editor-media-original-action"
                          onClick={() => void handleRestoreOriginalAuthor()}
                          disabled={mediaStatus === 'loading' || artworkLoading}
                          title="Rimuovi il disegno e torna alla foto sorgente scelta"
                        >
                          <RotateCcw aria-hidden="true" />
                          <span>Ripristina originale</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="editor-media-hint">{field.hint}</p>
                  <div className="editor-media-input-row">
                    <input
                      className="editor-media-input"
                      type="url"
                      value={value}
                      onChange={(event) => updateMediaOverride(field.id, event.target.value)}
                      placeholder="https://…/immagine.jpg"
                      inputMode="url"
                      spellCheck={false}
                    />
                    <label className="editor-media-upload" htmlFor={`editor-media-file-${field.id}`}>
                      <Upload aria-hidden="true" />
                      <span>Carica file</span>
                      <input
                        id={`editor-media-file-${field.id}`}
                        type="file"
                        accept={field.id === 'poesia' ? 'image/jpeg,image/png,image/webp' : 'image/*'}
                        onChange={(event) => void handleMediaFileChange(field.id, event)}
                      />
                    </label>
                  </div>
                  {value || (field.id === 'poesia' && poetImageSource) ? (
                    <div className="editor-media-preview">
                      {/* eslint-disable-next-line @next/next/no-img-element -- editor previews accept author-supplied remote URLs and local data URLs */}
                      <img src={field.id === 'poesia' ? poetImageSource : value} alt={`Anteprima: ${field.label}`} />
                      {value ? <button type="button" onClick={() => updateMediaOverride(field.id, '')}>{field.id === 'poesia' ? 'Torna alla fotografia automatica' : 'Rimuovi'}</button> : null}
                    </div>
                  ) : null}
                  {field.id === 'poesia' ? (
                    <section className="editor-saint-attribution" aria-labelledby="editor-poet-attribution-title">
                      <h3 id="editor-poet-attribution-title">Credito del ritratto</h3>
                      <div className="editor-saint-attribution-fields">
                        {POET_ARTWORK_ATTRIBUTION_FIELDS.map(({ key, label }) => <label key={key} htmlFor={`editor-${key}`}>
                          <span>{label}</span>
                          <input id={`editor-${key}`} className="editor-media-input" type="text" maxLength={500}
                            value={mediaOverrides[key] ?? ''} onChange={event => updateSaintArtworkAttribution(key, event.target.value)} />
                        </label>)}
                      </div>
                    </section>
                  ) : null}
                  {field.id === 'santi' ? (
                    <section className="editor-saint-attribution" aria-labelledby="editor-saint-attribution-title">
                      <h3 id="editor-saint-attribution-title">Attribuzione artistica</h3>
                      <div className="editor-saint-attribution-fields">
                        {SAINT_ARTWORK_ATTRIBUTION_FIELDS.map(({ key, label }) => {
                          const id = 'editor-saint-artwork-' + key;
                          return (
                            <label key={key} htmlFor={id}>
                              <span>{label}</span>
                              <input
                                id={id}
                                className="editor-media-input"
                                type="text"
                                value={mediaOverrides[key] ?? ''}
                                onChange={(event) => updateSaintArtworkAttribution(key, event.target.value)}
                                autoComplete="off"
                                maxLength={500}
                              />
                            </label>
                          );
                        })}
                      </div>
                      <p className="editor-saint-attribution-note">
                        Questi dati vengono mostrati come credito iconografico nella pagina pubblica.
                      </p>
                      {hasManualSaintArtwork && !hasSaintArtworkAttribution ? (
                        <p className="editor-saint-attribution-warning" role="status">
                          Attribuzione iconografica non compilata
                        </p>
                      ) : null}
                    </section>
                  ) : null}
                  {field.id === 'autore' && cropSource ? (
                    <MediaCropEditor
                      src={cropSource}
                      crop={authorCrop}
                      onChange={updateAuthorCrop}
                      onReset={() => resetMediaCrop('autore')}
                      title="Inquadratura card/home"
                      ariaLabel="Ritaglia il ritratto della figura per la card della home"
                      imageAlt="Anteprima del ritaglio della figura per la card della home"
                      zoomLabel="Zoom del ritratto della figura per la card"
                    />
                  ) : null}
                  {field.id === 'autore' && cropSource ? (
                    <ArchivePortraitPositionEditor
                      src={cropSource}
                      position={mediaCrops.autore_archivio}
                      onChange={updateArchivePosition}
                    />
                  ) : null}
                  </fieldset>
                </Fragment>
              );
            })}
          </div>

          <MusicMomentsEditor
            key={`${date}:${previewLoading ? 'loading' : 'ready'}`}
            date={date.trim()}
            initialTracks={previewData?.music_tracks}
            available={!previewLoading && previewData?.data === date.trim()}
            onSaved={(tracks) => setPreviewData((current) => current?.data === date.trim() ? { ...current, music_tracks: tracks } : current)}
          />

          {(getEditorialAuthorImage(mediaOverrides, previewData?.foto_autore_url)
            || normalizeEditorialMediaValue(mediaOverrides.santi) || saintImageSource
            || poetImageSource) ? (
            <section className="editor-table-crop-panel" aria-labelledby="editor-table-crop-title">
              <div className="editor-media-heading editor-subsection-heading">
                <div>
                  <p className="editor-media-kicker"><ImagePlus aria-hidden="true" /> Ultimo passaggio visivo</p>
                  <h3 id="editor-table-crop-title">Inquadrature nella tavola</h3>
                </div>
              </div>
              <p className="editor-media-intro editor-table-crop-intro">
                Questi controlli modificano solo il modo in cui il volto viene mostrato nella tavola. Le card della home, la foto della figura e le immagini originali restano invariate.
              </p>
              <div className="editor-table-crop-grid">
                {getEditorialAuthorImage(mediaOverrides, previewData?.foto_autore_url) ? (
                  <TableCropField
                    label="Figura nella tavola"
                    hint="Sposta il punto focale senza cambiare l’inquadratura della card della figura nella home."
                    src={getEditorialAuthorImage(mediaOverrides, previewData?.foto_autore_url)}
                    crop={mediaCrops.tavola_autore ?? mediaCrops.autore ?? DEFAULT_EDITORIAL_MEDIA_CROP}
                    onChange={(crop) => updateMediaCrop('tavola_autore', crop)}
                    onReset={() => resetMediaCrop('tavola_autore')}
                    ariaLabel="Ritaglia il ritratto della figura nella tavola trascinando la foto"
                    imageAlt="Anteprima del ritaglio della figura nella tavola"
                    zoomLabel="Zoom del ritratto della figura nella tavola"
                  />
                ) : null}
                {(normalizeEditorialMediaValue(mediaOverrides.santi) || saintImageSource) ? (
                  <TableCropField
                    label="Santo nella tavola"
                    hint="Scegli la parte da mantenere visibile nel piccolo riquadro della tavola."
                    src={normalizeEditorialMediaValue(mediaOverrides.santi) || saintImageSource}
                    crop={mediaCrops.tavola_santi ?? DEFAULT_EDITORIAL_MEDIA_CROP}
                    onChange={(crop) => updateMediaCrop('tavola_santi', crop)}
                    onReset={() => resetMediaCrop('tavola_santi')}
                    ariaLabel="Ritaglia l’immagine del santo nella tavola trascinando la foto"
                    imageAlt="Anteprima del ritaglio del santo nella tavola"
                    zoomLabel="Zoom dell’immagine del santo nella tavola"
                  />
                ) : null}
                {poetImageSource ? (
                  <TableCropField
                    label="Poeta nella tavola"
                    hint="Scegli il punto focale del ritratto mostrato accanto alla poesia."
                    src={poetImageSource}
                    crop={mediaCrops.tavola_poesia ?? DEFAULT_EDITORIAL_MEDIA_CROP}
                    onChange={(crop) => updateMediaCrop('tavola_poesia', crop)}
                    onReset={() => resetMediaCrop('tavola_poesia')}
                    ariaLabel="Ritaglia il ritratto del poeta nella tavola trascinando la foto"
                    imageAlt="Anteprima del ritaglio del poeta nella tavola"
                    zoomLabel="Zoom del ritratto del poeta nella tavola"
                  />
                ) : null}
              </div>
            </section>
          ) : null}

          <ShareRevealEditor title="Condividi · Santo" date={date} value={shareReveals.saint}
            styleConfig={saintStyleConfig} onStylesChange={value => {
              setShareStyles(current => ({ ...current, saint: value })); setMediaStatus('idle'); setMediaMessage('');
            }}
            previewPayload={saintPreviewPayload} hasImage={!!saintPreviewPayload?.artwork}
            disabled={mediaStatus === 'loading' || artworkLoading || previewLoading}
            onChange={(shareReveal: ShareRevealConfig) => {
              setShareReveals(current => ({ ...current, saint: shareReveal }));
              setMediaStatus('idle'); setMediaMessage('');
            }}
            onReset={() => {
              setShareReveals(current => { const next = { ...current }; delete next.saint; return next; });
              setMediaStatus('idle'); setMediaMessage('');
            }} />

          <ShareRevealEditor title="Condividi · Poesia" contentType="poem" date={date} value={shareReveals.poem}
            styleConfig={poemStyleConfig} onStylesChange={value => {
              setShareStyles(current => ({ ...current, poem: value })); setMediaStatus('idle'); setMediaMessage('');
            }}
            previewPayload={poemPreviewPayload} hasImage={!!poemPreviewPayload?.artwork}
            disabled={mediaStatus === 'loading' || artworkLoading || previewLoading}
            onChange={(shareReveal: ShareRevealConfig) => {
              setShareReveals(current => ({ ...current, poem: shareReveal }));
              setMediaStatus('idle'); setMediaMessage('');
            }}
            onReset={() => {
              setShareReveals(current => { const next = { ...current }; delete next.poem; return next; });
              setMediaStatus('idle'); setMediaMessage('');
            }} />

          <QuotePortraitEditor key={date} value={quotePortrait}
            previewPayload={quotePreviewPayload?.type === 'quote' ? quotePreviewPayload : undefined}
            disabled={mediaStatus === 'loading' || artworkLoading || previewLoading}
            onChange={value => { setQuotePortrait(value); setMediaStatus('idle'); setMediaMessage(''); }} />

          <div className="editor-media-actions">
            <p>Pubblica insieme le immagini, le inquadrature della Tavola e le impostazioni share per questa data.</p>
            <div>
              <button type="button" className="editor-media-clear" onClick={() => void handleClearMedia()} disabled={mediaStatus === 'loading' || artworkLoading || (!Object.keys(mediaOverrides).length && !Object.keys(mediaCrops).length && !Object.keys(shareReveals).length && !Object.keys(shareStyles).length && !Object.keys(quotePortrait).length)}>
                <RotateCcw aria-hidden="true" />
                <span>Svuota questa data</span>
              </button>
              <button type="button" className="editor-media-save" onClick={() => void handleSaveMedia()} disabled={mediaStatus === 'loading' || artworkLoading}>
                <Save aria-hidden="true" />
                <span>{artworkLoading ? 'Attivo…' : mediaStatus === 'loading' ? 'Pubblico…' : 'Pubblica media e share'}</span>
              </button>
            </div>
          </div>
          {mediaMessage ? (
            <p className={`editor-media-message ${mediaStatus === 'error' ? 'is-error' : 'is-success'}`} role="status">
              {mediaMessage}
            </p>
          ) : null}
        </section>

        ) : null}

      {activeArea === 'content' ? (
        <div>
        <EditorialDossierPanel
          key={`dossier-${date}`}
          date={date}
          content={editorContentValue}
          theme={dossierTheme.date === date ? dossierTheme.theme : ''}
          active={dossierTheme.date === date && generationMode === 'manual'}
          unsaved={contentUnsaved}
          context={qualityContext.date === date ? qualityContext : { date, historyStatus: 'loading' }}
          busy={generationControlStatus === 'loading' || generationControlStatus === 'saving' || manualSaveStatus === 'loading' || contentStatus === 'loading' || status === 'loading'}
          onUse={async (dossier) => {
            const applied = await activateEditorialDossier(dossier, date, generationMode === 'manual' && dayExists, handleCreateManualDay, (content) => {
              setManualDraft(content);
              setManualSaveStatus('idle');
              setManualSaveMessage('Modifiche non salvate');
              setPendingDailyTrace(null);
            });
            if (applied) setDossierTheme({ date, theme: dossier.theme });
            return applied;
          }}
        />
        <EditorContentPanel
          key={date}
          date={date}
          dayExists={dayExists}
          mode={generationMode}
          value={editorContentValue}
          qualityContext={{
            ...(qualityContext.date === date ? qualityContext : { date, historyStatus: 'loading' }),
            theme: dossierTheme.date === date ? dossierTheme.theme : '',
            ...(previewData?.autore_giorno === editorContentValue.autore_giorno ? {
              authorMetadata: { imageUrl: null, birthDate: previewData.autore_data_nascita ?? null, deathDate: previewData.autore_data_decesso ?? null, gender: 'unknown' },
            } : {}),
          }}
          onChange={handleEditorContentChange}
          onSave={() => void (generationMode === 'manual' ? handleSaveManualDay() : handleSaveContent())}
          onResetAutomatic={generationMode === 'automatic' ? () => void handleClearContent() : undefined}
          saving={generationMode === 'manual' ? manualSaveStatus === 'loading' : contentStatus === 'loading'}
          unsaved={contentUnsaved}
          message={generationMode === 'manual'
            ? manualSaveMessage ? { tone: manualSaveStatus === 'error' ? 'error' : 'success', text: manualSaveMessage } : null
            : contentMessage ? { tone: contentStatus === 'error' ? 'error' : 'success', text: contentMessage } : null}
          onUseTrace={handleUseDailyTrace}
          onInsertTraceManually={handleInsertTraceManually}
          onAuthorWorksSaved={(collection) => {
            setPreviewData((current) => current ? { ...current, author_works_collection: collection } : current);
          }}
        />
        </div>
      ) : null}

      {activeArea === 'seasons' ? <SeasonalArtworkEditor /> : null}

      {activeArea === 'preview' ? (
        <div>
          <EditorPanelHeader
            title="Anteprima"
            description="Vista reale della giornata selezionata, isolata dall’interfaccia amministrativa."
            aside={<a className={workspaceStyles.secondaryButton} href={`/?data=${encodeURIComponent(date)}`} target="_blank" rel="noopener noreferrer">Apri in una nuova scheda</a>}
          />
          {dayExists ? (
            <iframe className={workspaceStyles.previewFrame} title={`Anteprima Day Atlas del ${date}`} src={`/?data=${encodeURIComponent(date)}`} />
          ) : <p className={workspaceStyles.emptyState}>La giornata non è ancora stata creata.</p>}
        </div>
      ) : null}

      {activeArea === 'system' ? (
        <div>
          <EditorPanelHeader title="Sistema" description="Controlli globali indipendenti dai contenuti della data selezionata." />
          <div className={workspaceStyles.systemList}>
            <div className={workspaceStyles.systemRow}>
              <div>
                <strong>Generazione automatica</strong>
                <p>{generationAutomationEnabled === false ? 'Le generazioni pianificate sono sospese. Le giornate esistenti non vengono modificate.' : 'Il cron può generare le giornate automatiche pianificate.'}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={generationAutomationEnabled === true}
                className={generationAutomationEnabled ? workspaceStyles.toggleOn : workspaceStyles.toggleOff}
                disabled={generationAutomationEnabled === null || generationControlStatus === 'saving'}
                onClick={() => void handleGenerationAutomationChange()}
              >
                <span aria-hidden="true" /> {generationAutomationEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className={workspaceStyles.systemRow}>
              <div>
                <strong>Modalità manutenzione</strong>
                <p>Oscura le home pubbliche senza bloccare Editor, Login e API.</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={maintenanceEnabled === true}
                className={maintenanceEnabled ? workspaceStyles.toggleOn : workspaceStyles.toggleOff}
                disabled={maintenanceEnabled === null || maintenanceStatus === 'saving'}
                onClick={() => void handleMaintenanceChange()}
              >
                <span aria-hidden="true" /> {maintenanceEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
          {generationControlMessage ? <p className={generationControlStatus === 'error' ? workspaceStyles.error : workspaceStyles.message} role="status">{generationControlMessage}</p> : null}
          {maintenanceMessage ? <p className={workspaceStyles.error} role="status">{maintenanceMessage}</p> : null}
        </div>
      ) : null}
    </EditorShell>
  );
}
