'use client';

import { Fragment, useState, useRef, type ChangeEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { ChevronDown, ExternalLink, RotateCcw, Sparkles, Upload } from 'lucide-react';
import type { DatiTaccuino } from '@/lib/types';
import type { ArchivePortraitPosition } from '@/lib/archive-portrait-position';
import { EDITORIAL_MEDIA_FIELDS } from '@/lib/editorial-order';
import {
  DEFAULT_EDITORIAL_MEDIA_CROP, getEditorialMediaCropImageStyle, getEditorialAuthorImage,
  getEditorialAuthorManualSource, getEditorialAuthorSource, hasEditorialAuthorArtwork,
  normalizeEditorialMediaAttribution, normalizeEditorialMediaValue,
  type EditorialMediaCrop, type EditorialMediaCropId, type EditorialMediaCrops,
  type EditorialMediaAttributionId, type EditorialMediaOverrides, type EditorialMediaFieldId,
} from '@/lib/editorial-media';
import ArchivePortraitPositionEditor from './ArchivePortraitPositionEditor';
import { EditorPanelHeader } from './EditorShell';
import { EditorPublicationActions } from './EditorPublicationActions';
import styles from '../editorMediaShare.module.css';

type MediaPreviewData = DatiTaccuino & { keyword_arte_en?: string | null };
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

function mediaSearchQuery(id: EditorialMediaFieldId, preview: MediaPreviewData | null, author: string, date: string) {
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


export function EditorMediaPanel({ date, author, previewData, previewLoading, mediaOverrides, mediaCrops,
  saintImageSource, poetImageSource, busy, artworkLoading, unsaved, message,
  updateMediaOverride, updateSaintArtworkAttribution, updateMediaCrop, updateArchivePosition,
  resetMediaCrop, handleMediaFileChange, handleActivateAuthorArtwork, handleRestoreOriginalAuthor,
  onSave, onReset,
}: {
  date: string; author: string; previewData: MediaPreviewData | null; previewLoading: boolean;
  mediaOverrides: EditorialMediaOverrides; mediaCrops: EditorialMediaCrops;
  saintImageSource: string; poetImageSource: string; busy: boolean; artworkLoading: boolean; unsaved: boolean;
  message: { tone: 'success' | 'error'; text: string } | null;
  updateMediaOverride: (id: EditorialMediaFieldId, value: string) => void;
  updateSaintArtworkAttribution: (id: EditorialMediaAttributionId, value: string) => void;
  updateMediaCrop: (id: Exclude<EditorialMediaCropId, 'autore_archivio'>, crop: EditorialMediaCrop) => void;
  updateArchivePosition: (position: ArchivePortraitPosition) => void;
  resetMediaCrop: (id: Exclude<EditorialMediaCropId, 'autore_archivio'>) => void;
  handleMediaFileChange: (id: EditorialMediaFieldId, event: ChangeEvent<HTMLInputElement>) => void;
  handleActivateAuthorArtwork: () => void; handleRestoreOriginalAuthor: () => void;
  onSave: () => void; onReset: () => void;
}) {
  const [openGroup, setOpenGroup] = useState<string | null>('figure');
  const updateAuthorCrop = (crop: EditorialMediaCrop) => updateMediaCrop('autore', crop);
  const groups = [
    { id: 'figure', title: 'Figura del giorno', description: 'Foto sorgente, disegno e inquadrature Home, Tavola e Archivio.', fields: ['autore'] },
    { id: 'reading', title: 'Santo e Poesia', description: 'Immagini della giornata, crediti e inquadrature nella Tavola.', fields: ['santi', 'poesia'] },
    { id: 'other', title: 'Altre immagini', description: 'Opera del giorno, copertina musicale e fotografia astronomica.', fields: ['opera', 'musica', 'apod'] },
  ];
  function resourcePresent(id: string) {
    if (id === 'autore') return !!getEditorialAuthorImage(mediaOverrides, previewData?.foto_autore_url);
    if (id === 'santi') return !!(normalizeEditorialMediaValue(mediaOverrides.santi) || saintImageSource);
    if (id === 'poesia') return !!poetImageSource;
    return !!normalizeEditorialMediaValue(mediaOverrides[id as EditorialMediaFieldId]);
  }
  return <section id="editor-section-media" className="editor-media-panel editor-section" aria-label="Media">
    <EditorPanelHeader title="Media" description="Immagini, disegni e inquadrature della giornata."
      aside={<span>{unsaved ? 'Modifiche non salvate · Media' : previewLoading ? 'Lettura…' : date}</span>} />
    <p className="editor-media-intro">Le immagini pubblicate valgono per la data scelta e per tutti i visitatori. Il disegno viene preparato sul Mac e resta disponibile finché scegli di attivarlo.</p>
    <p className="editor-media-note">Da “Cerca immagini” copia l’URL diretto del file; in alternativa scaricalo e usa “Carica file”.</p>
    <fieldset className={styles.fields} disabled={busy}>
      {groups.map(group => {
        const open = openGroup === group.id;
        const count = group.fields.filter(resourcePresent).length;
        return <section key={group.id} className={styles.group}>
          <button type="button" className={styles.groupButton} aria-expanded={open} aria-controls={`editor-media-${group.id}`}
            onClick={() => setOpenGroup(open ? null : group.id)}>
            <span><strong>{group.title}</strong><small>{group.description}</small></span>
            <span className={styles.resourceCount}>{count}/{group.fields.length} risorse</span>
            <ChevronDown aria-hidden="true" className={open ? styles.openChevron : undefined} />
          </button>
          <div id={`editor-media-${group.id}`} hidden={!open}>
            <div className={`${styles.mediaGrid} ${group.id === 'figure' ? styles.figureGrid : ''}`}>
              {MEDIA_FIELDS.filter(field => group.fields.includes(field.id)).map(field => {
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
                          disabled={busy || !getEditorialAuthorSource(mediaOverrides, previewData?.foto_autore_url)}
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
                          disabled={busy}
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
                {field.id === 'autore' && getEditorialAuthorImage(mediaOverrides, previewData?.foto_autore_url) ? (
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
                {field.id === 'santi' && (normalizeEditorialMediaValue(mediaOverrides.santi) || saintImageSource) ? (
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
                {field.id === 'poesia' && poetImageSource ? (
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
                  </fieldset>
                </Fragment>
              );
              })}
            </div>
          </div>
        </section>;
      })}
    </fieldset>
    <EditorPublicationActions scope="media" busy={busy} unsaved={unsaved} message={message} onSave={onSave} onReset={onReset} />
  </section>;
}
