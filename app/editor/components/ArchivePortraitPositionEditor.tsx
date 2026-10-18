'use client';

import { useId, useRef, useState, type PointerEvent } from 'react';
import ArchivePortrait from '@/app/components/ArchivePortrait';
import { DEFAULT_ARCHIVE_PORTRAIT_POSITION, dragArchivePortraitPosition, resolveArchivePortraitPosition, type ArchivePortraitPosition } from '@/lib/archive-portrait-position';
import styles from './archivePortraitPosition.module.css';

export default function ArchivePortraitPositionEditor({ src, position, onChange }: {
  src: string;
  position?: ArchivePortraitPosition;
  onChange: (position: ArchivePortraitPosition) => void;
}) {
  const hintId = useId();
  const [loaded, setLoaded] = useState<{ src: string; width: number; height: number } | null>(null);
  const ready = loaded?.src === src;
  const resolved = resolveArchivePortraitPosition(position, ready ? loaded : { width: 0, height: 0 });
  const value = { ...resolved.position, version: 2 as const };
  function change(next: ArchivePortraitPosition) {
    onChange({ ...next, version: 2, ...(value.legacy ? { legacy: value.legacy } : {}) });
  }
  const drag = useRef<{
    pointerId: number; x: number; y: number; position: ArchivePortraitPosition;
    frame: { width: number; height: number }; image: { width: number; height: number };
  } | null>(null);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const image = event.currentTarget.querySelector('img');
    if (!image?.naturalWidth || !image.naturalHeight) return;
    event.preventDefault();
    event.stopPropagation();
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, position: value,
      frame: { width: bounds.width, height: bounds.height },
      image: { width: image.naturalWidth, height: image.naturalHeight } };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    change(dragArchivePortraitPosition(current.position,
      { x: event.clientX - current.x, y: event.clientY - current.y }, current.frame, current.image));
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div className="editor-author-crop">
      <strong className="editor-author-crop-title">Inquadratura Archivio</strong>
      <div className={`editor-author-crop-stage ${styles.stage}`}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onLostPointerCapture={() => { drag.current = null; }}
        onDragStart={(event) => event.preventDefault()}
        role="group" aria-label="Anteprima della miniatura della figura nell’Archivio" aria-describedby={hintId}>
        <ArchivePortrait key={src} source={src} initials="—" eager position={ready ? value : position}
          onDimensions={(size) => setLoaded({ src, ...size })} />
      </div>
      <fieldset disabled={!ready} className={`editor-author-crop-controls ${styles.axes}`} style={{ border: 0, padding: 0, margin: 0 }}>
        {(['x', 'y'] as const).map((axis) => (
          <label key={axis}>
            <span>{axis.toUpperCase()} <strong>{Math.round(value[axis])}%</strong></span>
            <input type="range" min={0} max={100} step={1} value={value[axis]}
              aria-label={`Posizione ${axis.toUpperCase()} della miniatura Archivio`}
              onChange={(event) => change({ ...value, [axis]: Number(event.target.value) })} />
          </label>
        ))}
        <label>
          <span>Scala <strong>{value.scale.toFixed(2)}×</strong></span>
          <input type="range" min={1} max={1.8} step={0.01} value={value.scale}
            aria-label="Scala della miniatura Archivio"
            onChange={(event) => change({ ...value, scale: Number(event.target.value) })} />
        </label>
        <button type="button" onClick={() => change({ ...DEFAULT_ARCHIVE_PORTRAIT_POSITION })}>Ripristina centro</button>
        {position && position.version !== 2 ? <button type="button" onClick={() => change(value)}>Conferma adattamento verticale</button> : null}
        {value.legacy ? <button type="button" onClick={() => { if (value.legacy) change(value.legacy); }}>Usa coordinate salvate senza conversione</button> : null}
      </fieldset>
      {position && position.version !== 2 ? <p role="status">Inquadratura precedente: adattamento al formato verticale{resolved.limited ? ' limitato dai bordi; verifica il soggetto' : ''}. Le coordinate non distinguono le regolazioni verticali già salvate: in quel caso usa le coordinate senza conversione. Salva Media per confermare.</p> : null}
      <p id={hintId} className="editor-author-crop-hint">Trascina l’immagine per regolare l’inquadratura della miniatura nell’Archivio. Aumenta la scala per avere più spazio di spostamento.</p>
    </div>
  );
}
