'use client';

import { Fragment, type ChangeEvent, type FormEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent, useEffect, useRef, useState } from 'react';
import { IM_Fell_Double_Pica } from 'next/font/google';
import { ExternalLink, ImagePlus, RotateCcw, Save, Sparkles, Upload } from 'lucide-react';
import type { DatiTaccuino } from '@/lib/types';
import type { EditorialContentOverrides } from '@/lib/editorial-content';
import { sanitizeEditorialContentOverrides } from '@/lib/editorial-content';
import { createClient as createSupabaseBrowserClient } from '@/lib/supabase/client';
import ThemeModeControl from '@/app/components/ThemeModeControl';
import { resolveLocalAuthorArtwork } from '@/lib/local-author-artwork';
import {
  clearEditorialMediaOverrides,
  DEFAULT_EDITORIAL_MEDIA_CROP,
  getEditorialMediaCropImageStyle,
  getEditorialMediaDocument,
  normalizeEditorialMediaValue,
  sanitizeEditorialMediaCrops,
  sanitizeEditorialMediaOverrides,
  saveEditorialMediaDocument,
  type EditorialMediaCrop,
  type EditorialMediaCropId,
  type EditorialMediaCrops,
  type EditorialMediaOverrides,
  type EditorialMediaSectionId,
} from '@/lib/editorial-media';

const garamond = IM_Fell_Double_Pica({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  display: 'swap',
});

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

const MEDIA_FIELDS: Array<{
  id: EditorialMediaSectionId;
  label: string;
  hint: string;
}> = [
  { id: 'autore', label: 'Autore del giorno', hint: 'Ritratto o fotografia d’archivio.' },
  { id: 'santi', label: 'Santi', hint: 'Icona, dipinto o immagine del santo.' },
  { id: 'opera', label: 'Opera del giorno', hint: 'Immagine dell’opera da usare nella tavola.' },
  { id: 'musica', label: 'Musica', hint: 'Copertina dell’album o del brano.' },
  { id: 'apod', label: 'Foto astronomica', hint: 'Un’immagine astronomica alternativa.' },
];

function mediaSearchQuery(id: EditorialMediaSectionId, preview: EditorPreviewData | null, author: string, date: string) {
  const currentAuthor = preview?.autore_giorno?.trim() || author.trim() || 'autore del giorno';

  switch (id) {
    case 'autore':
      return `${currentAuthor} ritratto`;
    case 'santi':
      return `${preview?.santi?.[0]?.nome?.trim() || 'santo del giorno'} immagine`;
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

function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Scegli un file immagine.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Impossibile preparare l’anteprima dell’immagine.'));
      image.onload = () => {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('Il browser non permette di preparare questa immagine.'));
          return;
        }

        context.fillStyle = '#f8f6f0';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (!normalizeEditorialMediaValue(dataUrl)) {
          reject(new Error('L’immagine è troppo grande. Scegline una più leggera.'));
          return;
        }
        resolve(dataUrl);
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function EditorPage() {
  const [date, setDate] = useState(todayInRome);
  const [author, setAuthor] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [previewData, setPreviewData] = useState<EditorPreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [mediaOverrides, setMediaOverrides] = useState<EditorialMediaOverrides>({});
  const [mediaCrops, setMediaCrops] = useState<EditorialMediaCrops>({});
  const [saintImageSource, setSaintImageSource] = useState('');
  const [poetImageSource, setPoetImageSource] = useState('');
  const [mediaStatus, setMediaStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [mediaMessage, setMediaMessage] = useState('');
  const [artworkLoading, setArtworkLoading] = useState(false);
  const [contentOverrides, setContentOverrides] = useState<EditorialContentOverrides>({});
  const [contentStatus, setContentStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [contentMessage, setContentMessage] = useState('');
  const [maintenanceEnabled, setMaintenanceEnabled] = useState<boolean | null>(null);
  const [maintenanceStatus, setMaintenanceStatus] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const previewSaintName = previewData?.santi?.[0]?.nome?.trim() ?? '';
  const previewPoetName = previewData?.poesia?.autore?.trim() ?? '';

  useEffect(() => {
    // Remove the legacy secret that older editor versions stored in localStorage.
    window.localStorage.removeItem('taccuino-editor-secret');
  }, []);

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
      return () => {
        cancelled = true;
      };
    }

    setSaintImageSource('');
    fetch(`/api/santo-immagine?nome=${encodeURIComponent(previewSaintName)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 204 || !response.ok) return null;
        return response.json() as Promise<{ imageUrl?: unknown }>;
      })
      .then((result) => {
        if (!cancelled) setSaintImageSource(normalizeEditorialMediaValue(result?.imageUrl));
      })
      .catch(() => {
        if (!cancelled) setSaintImageSource('');
      });

    return () => {
      cancelled = true;
    };
  }, [previewSaintName]);

  useEffect(() => {
    let cancelled = false;

    if (!previewPoetName) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPoetImageSource('');
      return () => {
        cancelled = true;
      };
    }

    setPoetImageSource('');
    fetch(`/api/reading-media?autore=${encodeURIComponent(previewPoetName)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ poesia?: { imageUrl?: unknown } | null }>;
      })
      .then((result) => {
        if (!cancelled) setPoetImageSource(normalizeEditorialMediaValue(result?.poesia?.imageUrl));
      })
      .catch(() => {
        if (!cancelled) setPoetImageSource('');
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
    setArtworkLoading(false);
    setContentOverrides({});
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
            const localDocument = getEditorialMediaDocument(date.trim());
            const hasRemoteMedia = Object.keys(remoteOverrides).length > 0 || Object.keys(remoteCrops).length > 0;
            setMediaOverrides(hasRemoteMedia ? remoteOverrides : localDocument.overrides);
            setMediaCrops(hasRemoteMedia ? remoteCrops : localDocument.crops);
            setContentOverrides(sanitizeEditorialContentOverrides(nextPreview.editorial_content));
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
      if (!author.trim() && !notes.trim()) {
        throw new Error('Inserisci almeno un autore o una nota curatoriale.');
      }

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

  function updateMediaOverride(section: EditorialMediaSectionId, value: string) {
    setMediaOverrides((current) => ({ ...current, [section]: value }));
    if (section === 'autore' || section === 'santi') {
      setMediaCrops((current) => {
        const next = { ...current };
        if (section === 'autore') {
          delete next.autore;
          delete next.tavola_autore;
        } else {
          delete next.tavola_santi;
        }
        return next;
      });
    }
    setMediaStatus('idle');
    setMediaMessage('');
  }

  function updateAuthorCrop(crop: EditorialMediaCrop) {
    updateMediaCrop('autore', crop);
  }

  function updateMediaCrop(cropId: EditorialMediaCropId, crop: EditorialMediaCrop) {
    setMediaCrops((current) => ({ ...current, [cropId]: crop }));
    setMediaStatus('idle');
    setMediaMessage('');
  }

  function resetMediaCrop(cropId: EditorialMediaCropId) {
    updateMediaCrop(cropId, DEFAULT_EDITORIAL_MEDIA_CROP);
  }

  function updateAuthorDescription(value: string) {
    setContentOverrides((current) => ({ ...current, breve_descrizione: value }));
    setContentStatus('idle');
    setContentMessage('');
  }

  function updateContentOverride(section: Exclude<keyof EditorialContentOverrides, 'avvenimenti' | 'breve_descrizione'>, field: string, value: string) {
    setContentOverrides((current) => {
      const next = { ...current } as Record<string, unknown>;
      const group = isRecordValue(next[section]) ? { ...(next[section] as Record<string, string>) } : {};
      group[field] = value;
      next[section] = group;
      return next as EditorialContentOverrides;
    });
    setContentStatus('idle');
    setContentMessage('');
  }

  function updateSaintOverride(index: number, field: 'nome' | 'ruolo' | 'anni' | 'biografia', value: string) {
    setContentOverrides((current) => {
      const automaticSaints = previewData?.santi ?? [];
      const saints = Array.from({ length: Math.max(index + 1, current.santi?.length ?? 0) }, (_, saintIndex) => ({
        nome: current.santi?.[saintIndex]?.nome ?? automaticSaints[saintIndex]?.nome ?? '',
        ruolo: current.santi?.[saintIndex]?.ruolo ?? automaticSaints[saintIndex]?.ruolo ?? '',
        anni: current.santi?.[saintIndex]?.anni ?? automaticSaints[saintIndex]?.anni ?? '',
        biografia: current.santi?.[saintIndex]?.biografia ?? automaticSaints[saintIndex]?.biografia ?? '',
      }));
      saints[index] = { ...saints[index], [field]: value };
      return { ...current, santi: saints.slice(0, 4) };
    });
    setContentStatus('idle');
    setContentMessage('');
  }

  function addSaintOverride() {
    const count = Math.max(contentOverrides.santi?.length ?? 0, previewData?.santi?.length ?? 0);
    if (count >= 4) return;
    updateSaintOverride(count, 'nome', '');
  }

  function removeSaintOverride(index: number) {
    setContentOverrides((current) => ({ ...current, santi: (current.santi ?? previewData?.santi ?? []).filter((_, saintIndex) => saintIndex !== index) }));
    setContentStatus('idle');
    setContentMessage('');
  }

  function updateEvents(value: string) {
    setContentOverrides((current) => ({ ...current, avvenimenti: value.split('\n') }));
    setContentStatus('idle');
    setContentMessage('');
  }

  async function handleMediaFileChange(section: EditorialMediaSectionId, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const dataUrl = await readImageFile(file);
      updateMediaOverride(section, dataUrl);
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Impossibile usare questa immagine.');
    }
  }

  async function persistMediaDocument(nextOverrides: EditorialMediaOverrides, nextCrops: EditorialMediaCrops) {
    const overrides = sanitizeEditorialMediaOverrides(nextOverrides);
    const crops = sanitizeEditorialMediaCrops(nextCrops);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), EDITORIAL_MEDIA_REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch('/api/editorial-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), overrides, crops }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      const result = await response.json() as { overrides?: unknown; crops?: unknown };
      const savedOverrides = sanitizeEditorialMediaOverrides(result.overrides ?? overrides);
      const savedCrops = sanitizeEditorialMediaCrops(result.crops ?? crops);
      saveEditorialMediaDocument(date.trim(), { overrides: savedOverrides, crops: savedCrops });
      setMediaOverrides(savedOverrides);
      setMediaCrops(savedCrops);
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
    const sourcePhoto = normalizeEditorialMediaValue(previewData?.foto_autore_url);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
      setMediaStatus('error');
      setMediaMessage('Inserisci una data valida prima di attivare il disegno.');
      return;
    }

    if (!currentAuthor || !sourcePhoto) {
      setMediaStatus('error');
      setMediaMessage('Per questa data non è ancora disponibile una foto verificata dell’autore.');
      return;
    }

    setArtworkLoading(true);
    setMediaStatus('loading');
    setMediaMessage(`Cerco il disegno già pronto di ${currentAuthor}…`);
    const expectedArtwork = { dataIso, authorName: currentAuthor, sourceUrl: sourcePhoto };

    try {
      const artworkDataUrl = await resolveLocalAuthorArtwork(expectedArtwork, {
        onPreviewMissing: () => setMediaMessage('Nessun disegno pronto. Lo genero ora sul Mac…'),
        onGenerationStarted: () => setMediaMessage('Generazione del ritratto in corso…'),
        onGenerationInProgress: () => setMediaMessage('La generazione è già in corso. Attendo il risultato…'),
      });

      const nextOverrides = { ...mediaOverrides, autore: artworkDataUrl };
      const nextCrops = { ...mediaCrops };
      delete nextCrops.autore;
      delete nextCrops.tavola_autore;
      await persistMediaDocument(nextOverrides, nextCrops);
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

    if (!window.confirm(`Ripristinare la foto originale dell’autore per il ${date}?`)) return;

    setMediaStatus('loading');
    setMediaMessage('Ripristino la foto originale dell’autore…');
    const nextOverrides = { ...mediaOverrides };
    delete nextOverrides.autore;
    const nextCrops = { ...mediaCrops };
    delete nextCrops.autore;
    delete nextCrops.tavola_autore;

    try {
      await persistMediaDocument(nextOverrides, nextCrops);
      setMediaStatus('success');
      setMediaMessage('Foto originale ripristinata. Il disegno parcheggiato resta disponibile.');
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Ripristino della foto originale non riuscito.');
    }
  }

  async function handleSaveMedia() {
    const invalidField = MEDIA_FIELDS.find(({ id }) => {
      const value = mediaOverrides[id];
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
    setMediaMessage('Pubblico le immagini nella tavola condivisa…');

    try {
      await persistMediaDocument(mediaOverrides, mediaCrops);
      setMediaStatus('success');
      setMediaMessage('Immagini pubblicate in Supabase: ora valgono per tutti i visitatori.');
    } catch (error) {
      setMediaStatus('error');
      setMediaMessage(error instanceof Error ? error.message : 'Pubblicazione delle immagini non riuscita.');
    }
  }

  async function handleClearMedia() {
    if (!window.confirm(`Rimuovere tutte le immagini manuali del ${date}?`)) return;
    setMediaStatus('loading');
    setMediaMessage('Rimuovo le immagini dalla tavola condivisa…');

    try {
      const response = await fetch('/api/editorial-media', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: date.trim(), overrides: {}, crops: {} }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || `Errore ${response.status}`);
      }

      clearEditorialMediaOverrides(date.trim());
      setMediaOverrides({});
      setMediaCrops({});
      setMediaStatus('success');
      setMediaMessage('Immagini manuali rimosse dalla tavola condivisa.');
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
      const refreshedPreview = await refreshEditorPreview();
      if (refreshedPreview) setPreviewData(refreshedPreview);
      setContentStatus('success');
      setContentMessage('Contenuto pubblicato in Supabase: ora vale per tutti i visitatori.');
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

  return (
    <main className={`${garamond.className} editor-page min-h-screen bg-[#f8f6f0] px-5 py-10 text-[#2a2522]`}>
      <section className="editor-card mx-auto max-w-5xl rounded-[18px] border border-[#b5956a]/25 bg-[#fffdf6]/82 p-6 shadow-[0_24px_70px_-52px_rgba(42,37,34,0.42)] md:p-9">
        <div className="mb-3 flex items-center justify-between gap-4">
          <p className="text-xs font-bold uppercase tracking-[0.28em] text-[#9e2a2b]">Editor</p>
          <div className="flex items-center gap-3">
            <ThemeModeControl />
            <button
              className="editor-logout text-xs font-bold uppercase tracking-[0.14em] text-[#6f614d] underline decoration-[#b5956a]/60 underline-offset-4"
              type="button"
              onClick={() => void handleLogout()}
            >
              Esci
            </button>
          </div>
        </div>
        <h1 className="text-4xl font-bold leading-tight md:text-5xl">Direzione curatoriale del giorno</h1>
        <p className="editor-intro mt-4 max-w-2xl text-lg italic leading-relaxed text-[#5f5548]">
          Scegli prima la data, poi intervieni solo sul livello necessario: rigenera la giornata, sostituisci un’immagine oppure correggi singoli testi.
        </p>

        <nav className="editor-section-nav" aria-label="Sezioni dell’editor">
          <a href="#editor-section-day">
            <span className="editor-section-nav-index">01</span>
            <span>
              <strong>Giornata</strong>
              <small>Data e rigenerazione</small>
            </span>
          </a>
          <a href="#editor-section-media">
            <span className="editor-section-nav-index">02</span>
            <span>
              <strong>Immagini</strong>
              <small>Media e inquadrature</small>
            </span>
          </a>
          <a href="#editor-section-content">
            <span className="editor-section-nav-index">03</span>
            <span>
              <strong>Testi</strong>
              <small>Correzioni e override</small>
            </span>
          </a>
          <a href="#editor-section-site-status">
            <span className="editor-section-nav-index">04</span>
            <span>
              <strong>Stato del sito</strong>
              <small>Online e manutenzione</small>
            </span>
          </a>
        </nav>

        <section id="editor-section-site-status" className="editor-section editor-site-status" aria-labelledby="editor-site-status-title">
          <div className="editor-section-heading">
            <div className="editor-section-title-group">
              <span className="editor-section-number" aria-hidden="true">04</span>
              <div>
                <p className="editor-section-kicker">Controllo globale</p>
                <h2 id="editor-site-status-title">Stato del sito</h2>
                <p className="editor-section-description">Un solo stato per tutte le lingue pubbliche. Editor, Studio, Login e API restano disponibili.</p>
              </div>
            </div>
            <span className="editor-section-meta">Aggiornamento immediato</span>
          </div>
          <div className="editor-site-status-control">
            <div>
              <span className="editor-site-status-label">Stato attuale</span>
              <strong className={maintenanceEnabled === true ? 'is-maintenance' : maintenanceEnabled === false ? 'is-online' : 'is-unavailable'}>
                {maintenanceEnabled === true ? 'MANUTENZIONE' : maintenanceEnabled === false ? 'ONLINE' : maintenanceStatus === 'loading' ? 'VERIFICA…' : 'NON DISPONIBILE'}
              </strong>
            </div>
            <button
              type="button"
              className={maintenanceEnabled ? 'editor-media-clear' : 'editor-media-save'}
              disabled={maintenanceStatus === 'loading' || maintenanceStatus === 'saving' || maintenanceEnabled === null}
              onClick={() => void handleMaintenanceChange()}
            >
              <span>{maintenanceStatus === 'saving' ? 'Aggiornamento…' : maintenanceEnabled ? 'Rimetti online' : 'Attiva manutenzione'}</span>
            </button>
          </div>
          {maintenanceMessage ? <p className="editor-media-message is-error" role="status">{maintenanceMessage}</p> : null}
        </section>

        <section id="editor-section-day" className="editor-section editor-section-day" aria-labelledby="editor-section-day-title">
          <div className="editor-section-heading">
            <div className="editor-section-title-group">
              <span className="editor-section-number" aria-hidden="true">01</span>
              <div>
                <p className="editor-section-kicker">Scelta editoriale</p>
                <h2 id="editor-section-day-title">Giornata e selezione</h2>
                <p className="editor-section-description">Decidi la data, orienta la scelta dell’autore e rigenera l’intero contenuto quando serve.</p>
              </div>
            </div>
            <span className="editor-section-meta">Intervento globale</span>
          </div>

          <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
          <div className="grid gap-5 md:grid-cols-[180px_1fr]">
            <label className="block">
              <span className="editor-top-label mb-2 block text-sm font-bold uppercase tracking-[0.16em] text-[#6f614d]">Data</span>
              <input
                className="editor-top-input w-full rounded-xl border border-[#b5956a]/35 bg-[#f8f1df] px-4 py-3 text-lg outline-none transition focus:border-[#9e2a2b]"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>

            <label className="block">
              <span className="editor-top-label mb-2 block text-sm font-bold uppercase tracking-[0.16em] text-[#6f614d]">Autore da forzare</span>
              <input
                className="editor-top-input w-full rounded-xl border border-[#b5956a]/35 bg-[#f8f1df] px-4 py-3 text-lg outline-none transition focus:border-[#9e2a2b]"
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
                placeholder="Es. Simone Weil, Italo Calvino, Cristina Campo…"
              />
            </label>
          </div>

          <label className="block">
            <span className="editor-top-label mb-2 block text-sm font-bold uppercase tracking-[0.16em] text-[#6f614d]">Note curatoriale</span>
            <textarea
              className="editor-top-textarea min-h-36 w-full rounded-xl border border-[#b5956a]/35 bg-[#f8f1df] px-4 py-3 text-lg leading-relaxed outline-none transition focus:border-[#9e2a2b]"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Es. Voglio un taglio più filosofico e meno biografico; collega l’autore al tema della memoria e della responsabilità."
            />
          </label>

          <div className="flex flex-col gap-3 border-t border-[#b5956a]/20 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="editor-snapshot-note text-sm italic text-[#756957]">
              Prima della rigenerazione salvo una copia locale nel browser, così puoi ripristinarla.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                className="editor-secondary-action rounded-xl border border-[#756957]/35 bg-transparent px-5 py-3 text-sm font-bold uppercase tracking-[0.16em] text-[#5f5548] transition hover:border-[#9e2a2b]/45 disabled:cursor-not-allowed disabled:opacity-45"
                disabled={status === 'loading' || !hasSnapshot}
                type="button"
                onClick={handleRestore}
              >
                Ripristina copia
              </button>
              <button
                className="editor-primary-action rounded-xl border border-[#9e2a2b]/55 bg-[#9e2a2b] px-6 py-3 text-sm font-bold uppercase tracking-[0.16em] text-[#fffdf6] transition hover:bg-[#7f2223] disabled:cursor-wait disabled:opacity-55"
                disabled={status === 'loading'}
                type="submit"
              >
                {status === 'loading' ? 'Lavoro…' : 'Rigenera giorno'}
              </button>
            </div>
          </div>
          </form>

          {message ? (
            <div
              className={`editor-status-message mt-6 rounded-xl border px-4 py-3 text-base ${status === 'error' ? 'is-error' : ''} ${
                status === 'error'
                  ? 'border-[#9e2a2b]/30 bg-[#9e2a2b]/8 text-[#7f2223]'
                  : 'border-[#b5956a]/25 bg-[#f4eddb] text-[#5f5548]'
              }`}
            >
              {message}
            </div>
          ) : null}
        </section>

        <section id="editor-section-media" className="editor-media-panel editor-section" aria-labelledby="editor-media-title">
          <div className="editor-media-heading editor-section-heading">
            <div className="editor-section-title-group">
              <span className="editor-section-number" aria-hidden="true">02</span>
              <div>
                <p className="editor-media-kicker"><ImagePlus aria-hidden="true" /> Immagini e inquadrature</p>
                <h2 id="editor-media-title">Materiali della tavola</h2>
                <p className="editor-section-description">Sostituisci le immagini automatiche, prepara il ritratto dell’autore e regola le inquadrature senza toccare i testi.</p>
              </div>
            </div>
            <span className="editor-media-date-note">
              {previewLoading ? 'Leggo il giorno…' : previewData ? `Contenuto del ${date}` : 'Inserimento libero'}
            </span>
          </div>
          <p className="editor-media-intro">
            Le immagini pubblicate qui valgono per la data scelta e per tutti i visitatori. Il disegno dell’autore viene preparato automaticamente sul Mac e resta parcheggiato finché non scegli di attivarlo.
          </p>
          <div className="editor-media-note">
            <strong>Nota pratica.</strong> Dal pulsante “Cerca immagini” apri una ricerca, poi copia l’URL del file immagine; se il sito non offre un URL diretto, scarica l’immagine e usa “Carica file”.
          </div>

          <div className="editor-media-grid">
            {MEDIA_FIELDS.map((field) => {
              const value = mediaOverrides[field.id] ?? '';
              const query = mediaSearchQuery(field.id, previewData, author, date);
              const cropSource = field.id === 'autore'
                ? normalizeEditorialMediaValue(value) || normalizeEditorialMediaValue(previewData?.foto_autore_url)
                : '';
              const authorCrop = mediaCrops.autore ?? DEFAULT_EDITORIAL_MEDIA_CROP;
              return (
                <Fragment key={field.id}>
                  {field.id === 'autore' ? (
                    <div className="editor-grid-section-heading">
                      <p className="editor-grid-section-kicker">Immagine principale</p>
                      <h3>Ritratto dell’autore</h3>
                      <p>URL, upload, disegno preparato sul Mac e inquadratura della card principale.</p>
                    </div>
                  ) : field.id === 'santi' ? (
                    <div className="editor-grid-section-heading">
                      <p className="editor-grid-section-kicker">Immagini di supporto</p>
                      <h3>Altri elementi visivi</h3>
                      <p>Santi, opera, musica e foto astronomica possono essere sostituiti singolarmente.</p>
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
                          disabled={mediaStatus === 'loading' || artworkLoading || !normalizeEditorialMediaValue(previewData?.foto_autore_url)}
                          title="Attiva il disegno già preparato sul Mac per questa data"
                        >
                          <Sparkles aria-hidden="true" />
                          <span>{artworkLoading ? 'Attivo…' : 'Attiva disegno'}</span>
                        </button>
                      ) : null}
                      {field.id === 'autore' && normalizeEditorialMediaValue(mediaOverrides.autore) ? (
                        <button
                          type="button"
                          className="editor-media-artwork-action editor-media-original-action"
                          onClick={() => void handleRestoreOriginalAuthor()}
                          disabled={mediaStatus === 'loading' || artworkLoading}
                          title="Rimuovi l’immagine manuale e torna alla foto originale"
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
                        accept="image/*"
                        onChange={(event) => void handleMediaFileChange(field.id, event)}
                      />
                    </label>
                  </div>
                  {value ? (
                    <div className="editor-media-preview">
                      {/* eslint-disable-next-line @next/next/no-img-element -- editor previews accept author-supplied remote URLs and local data URLs */}
                      <img src={value} alt={`Anteprima: ${field.label}`} />
                      <button type="button" onClick={() => updateMediaOverride(field.id, '')}>Rimuovi</button>
                    </div>
                  ) : null}
                  {field.id === 'autore' && cropSource ? (
                    <MediaCropEditor
                      src={cropSource}
                      crop={authorCrop}
                      onChange={updateAuthorCrop}
                      onReset={() => resetMediaCrop('autore')}
                      title="Inquadratura card/home"
                      ariaLabel="Ritaglia il ritratto dell’autore per la card della home"
                      imageAlt="Anteprima del ritaglio dell’autore per la card della home"
                      zoomLabel="Zoom del ritratto dell’autore per la card"
                    />
                  ) : null}
                  </fieldset>
                </Fragment>
              );
            })}
          </div>

          {(normalizeEditorialMediaValue(mediaOverrides.autore) || normalizeEditorialMediaValue(previewData?.foto_autore_url)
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
                Questi controlli modificano solo il modo in cui il volto viene mostrato nella tavola. Le card della home, la foto dell’autore e le immagini originali restano invariate.
              </p>
              <div className="editor-table-crop-grid">
                {(normalizeEditorialMediaValue(mediaOverrides.autore) || normalizeEditorialMediaValue(previewData?.foto_autore_url)) ? (
                  <TableCropField
                    label="Autore nella tavola"
                    hint="Sposta il punto focale senza cambiare l’inquadratura della card autore nella home."
                    src={normalizeEditorialMediaValue(mediaOverrides.autore) || normalizeEditorialMediaValue(previewData?.foto_autore_url)}
                    crop={mediaCrops.tavola_autore ?? mediaCrops.autore ?? DEFAULT_EDITORIAL_MEDIA_CROP}
                    onChange={(crop) => updateMediaCrop('tavola_autore', crop)}
                    onReset={() => resetMediaCrop('tavola_autore')}
                    ariaLabel="Ritaglia il ritratto dell’autore nella tavola trascinando la foto"
                    imageAlt="Anteprima del ritaglio dell’autore nella tavola"
                    zoomLabel="Zoom del ritratto dell’autore nella tavola"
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

          <div className="editor-media-actions">
            <p>Le immagini manuali prendono il posto del risultato automatico nella home e nella tavola, per tutti i visitatori. Le inquadrature qui sopra riguardano solo la tavola.</p>
            <div>
              <button type="button" className="editor-media-clear" onClick={() => void handleClearMedia()} disabled={mediaStatus === 'loading' || artworkLoading || (!Object.keys(mediaOverrides).length && !Object.keys(mediaCrops).length)}>
                <RotateCcw aria-hidden="true" />
                <span>Svuota questa data</span>
              </button>
              <button type="button" className="editor-media-save" onClick={() => void handleSaveMedia()} disabled={mediaStatus === 'loading' || artworkLoading}>
                <Save aria-hidden="true" />
                <span>{artworkLoading ? 'Attivo…' : mediaStatus === 'loading' ? 'Pubblico…' : 'Pubblica immagini'}</span>
              </button>
            </div>
          </div>
          {mediaMessage ? (
            <p className={`editor-media-message ${mediaStatus === 'error' ? 'is-error' : 'is-success'}`} role="status">
              {mediaMessage}
            </p>
          ) : null}
        </section>

        <section id="editor-section-content" className="editor-content-panel editor-section" aria-labelledby="editor-content-title">
          <div className="editor-media-heading editor-section-heading">
            <div className="editor-section-title-group">
              <span className="editor-section-number" aria-hidden="true">03</span>
              <div>
                <p className="editor-media-kicker"><Save aria-hidden="true" /> Testi e contenuti</p>
                <h2 id="editor-content-title">Correzioni puntuali</h2>
                <p className="editor-section-description">Modifica solo il testo che vuoi sostituire: tutto ciò che lasci invariato continua a seguire la generazione automatica.</p>
              </div>
            </div>
            <span className="editor-media-date-note">Override condivisi per la data</span>
          </div>
          <p className="editor-media-intro">
            Le modifiche pubblicate valgono per tutti i visitatori. Quando cambi testo o autore della citazione, la vecchia fonte viene rimossa se non ne inserisci una nuova.
          </p>

          <div className="editor-content-grid">
            <div className="editor-grid-section-heading">
              <p className="editor-grid-section-kicker">Voce del giorno</p>
              <h3>Autore e citazione</h3>
              <p>Correggi la descrizione biografica o la citazione senza rigenerare l’intera giornata.</p>
            </div>
            <fieldset className="editor-content-field editor-content-field-wide">
              <legend>Autore del giorno</legend>
              <label>
                <span>Breve descrizione</span>
                <textarea
                  className="editor-content-input editor-content-textarea"
                  value={contentOverrides.breve_descrizione ?? previewData?.breve_descrizione ?? ''}
                  onChange={(event) => updateAuthorDescription(event.target.value)}
                />
              </label>
              <p className="editor-content-hint">Puoi correggere o completare il testo biografico mostrato nella tavola.</p>
            </fieldset>

            <fieldset className="editor-content-field editor-content-field-wide">
              <legend>Citazione</legend>
              <label>
                <span>Testo</span>
                <textarea
                  className="editor-content-input editor-content-textarea"
                  value={contentOverrides.citazione?.testo ?? previewData?.citazione?.testo ?? ''}
                  onChange={(event) => updateContentOverride('citazione', 'testo', event.target.value)}
                />
              </label>
              <div className="editor-content-two-columns">
                <label>
                  <span>Autore</span>
                  <input
                    className="editor-content-input"
                    value={contentOverrides.citazione?.autore ?? previewData?.citazione?.autore ?? ''}
                    onChange={(event) => updateContentOverride('citazione', 'autore', event.target.value)}
                  />
                </label>
                <label>
                  <span>Fonte</span>
                  <input
                    className="editor-content-input"
                    value={contentOverrides.citazione?.fonte ?? previewData?.citazione?.fonte ?? ''}
                    onChange={(event) => updateContentOverride('citazione', 'fonte', event.target.value)}
                    placeholder="Lascia vuoto per rimuovere la fonte"
                  />
                </label>
              </div>
            </fieldset>

            <div className="editor-grid-section-heading">
              <p className="editor-grid-section-kicker">Segni del calendario</p>
              <h3>Parola ed eventi</h3>
              <p>Intervieni sulla parola del giorno o sulle righe di “Accadde oggi”.</p>
            </div>
            <fieldset className="editor-content-field">
              <legend>Parola del giorno</legend>
              <label>
                <span>Parola</span>
                <input
                  className="editor-content-input"
                  value={contentOverrides.parola_giorno?.parola ?? previewData?.parola_giorno?.parola ?? ''}
                  onChange={(event) => updateContentOverride('parola_giorno', 'parola', event.target.value)}
                />
              </label>
              <label>
                <span>Etimologia</span>
                <input
                  className="editor-content-input"
                  value={contentOverrides.parola_giorno?.etimologia ?? previewData?.parola_giorno?.etimologia ?? ''}
                  onChange={(event) => updateContentOverride('parola_giorno', 'etimologia', event.target.value)}
                />
              </label>
              <label>
                <span>Definizione</span>
                <textarea
                  className="editor-content-input editor-content-textarea"
                  value={contentOverrides.parola_giorno?.definizione ?? previewData?.parola_giorno?.definizione ?? ''}
                  onChange={(event) => updateContentOverride('parola_giorno', 'definizione', event.target.value)}
                />
              </label>
              <label>
                <span>Esempio</span>
                <textarea
                  className="editor-content-input editor-content-textarea editor-content-textarea-compact"
                  value={contentOverrides.parola_giorno?.esempio ?? previewData?.parola_giorno?.esempio ?? ''}
                  onChange={(event) => updateContentOverride('parola_giorno', 'esempio', event.target.value)}
                />
              </label>
              <label>
                <span>Nota</span>
                <textarea
                  className="editor-content-input editor-content-textarea editor-content-textarea-compact"
                  value={contentOverrides.parola_giorno?.nota ?? previewData?.parola_giorno?.nota ?? ''}
                  onChange={(event) => updateContentOverride('parola_giorno', 'nota', event.target.value)}
                />
              </label>
            </fieldset>

            <fieldset className="editor-content-field">
              <legend>Accadde oggi</legend>
              <label>
                <span>Un evento per riga</span>
                <textarea
                  className="editor-content-input editor-content-textarea editor-content-events"
                  value={contentOverrides.avvenimenti?.join('\n') ?? previewData?.avvenimenti?.join('\n') ?? ''}
                  onChange={(event) => updateEvents(event.target.value)}
                />
              </label>
              <p className="editor-content-hint">Le righe vuote vengono ignorate quando pubblichi.</p>
            </fieldset>

            <div className="editor-grid-section-heading">
              <p className="editor-grid-section-kicker">Letture</p>
              <h3>Poesia e passaggio biblico</h3>
              <p>Rivedi i testi letterari e spirituali mantenendo separati testo, fonte e nota curatoriale.</p>
            </div>
            <fieldset className="editor-content-field editor-content-field-wide">
              <legend>Santo del giorno</legend>
              {(contentOverrides.santi ?? previewData?.santi ?? []).slice(0, 4).map((saint, index) => (
                <div className="editor-content-saint" key={`saint-${index}`}>
                  <div className="editor-content-two-columns">
                    <label><span>Nome</span><input className="editor-content-input" value={saint.nome} onChange={(event) => updateSaintOverride(index, 'nome', event.target.value)} /></label>
                    <label><span>Ruolo</span><input className="editor-content-input" value={saint.ruolo} onChange={(event) => updateSaintOverride(index, 'ruolo', event.target.value)} /></label>
                  </div>
                  <label><span>Anni</span><input className="editor-content-input" value={saint.anni} onChange={(event) => updateSaintOverride(index, 'anni', event.target.value)} /></label>
                  <label><span>Biografia</span><textarea className="editor-content-input editor-content-textarea editor-content-textarea-compact" value={saint.biografia} onChange={(event) => updateSaintOverride(index, 'biografia', event.target.value)} /></label>
                  <button type="button" className="editor-media-clear" onClick={() => removeSaintOverride(index)}>Rimuovi</button>
                </div>
              ))}
              <button type="button" className="editor-media-save" disabled={(contentOverrides.santi?.length ?? previewData?.santi?.length ?? 0) >= 4} onClick={addSaintOverride}>Aggiungi santo</button>
              <p className="editor-content-hint">Massimo 4 santi. Gli elementi completamente vuoti vengono ignorati al salvataggio.</p>
            </fieldset>
            <fieldset className="editor-content-field editor-content-field-wide">
              <legend>Poesia</legend>
              <label>
                <span>Testo</span>
                <textarea
                  className="editor-content-input editor-content-textarea editor-content-poem"
                  value={contentOverrides.poesia?.testo ?? previewData?.poesia?.testo ?? ''}
                  onChange={(event) => updateContentOverride('poesia', 'testo', event.target.value)}
                />
              </label>
              <div className="editor-content-two-columns">
                <label>
                  <span>Autore</span>
                  <input
                    className="editor-content-input"
                    value={contentOverrides.poesia?.autore ?? previewData?.poesia?.autore ?? ''}
                    onChange={(event) => updateContentOverride('poesia', 'autore', event.target.value)}
                  />
                </label>
                <label>
                  <span>Fonte</span>
                  <input
                    className="editor-content-input"
                    value={contentOverrides.poesia?.fonte ?? previewData?.poesia?.fonte ?? ''}
                    onChange={(event) => updateContentOverride('poesia', 'fonte', event.target.value)}
                  />
                </label>
              </div>
              <label>
                <span>Nota curatoriale</span>
                <textarea
                  className="editor-content-input editor-content-textarea editor-content-textarea-compact"
                  value={contentOverrides.poesia?.nota ?? previewData?.poesia?.nota ?? ''}
                  onChange={(event) => updateContentOverride('poesia', 'nota', event.target.value)}
                />
              </label>
            </fieldset>

            <fieldset className="editor-content-field editor-content-field-wide">
              <legend>Passaggio biblico</legend>
              <label>
                <span>Testo</span>
                <textarea
                  className="editor-content-input editor-content-textarea editor-content-poem"
                  value={contentOverrides.bibbia?.testo ?? previewData?.bibbia?.testo ?? ''}
                  onChange={(event) => updateContentOverride('bibbia', 'testo', event.target.value)}
                />
              </label>
              <div className="editor-content-two-columns">
                <label>
                  <span>Fonte</span>
                  <input
                    className="editor-content-input"
                    value={contentOverrides.bibbia?.fonte ?? previewData?.bibbia?.fonte ?? ''}
                    onChange={(event) => updateContentOverride('bibbia', 'fonte', event.target.value)}
                  />
                </label>
                <label>
                  <span>Nota</span>
                  <input
                    className="editor-content-input"
                    value={contentOverrides.bibbia?.nota ?? previewData?.bibbia?.nota ?? ''}
                    onChange={(event) => updateContentOverride('bibbia', 'nota', event.target.value)}
                  />
                </label>
              </div>
            </fieldset>
          </div>

          <p className="editor-content-note">
            Cielo ed effemeridi restano calcolati automaticamente dalla data e dalla posizione scelta dal visitatore.
          </p>
          <div className="editor-media-actions">
            <p>Puoi tornare al testo generato in qualsiasi momento, rimuovendo gli override della data.</p>
            <div>
              <button type="button" className="editor-media-clear" onClick={() => void handleClearContent()} disabled={contentStatus === 'loading'}>
                <RotateCcw aria-hidden="true" />
                <span>Ripristina automatico</span>
              </button>
              <button type="button" className="editor-media-save" onClick={() => void handleSaveContent()} disabled={contentStatus === 'loading'}>
                <Save aria-hidden="true" />
                <span>{contentStatus === 'loading' ? 'Pubblico…' : 'Pubblica contenuti'}</span>
              </button>
            </div>
          </div>
          {contentMessage ? (
            <p className={`editor-media-message ${contentStatus === 'error' ? 'is-error' : 'is-success'}`} role="status">
              {contentMessage}
            </p>
          ) : null}
        </section>
      </section>
    </main>
  );
}
