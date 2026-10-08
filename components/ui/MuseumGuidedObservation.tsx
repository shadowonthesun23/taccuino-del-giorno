import type { CSSProperties, RefObject } from 'react';
import { garamond } from '@/lib/fonts';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';

export function MuseumObservationIris({ detail, active }: { detail: MuseumGuidedObservation; active: boolean }) {
  const { focusX, focusY, radiusX, radiusY } = detail.focus;
  return (
    <div
      data-export-ignore
      aria-hidden="true"
      className={`museum-observation-iris ${active ? 'is-active' : ''}`}
      style={{
        '--iris-x': `${focusX * 100}%`,
        '--iris-y': `${focusY * 100}%`,
        '--iris-radius-x': `${radiusX * 100}%`,
        '--iris-radius-y': `${radiusY * 100}%`,
      } as CSSProperties}
    />
  );
}

export function MuseumObservationPanel({ detail, active, panelId, panelRef, headingRef, onClose }: {
  detail: MuseumGuidedObservation;
  active: boolean;
  panelId: string;
  panelRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}) {
  return (
    <aside
      id={panelId}
      ref={panelRef}
      data-export-ignore
      aria-labelledby={`${panelId}-title`}
      aria-hidden={!active}
      inert={!active}
      className={`museum-observation-panel ${garamond.variable} ${active ? 'is-active' : ''}`}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      <div className="museum-observation-page">
        <p className="museum-observation-eyebrow">Nel particolare</p>
        <h3 id={`${panelId}-title`} ref={headingRef} tabIndex={-1}>{detail.title}</h3>
        <p className="museum-observation-note">{detail.note}</p>
        <p className="museum-observation-evidence">
          {detail.evidence === 'documented' ? 'Nota documentata · fonte museale' : 'Osservazione visiva · sul dipinto'}
        </p>
        <a className="museum-observation-source" href={detail.sourceUrl} target="_blank" rel="noopener noreferrer">
          {detail.sourceLabel} <span aria-hidden="true">↗</span>
        </a>
        <button type="button" className="museum-observation-return" onClick={onClose}>← Torna all’opera</button>
      </div>
    </aside>
  );
}
