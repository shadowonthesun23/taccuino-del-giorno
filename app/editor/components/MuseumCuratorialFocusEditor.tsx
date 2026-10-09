'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MuseumObservationIris } from '@/components/ui/MuseumGuidedObservation';
import type { MuseumCuratorialDetail } from '@/lib/museum-curatorial-archive';
import {
  areCuratorialPreviewEllipsesCoincident,
  editCuratorialPreviewEllipse,
  geometryForCuratorialIrisEdit,
  getCuratorialMuseumPreviewComposition,
  getCuratorialPreviewEllipseSize,
  getCuratorialPreviewIrisRadii,
  getCuratorialPreviewMaxWidth,
  getNormalizedPreviewPoint,
  type PreviewEdit,
  type PreviewGeometry,
  type PreviewHandle,
  type PreviewPoint,
} from '@/lib/museum-curatorial-preview';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import type { SeasonalArtwork } from '@/lib/seasonal-artwork';
import styles from './MuseumCuratorialArchive.module.css';

const HANDLES: Array<{ id: PreviewHandle; label: string; x: number; y: number }> = [
  { id: 'nw', label: 'alto a sinistra', x: -1, y: -1 },
  { id: 'n', label: 'alto', x: 0, y: -1 },
  { id: 'ne', label: 'alto a destra', x: 1, y: -1 },
  { id: 'e', label: 'destra', x: 1, y: 0 },
  { id: 'se', label: 'basso a destra', x: 1, y: 1 },
  { id: 's', label: 'basso', x: 0, y: 1 },
  { id: 'sw', label: 'basso a sinistra', x: -1, y: 1 },
  { id: 'w', label: 'sinistra', x: -1, y: 0 },
];

type Drag = {
  pointerId: number;
  edit: PreviewEdit;
  start: PreviewPoint;
  initial: PreviewGeometry;
  ellipse: MuseumCuratorialDetail['focus'];
  last: PreviewGeometry;
};
type NumberField = 'focusX' | 'focusY' | 'radiusX' | 'radiusY' | 'irisX' | 'irisY';

function copyGeometry(detail: PreviewGeometry): PreviewGeometry {
  return { focus: { ...detail.focus }, irisRadii: detail.irisRadii ? { ...detail.irisRadii } : undefined };
}

function sameGeometry(a: PreviewGeometry, b: PreviewGeometry) {
  return a.focus.focusX === b.focus.focusX && a.focus.focusY === b.focus.focusY
    && a.focus.radiusX === b.focus.radiusX && a.focus.radiusY === b.focus.radiusY
    && a.irisRadii?.radiusX === b.irisRadii?.radiusX && a.irisRadii?.radiusY === b.irisRadii?.radiusY;
}

export function MuseumCuratorialFocusEditor({ detail, savedDetail, artwork, referenceImageStale, disabled = false, onChange, onAlignReferenceImage }: {
  detail: MuseumCuratorialDetail;
  savedDetail?: MuseumCuratorialDetail;
  artwork: SeasonalArtwork;
  referenceImageStale: boolean;
  disabled?: boolean;
  onChange: (geometry: PreviewGeometry) => void;
  onAlignReferenceImage: (width: number, height: number) => void;
}) {
  const [loadedImage, setLoadedImage] = useState<{ src: string; width: number; height: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [mode, setMode] = useState<'edit' | 'museum'>('edit');
  const [undoStack, setUndoStack] = useState<PreviewGeometry[]>([]);
  const [numberDrafts, setNumberDrafts] = useState<Partial<Record<NumberField, string>>>({});
  const [dragGeometry, setDragGeometry] = useState<PreviewGeometry | null>(null);
  const [stageWidth, setStageWidth] = useState(0);
  const [initialGeometry] = useState(() => copyGeometry(detail));
  const drag = useRef<Drag | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const isLoaded = loadedImage?.src === artwork.imageUrl;
  const imageWidth = isLoaded ? loadedImage.width : detail.referenceImage.width;
  const imageHeight = isLoaded ? loadedImage.height : detail.referenceImage.height;
  const displayedGeometry = dragGeometry ?? detail;
  const iris = getCuratorialPreviewIrisRadii(displayedGeometry);
  const irisSize = getCuratorialPreviewEllipseSize(iris);
  const focusSize = getCuratorialPreviewEllipseSize(displayedGeometry.focus);
  const cameraIrisCoincident = areCuratorialPreviewEllipsesCoincident(displayedGeometry);
  const baseline = savedDetail ? copyGeometry(savedDetail) : initialGeometry;
  const composition = getCuratorialMuseumPreviewComposition(imageWidth, imageHeight, detail.focus);
  const source = detail.sources[0];
  const observation: MuseumGuidedObservation = {
    artworkId: detail.artworkId,
    title: detail.title,
    note: detail.note,
    evidence: detail.evidence,
    sourceLabel: source?.label ?? '',
    sourceUrl: source?.url ?? '',
    focus: detail.focus,
    ...(detail.irisRadii ? { irisRadii: detail.irisRadii } : {}),
    referenceImage: detail.referenceImage,
  };

  useEffect(() => {
    const image = new Image();
    image.onload = () => setLoadedImage({ src: artwork.imageUrl, width: image.naturalWidth, height: image.naturalHeight });
    image.src = artwork.imageUrl;
    return () => { image.onload = null; };
  }, [artwork.imageUrl]);

  useEffect(() => {
    if (mode !== 'museum' || !stageRef.current) return;
    const stage = stageRef.current;
    const observer = new ResizeObserver(([entry]) => setStageWidth(entry.contentRect.width));
    observer.observe(stage);
    return () => observer.disconnect();
  }, [mode]);

  const commit = (next: PreviewGeometry) => {
    const previous = copyGeometry(detail);
    if (sameGeometry(previous, next)) return;
    setUndoStack((stack) => [...stack.slice(-49), previous]);
    onChange(next);
  };

  const pointFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const image = imageRef.current;
    return image ? getNormalizedPreviewPoint(event.clientX, event.clientY, image.getBoundingClientRect()) : null;
  };

  const resultForPointer = (active: Drag, current: PreviewPoint) => {
    const distance = Math.hypot(current.focusX - active.start.focusX, current.focusY - active.start.focusY);
    const isClick = active.edit.kind === 'draw' && distance < 0.006;
    const ellipse = isClick
      ? editCuratorialPreviewEllipse(active.ellipse, { kind: 'move' }, { focusX: active.ellipse.focusX, focusY: active.ellipse.focusY }, current)
      : editCuratorialPreviewEllipse(active.ellipse, active.edit, active.start, current);
    return geometryForCuratorialIrisEdit(active.initial, ellipse);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || !isLoaded || event.button !== 0 || drag.current) return;
    const point = pointFromPointer(event);
    if (!point) return;
    const target = event.target instanceof Element ? event.target : null;
    const handle = target?.closest('[data-preview-handle]')?.getAttribute('data-preview-handle') as PreviewHandle | null;
    const edit: PreviewEdit = handle ? { kind: 'resize', handle }
      : target?.closest('[data-preview-ellipse]') ? { kind: 'move' } : { kind: 'draw' };
    const initial = copyGeometry(detail);
    drag.current = {
      pointerId: event.pointerId, edit, start: point, initial,
      ellipse: { ...detail.focus, ...getCuratorialPreviewIrisRadii(detail) }, last: initial,
    };
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const point = pointFromPointer(event);
    if (!point) return;
    const next = resultForPointer(active, point);
    if (sameGeometry(active.last, next)) return;
    active.last = next;
    setDragGeometry(next);
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const point = pointFromPointer(event);
    const final = point ? resultForPointer(active, point) : active.last;
    drag.current = null;
    setDragGeometry(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (sameGeometry(active.initial, final)) return;
    setUndoStack((stack) => [...stack.slice(-49), active.initial]);
    onChange(final);
  };

  const handlePointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragGeometry(null);
  };

  const handleArrow = (event: KeyboardEvent<HTMLElement>, handle?: PreviewHandle) => {
    if (disabled) return;
    const step = event.shiftKey ? 0.01 : 0.001;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const start = handle ? {
      focusX: detail.focus.focusX + (handle.includes('w') ? -iris.radiusX : handle.includes('e') ? iris.radiusX : 0),
      focusY: detail.focus.focusY + (handle.includes('n') ? -iris.radiusY : handle.includes('s') ? iris.radiusY : 0),
    } : { focusX: detail.focus.focusX, focusY: detail.focus.focusY };
    const ellipse = editCuratorialPreviewEllipse(
      { ...detail.focus, ...iris }, handle ? { kind: 'resize', handle } : { kind: 'move' },
      start, { focusX: start.focusX + dx, focusY: start.focusY + dy },
    );
    commit(geometryForCuratorialIrisEdit(detail, ellipse));
  };

  const changeNumber = (field: NumberField, raw: string) => {
    if (!raw && (field === 'irisX' || field === 'irisY')) { commit({ focus: detail.focus, irisRadii: undefined }); return; }
    if (!raw) return;
    const value = Number(raw);
    if (!Number.isFinite(value)) return;
    if (field === 'focusX' || field === 'focusY') {
      const nextCenter = field === 'focusX'
        ? { focusX: Math.min(1 - iris.radiusX, Math.max(iris.radiusX, value)), focusY: detail.focus.focusY }
        : { focusX: detail.focus.focusX, focusY: Math.min(1 - iris.radiusY, Math.max(iris.radiusY, value)) };
      const next = geometryForCuratorialIrisEdit(detail, { ...detail.focus, ...iris, ...nextCenter });
      commit({ ...next, irisRadii: detail.irisRadii });
      return;
    }
    if (field === 'irisX' || field === 'irisY') {
      const axis = field === 'irisX' ? 'radiusX' : 'radiusY';
      const center = field === 'irisX' ? detail.focus.focusX : detail.focus.focusY;
      const radius = Math.min(0.5, center, 1 - center, Math.max(0.001, value));
      commit(geometryForCuratorialIrisEdit(detail, { ...detail.focus, ...iris, [axis]: radius }));
      return;
    }
    const maximum = field === 'radiusX'
      ? Math.min(0.5, detail.focus.focusX, 1 - detail.focus.focusX)
      : Math.min(0.5, detail.focus.focusY, 1 - detail.focus.focusY);
    commit({ focus: { ...detail.focus, [field]: Math.min(maximum, Math.max(iris[field], value)) }, irisRadii: detail.irisRadii });
  };

  const numberValue = (field: NumberField) => numberDrafts[field] ?? (
    field === 'irisX' ? (displayedGeometry.irisRadii ? String(Number(displayedGeometry.irisRadii.radiusX.toFixed(3))) : '')
      : field === 'irisY' ? (displayedGeometry.irisRadii ? String(Number(displayedGeometry.irisRadii.radiusY.toFixed(3))) : '')
        : String(Number(displayedGeometry.focus[field].toFixed(3)))
  );
  const numberInput = (field: NumberField) => ({
    value: numberValue(field),
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setNumberDrafts((drafts) => ({ ...drafts, [field]: event.target.value })),
    onBlur: () => {
      const raw = numberDrafts[field];
      if (raw !== undefined) changeNumber(field, raw);
      setNumberDrafts((drafts) => { const next = { ...drafts }; delete next[field]; return next; });
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.currentTarget.blur(); },
  });

  return (
    <div className={`${styles.focusWorkbench} ${disabled ? styles.focusWorkbenchDisabled : ''}`} aria-disabled={disabled}>
      <div className={styles.previewToolbar}>
        <div className={styles.previewModes} role="group" aria-label="Modalità anteprima">
          <button type="button" disabled={disabled} className={mode === 'edit' ? styles.previewModeActive : styles.previewMode} onClick={() => setMode('edit')} aria-pressed={mode === 'edit'}>Disegna l’iride</button>
          <button type="button" disabled={disabled} className={mode === 'museum' ? styles.previewModeActive : styles.previewMode} onClick={() => setMode('museum')} aria-pressed={mode === 'museum'}>Vista Museo</button>
        </div>
        <div className={styles.previewActions}>
          {mode === 'edit' ? <button type="button" disabled={disabled} onClick={() => setZoomed((value) => !value)} aria-pressed={zoomed}>{zoomed ? 'Adatta l’immagine' : 'Ingrandisci anteprima'}</button> : null}
          {referenceImageStale ? <button type="button" disabled={disabled || !isLoaded} onClick={() => onAlignReferenceImage(imageWidth, imageHeight)}>Riallinea riferimento</button> : null}
          <button type="button" disabled={disabled || !undoStack.length} onClick={() => { const last = undoStack.at(-1); if (!last) return; setUndoStack((stack) => stack.slice(0, -1)); onChange(last); }}>Annulla</button>
          <button type="button" disabled={disabled || sameGeometry(detail, baseline)} onClick={() => commit(copyGeometry(baseline))}>Ripristina</button>
        </div>
      </div>

      {mode === 'edit' ? (
        <>
          <p className={styles.previewInstruction}>Trascina sul dipinto per disegnare l’iride. Trascina l’ovale per spostarlo o usa le otto maniglie per regolarlo. Le frecce muovono la selezione di 0,001; Maiusc + freccia di 0,01.</p>
          <div className={`${styles.previewImageFrame} ${zoomed ? styles.previewImageFrameZoomed : ''}`}>
            <div
              className={styles.previewArtwork}
              style={{ width: `${getCuratorialPreviewMaxWidth(imageWidth, imageHeight, zoomed ? 900 : 520)}px`, maxWidth: zoomed ? 'none' : '100%', aspectRatio: `${imageWidth} / ${imageHeight}` }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={handlePointerCancel}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- selected catalog WebP must match the Museum asset */}
              <img ref={imageRef} src={artwork.imageUrl} alt={`Anteprima focale: ${artwork.title}`} loading="lazy" draggable={false} onDragStart={(event) => event.preventDefault()} onLoad={(event) => setLoadedImage({ src: artwork.imageUrl, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} style={{ visibility: isLoaded ? 'visible' : 'hidden' }} />
              {isLoaded ? <>
                <span className={`${styles.focusMarker} ${cameraIrisCoincident ? styles.focusMarkerCoincident : ''}`} style={{ left: `${displayedGeometry.focus.focusX * 100}%`, top: `${displayedGeometry.focus.focusY * 100}%`, width: `${focusSize.width}%`, height: `${focusSize.height}%` }} aria-hidden="true" />
                <button type="button" disabled={disabled} className={styles.irisMarker} data-preview-ellipse aria-label="Sposta l’iride con le frecce o trascinando" onKeyDown={(event) => handleArrow(event)} style={{ left: `${displayedGeometry.focus.focusX * 100}%`, top: `${displayedGeometry.focus.focusY * 100}%`, width: `${irisSize.width}%`, height: `${irisSize.height}%` }} />
                {HANDLES.map((handle) => <button
                  type="button" key={handle.id} disabled={disabled} data-preview-handle={handle.id}
                  className={styles.irisHandle}
                  aria-label={`Regola l’iride: ${handle.label}`}
                  title={`Regola ${handle.label} · frecce per passi fini`}
                  onKeyDown={(event) => handleArrow(event, handle.id)}
                  style={{ left: `${(displayedGeometry.focus.focusX + handle.x * iris.radiusX) * 100}%`, top: `${(displayedGeometry.focus.focusY + handle.y * iris.radiusY) * 100}%` }}
                />)}
              </> : null}
            </div>
          </div>
          <div className={styles.previewLegend}><span><i className={styles.irisLegendMark} /> Iride visiva</span><span><i className={styles.focusLegendMark} /> {cameraIrisCoincident ? 'Area camera · coincidente con l’iride' : 'Area camera'}</span><small>Le modifiche restano locali fino a «Salva».</small></div>
        </>
      ) : (
        <div className={styles.museumPreview}>
          <p className={styles.previewInstruction}>Simulazione desktop 1440 × 900: posa calcolata dal Museo e stessa vignettatura dell’opera. La sala reale si adatta alla finestra e alle targhette presenti.</p>
          <div className={styles.museumPreviewViewport} ref={stageRef}>
            {composition && isLoaded ? <div className={styles.museumPreviewStage} style={{ height: `${composition.height * stageWidth / composition.width}px` }}>
              <div className={styles.museumPreviewScene} style={{ transform: `scale(${stageWidth / composition.width})` }}>
                <div className={styles.museumPreviewRoom} />
                <div className={styles.museumPreviewCamera} style={{ transform: `translate(${composition.pose.x}px, ${composition.pose.y}px) scale(${composition.pose.scale})` }}>
                  <div className={styles.museumPreviewArtwork} style={{ left: composition.image.x, top: composition.image.y, width: composition.image.width, height: composition.image.height }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- same catalog asset as the editable preview */}
                    <img src={artwork.imageUrl} alt="" draggable={false} />
                    <MuseumObservationIris detail={observation} active />
                  </div>
                </div>
                <div className={styles.museumPreviewPanel} style={{ left: composition.panel.x, top: composition.panel.y, width: composition.panel.width, height: composition.panel.height }}>
                  <small>OSSERVAZIONE GUIDATA</small><strong>{detail.title || artwork.title}</strong><p>{detail.note}</p>
                </div>
              </div>
            </div> : <p className={styles.museumPreviewUnavailable}>{isLoaded ? 'Questa geometria non consente l’inquadratura guidata nella simulazione desktop.' : 'Caricamento dell’immagine…'}</p>}
          </div>
        </div>
      )}

      <details className={styles.preciseFields}>
        <summary>Regolazioni precise</summary>
        <div className={styles.fieldPair}>
          {(['focusX', 'focusY', 'radiusX', 'radiusY'] as const).map((key) => <label key={key}><span>{key}</span><input type="number" disabled={disabled} min={key.startsWith('radius') ? 0.001 : 0} max={key.startsWith('radius') ? 0.5 : 1} step="0.001" {...numberInput(key)} /></label>)}
        </div>
        <div className={styles.fieldPair}>
          <label><span>Raggio iride X (facoltativo)</span><input type="number" disabled={disabled} min="0.001" max="0.5" step="0.001" {...numberInput('irisX')} /></label>
          <label><span>Raggio iride Y (facoltativo)</span><input type="number" disabled={disabled} min="0.001" max="0.5" step="0.001" {...numberInput('irisY')} /></label>
        </div>
      </details>
    </div>
  );
}
