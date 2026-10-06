'use client';

import { useId, useRef, type PointerEvent } from 'react';
import ArchivePortrait from '@/app/components/ArchivePortrait';
import { DEFAULT_ARCHIVE_PORTRAIT_POSITION, dragArchivePortraitPosition, sanitizeArchivePortraitPosition, type ArchivePortraitPosition } from '@/lib/archive-portrait-position';
import styles from './archivePortraitPosition.module.css';

export default function ArchivePortraitPositionEditor({ src, position, onChange }: {
  src: string;
  position?: ArchivePortraitPosition;
  onChange: (position: ArchivePortraitPosition) => void;
}) {
  const hintId = useId();
  const value = sanitizeArchivePortraitPosition(position);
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
    onChange(dragArchivePortraitPosition(current.position,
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
        <ArchivePortrait key={src} source={src} initials="—" eager position={value} />
      </div>
      <div className={`editor-author-crop-controls ${styles.axes}`}>
        {(['x', 'y'] as const).map((axis) => (
          <label key={axis}>
            <span>{axis.toUpperCase()} <strong>{Math.round(value[axis])}%</strong></span>
            <input type="range" min={0} max={100} step={1} value={value[axis]}
              aria-label={`Posizione ${axis.toUpperCase()} della miniatura Archivio`}
              onChange={(event) => onChange({ ...value, [axis]: Number(event.target.value) })} />
          </label>
        ))}
        <label>
          <span>Scala <strong>{value.scale.toFixed(2)}×</strong></span>
          <input type="range" min={1} max={1.8} step={0.01} value={value.scale}
            aria-label="Scala della miniatura Archivio"
            onChange={(event) => onChange({ ...value, scale: Number(event.target.value) })} />
        </label>
        <button type="button" onClick={() => onChange({ ...DEFAULT_ARCHIVE_PORTRAIT_POSITION })}>Ripristina centro</button>
      </div>
      <p id={hintId} className="editor-author-crop-hint">Trascina l’immagine per regolare l’inquadratura della miniatura nell’Archivio. Aumenta la scala per avere più spazio di spostamento.</p>
    </div>
  );
}
