'use client';

import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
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
import { EditorMediaPanel } from './components/EditorMediaPanel';
import { EditorSharePanel } from './components/EditorSharePanel';
import { confirmEditorDateChange, editorialDraftSignature } from '@/lib/editorial-editor-state';
import { createHomeSharePayload } from '@/lib/share/home';
import { sanitizeQuotePortraitConfig, type QuotePortraitConfig } from '@/lib/share/quote-portrait';
import { createSaintSharePayload } from '@/lib/share/saint';
import { createPoemSharePayload } from '@/lib/share/poem';
import type { SaintArtwork } from '@/lib/saint-artwork';
import { sanitizeEditorialShareReveals, type EditorialShareReveals } from '@/lib/share/reveal';
import { getEditorialShareCardStyleConfig, sanitizeEditorialShareStyles, type EditorialShareStyles } from '@/lib/share/card-style';
import { POET_IMAGE_TYPES, readEditorialImageFile } from '@/lib/editorial-image-upload';
import type { ArchivePortraitPosition } from '@/lib/archive-portrait-position';
import workspaceStyles from './editorWorkspace.module.css';
import { EDITORIAL_MEDIA_FIELDS } from '@/lib/editorial-order';
import type { EditorialQualityContext } from '@/lib/editorial-quality';
import type { EditorialQualityHistory } from '@/lib/editorial-quality-history';
import {
  DEFAULT_EDITORIAL_MEDIA_CROP,
  getEditorialAuthorImage,
  getEditorialPoemMedia,
  getEditorialAuthorManualSource,
  getEditorialAuthorSource,
  getEditorialMediaDocument,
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
  type EditorialMediaDocument,
  type EditorialMediaPatch,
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
function isRecordValue(value: unknown): value is Record<string, string> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
  const [shareStatus, setShareStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [shareMessage, setShareMessage] = useState('');
  const [mediaUploadBusy, setMediaUploadBusy] = useState(false);
  const [musicDirty, setMusicDirty] = useState(false);
  const [musicBusy, setMusicBusy] = useState(false);
  const [loadedMediaDate, setLoadedMediaDate] = useState('');
  const [publishedSignatures, setPublishedSignatures] = useState({ date: '', media: '', share: '' });
  const [visitedAreas, setVisitedAreas] = useState<EditorArea[]>(['day']);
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
  const [activeDossierDate, setActiveDossierDate] = useState('');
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

  const applyPublishedMedia = useCallback((dataIso: string, nextPreview: EditorPreviewData) => {
    const remoteOverrides = sanitizeEditorialMediaOverrides(nextPreview.editorial_media);
    const remoteCrops = sanitizeEditorialMediaCrops(nextPreview.editorial_media_crops);
    const remoteReveals = sanitizeEditorialShareReveals(nextPreview.editorial_share_reveals);
    const remoteStyles = sanitizeEditorialShareStyles(nextPreview.editorial_share_styles);
    const remotePortrait = sanitizeQuotePortraitConfig(nextPreview.editorial_quote_portrait);
    const savedDocument = { overrides: remoteOverrides, crops: remoteCrops, shareReveals: remoteReveals, shareStyles: remoteStyles, quotePortrait: remotePortrait };
    setMediaOverrides(remoteOverrides);
    setMediaCrops(remoteCrops);
    setShareReveals(remoteReveals);
    setPublishedShareReveals(remoteReveals);
    setShareStyles(remoteStyles);
    setQuotePortrait(remotePortrait);
    setPublishedSignatures({ date: dataIso, media: editorialDraftSignature(savedDocument, 'media'), share: editorialDraftSignature(savedDocument, 'share') });
    setLoadedMediaDate(dataIso);
    saveEditorialMediaDocument(dataIso, savedDocument);
  }, []);

  const currentMediaDocument = { overrides: mediaOverrides, crops: mediaCrops, shareReveals, shareStyles, quotePortrait };
  const mediaUnsaved = publishedSignatures.date === date && editorialDraftSignature(currentMediaDocument, 'media') !== publishedSignatures.media;
  const shareUnsaved = publishedSignatures.date === date && editorialDraftSignature(currentMediaDocument, 'share') !== publishedSignatures.share;
  const contentUnsaved = generationMode === 'manual'
    ? JSON.stringify(manualDraft) !== manualSavedSignature : automaticContentDirty;
  const dirtyAreas = [mediaUnsaved ? 'Media' : '', shareUnsaved ? 'Condivisioni' : '', contentUnsaved ? 'Contenuti' : '', musicDirty ? 'Momenti musicali' : ''].filter(Boolean);
  const publicationBusy = mediaStatus === 'loading' || shareStatus === 'loading' || artworkLoading || mediaUploadBusy;
  const editorBusy = publicationBusy || generationControlStatus === 'saving' || musicBusy || contentStatus === 'loading' || manualSaveStatus === 'loading' || status === 'loading';
  const hasUnsavedChanges = dirtyAreas.length > 0;
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasUnsavedChanges]);

  function handleDateChange(nextDate: string) {
    if (editorBusy) { window.alert('Attendi il completamento del salvataggio o del caricamento prima di cambiare giornata.'); return; }
    if (!confirmEditorDateChange(date, nextDate, dirtyAreas, editorBusy, window.confirm.bind(window))) return;
    setLoadedMediaDate('');
    setMusicDirty(false);
    setDate(nextDate);
  }
  function handleAreaChange(area: EditorArea) {
    setVisitedAreas(current => current.includes(area) ? current : [...current, area]);
    setActiveArea(area);
  }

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
    setShareStatus('idle');
    setShareMessage('');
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
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 404 ? 'Crea prima i contenuti della giornata.' : 'Impossibile leggere la giornata. Ricarica l’Editor prima di pubblicare.');
        const nextPreview = await response.json() as EditorPreviewData;
        if (nextPreview.data !== date.trim()) throw new Error('La risposta non corrisponde alla giornata selezionata.');
        return nextPreview;
      })
      .then((nextPreview) => {
        if (!cancelled) {
          setPreviewData(nextPreview);
          if (nextPreview) {
            applyPublishedMedia(date, nextPreview);
            setContentOverrides(sanitizeEditorialContentOverrides(nextPreview.editorial_content));
            setAutomaticSaintDraft(null);
          }
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setPreviewData(null);
          setMediaStatus('error'); setShareStatus('error');
          const message = error instanceof Error ? error.message : 'Impossibile leggere le configurazioni pubblicate.';
          setMediaMessage(message); setShareMessage(message);
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [date, applyPublishedMedia]);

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
    setMediaUploadBusy(true);
    try {
      const dataUrl = await readEditorialImageFile(file, section === 'poesia' ? POET_IMAGE_TYPES : undefined);
      updateMediaOverride(section, dataUrl);
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Impossibile usare questa immagine.');
    } finally { setMediaUploadBusy(false); }
  }

  async function persistPublication(scope: 'media' | 'share', patch: EditorialMediaPatch) {
    const dataIso = date.trim();
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), EDITORIAL_MEDIA_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch('/api/editorial-media', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: dataIso, ...patch }), signal: controller.signal,
      });
      if (!response.ok) throw new Error(await response.text() || `Errore ${response.status}`);
      const result = await response.json();
      if (result.data !== dataIso) throw new Error('Il salvataggio non corrisponde alla giornata selezionata.');
      const savedDocument: EditorialMediaDocument = {
        overrides: sanitizeEditorialMediaOverrides(result.overrides), crops: sanitizeEditorialMediaCrops(result.crops),
        shareReveals: sanitizeEditorialShareReveals(result.shareReveals), shareStyles: sanitizeEditorialShareStyles(result.shareStyles),
        quotePortrait: sanitizeQuotePortraitConfig(result.quotePortrait),
      };
      saveEditorialMediaDocument(dataIso, savedDocument);
      // A response never replaces the other area's unpublished draft or baseline.
      if (scope === 'media') {
        setMediaOverrides(savedDocument.overrides); setMediaCrops(savedDocument.crops);
      } else {
        setShareReveals(savedDocument.shareReveals ?? {}); setShareStyles(savedDocument.shareStyles ?? {}); setQuotePortrait(savedDocument.quotePortrait ?? {});
      }
      setPublishedSignatures(current => ({ ...current, date: dataIso, [scope]: editorialDraftSignature(savedDocument, scope) }));
      setPublishedShareReveals(savedDocument.shareReveals ?? {});
      return { savedOverrides: savedDocument.overrides, savedCrops: savedDocument.crops };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw new Error('La pubblicazione non ha risposto entro 25 secondi. Riprova.');
      if (error instanceof TypeError) throw new Error('La pubblicazione non è raggiungibile. Controlla la connessione e riprova.');
      throw error;
    } finally { window.clearTimeout(timeoutId); }
  }

  async function persistMediaDocument(nextOverrides: EditorialMediaOverrides, nextCrops: EditorialMediaCrops) {
    return persistPublication('media', { overrides: sanitizeEditorialMediaOverrides(nextOverrides), crops: sanitizeEditorialMediaCrops(nextCrops) });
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
    setMediaMessage('Pubblico immagini e inquadrature…');

    try {
      await persistMediaDocument(mediaOverrides, mediaCrops);
      setMediaStatus('success');
      setMediaMessage('Immagini e inquadrature pubblicate per questa data.');
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Pubblicazione delle immagini non riuscita.');
    }
  }

  async function handleClearMedia() {
    if (!window.confirm(`Ripristinare le impostazioni Media del ${date}? Verranno rimossi immagini manuali, disegno attivo, attribuzioni e inquadrature Home/Tavola/Archivio. Le configurazioni Condivisioni saranno conservate.`)) return;
    setMediaStatus('loading'); setMediaMessage('Ripristino impostazioni Media…');
    try {
      await persistMediaDocument({}, {});
      setMediaStatus('success'); setMediaMessage('Impostazioni Media ripristinate.');
    } catch (error) {
      setMediaStatus('error'); setMediaMessage(error instanceof Error ? error.message : 'Ripristino Media non riuscito.');
    }
  }

  async function handleSaveShares(reset = false) {
    if (reset && !window.confirm(`Ripristinare le configurazioni Condivisioni del ${date}? Verranno rimosse composizioni, strappi, impostazioni del ritratto, firma caricata e posizioni delle card Santo, Poesia e Citazione. Immagini originali, attribuzioni e inquadrature Media saranno conservate.`)) return;
    setShareStatus('loading'); setShareMessage(reset ? 'Ripristino configurazioni Condivisioni…' : 'Pubblico configurazioni di condivisione…');
    try {
      await persistPublication('share', reset ? { shareReveals: {}, shareStyles: {}, quotePortrait: {} } : {
        shareReveals: sanitizeEditorialShareReveals(shareReveals),
        shareStyles: sanitizeEditorialShareStyles({ saint: saintStyleConfig, poem: poemStyleConfig }),
        quotePortrait: sanitizeQuotePortraitConfig(quotePortrait),
      });
      setShareStatus('success'); setShareMessage(reset ? 'Configurazioni Condivisioni ripristinate.' : 'Configurazioni di condivisione pubblicate.');
    } catch (error) {
      setShareStatus('error'); setShareMessage(error instanceof Error ? error.message : 'Pubblicazione Condivisioni non riuscita.');
    }
  }

  async function refreshEditorPreview() {
    const response = await fetch(`/api/oggi?data=${encodeURIComponent(date.trim())}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const nextPreview = await response.json() as EditorPreviewData;
    if (nextPreview.data !== date.trim()) return null;
    if (loadedMediaDate !== date) applyPublishedMedia(date, nextPreview);
    return nextPreview;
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
    if (editorBusy) return;
    if (dirtyAreas.length && !window.confirm(`Ci sono modifiche non salvate in ${dirtyAreas.join(', ')}. Uscire dall’Editor e perderle?`)) return;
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

    if (change.section === 'root' && change.field === 'tema_guida') {
      setContentOverrides((current) => ({ ...current, tema_guida: change.value }));
      setAutomaticContentDirty(true);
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

  const automaticContentValue = {
    ...sanitizeManualDayContent(previewData ? applyEditorialContentOverrides(previewData, contentOverrides) : {}),
    // Preserve spaces while typing; normalize only at the save boundary.
    ...(Object.hasOwn(contentOverrides, 'tema_guida') ? { tema_guida: contentOverrides.tema_guida } : {}),
  };
  const editorContentValue = generationMode === 'manual'
    ? manualDraft
    : automaticSaintDraft
      ? { ...automaticContentValue, santi: automaticSaintDraft }
    : pendingDailyTrace
      ? { ...automaticContentValue, traccia_giorno: pendingDailyTrace }
      : automaticContentValue;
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
      onAreaChange={handleAreaChange}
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
            <EditorDayNavigation date={date} onDateChange={handleDateChange} index={dayIndex} />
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

      {visitedAreas.includes('media') ? <div hidden={activeArea !== 'media'}>
        <EditorMediaPanel date={date} author={author} previewData={previewData} previewLoading={previewLoading}
          mediaOverrides={mediaOverrides} mediaCrops={mediaCrops} saintImageSource={saintImageSource} poetImageSource={poetImageSource}
          busy={publicationBusy || loadedMediaDate !== date} artworkLoading={artworkLoading} unsaved={mediaUnsaved}
          message={mediaMessage ? { tone: mediaStatus === 'error' ? 'error' : 'success', text: mediaMessage } : null}
          updateMediaOverride={updateMediaOverride} updateSaintArtworkAttribution={updateSaintArtworkAttribution}
          updateMediaCrop={updateMediaCrop} updateArchivePosition={updateArchivePosition} resetMediaCrop={resetMediaCrop}
          handleMediaFileChange={(id, event) => void handleMediaFileChange(id, event)}
          handleActivateAuthorArtwork={() => void handleActivateAuthorArtwork()} handleRestoreOriginalAuthor={() => void handleRestoreOriginalAuthor()}
          onSave={() => void handleSaveMedia()} onReset={() => void handleClearMedia()} />
      </div> : null}

      {visitedAreas.includes('share') ? <div hidden={activeArea !== 'share'}>
        <EditorSharePanel key={date} date={date} shareReveals={shareReveals} quotePortrait={quotePortrait}
          saintStyleConfig={saintStyleConfig} poemStyleConfig={poemStyleConfig}
          saintPreviewPayload={saintPreviewPayload} poemPreviewPayload={poemPreviewPayload}
          quotePreviewPayload={quotePreviewPayload?.type === 'quote' ? quotePreviewPayload : undefined}
          busy={publicationBusy || loadedMediaDate !== date} unsaved={shareUnsaved}
          message={shareMessage ? { tone: shareStatus === 'error' ? 'error' : 'success', text: shareMessage } : null}
          onRevealsChange={setShareReveals} onStylesChange={setShareStyles} onPortraitChange={setQuotePortrait}
          onEdited={() => { setShareStatus('idle'); setShareMessage(''); }}
          onSave={() => void handleSaveShares()} onReset={() => void handleSaveShares(true)} />
      </div> : null}

      {visitedAreas.includes('content') ? (
        <div hidden={activeArea !== 'content'}>
        <EditorialDossierPanel
          key={`dossier-${date}`}
          date={date}
          content={editorContentValue}
          active={activeDossierDate === date && generationMode === 'manual'}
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
            if (applied) setActiveDossierDate(date);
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
            theme: editorContentValue.tema_guida ?? '',
            ...(previewData?.autore_giorno === editorContentValue.autore_giorno ? {
              authorMetadata: { imageUrl: null, birthDate: previewData.autore_data_nascita ?? null, deathDate: previewData.autore_data_decesso ?? null, gender: 'unknown' },
            } : {}),
          }}
          musicMoments={!previewLoading && previewData?.data === date.trim() ? <MusicMomentsEditor
            key={date} date={date.trim()} initialTracks={previewData.music_tracks} available={true}
            onDirtyChange={setMusicDirty} onBusyChange={setMusicBusy}
            onSaved={tracks => setPreviewData(current => current?.data === date.trim() ? { ...current, music_tracks: tracks } : current)}
          /> : null}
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
