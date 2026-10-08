import { useId, type RefObject } from 'react';
import { garamond } from '@/lib/fonts';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import { useMuseumObservationScroll } from './useMuseumObservationScroll';

export function MuseumObservationIris({ detail, active }: { detail: MuseumGuidedObservation; active: boolean }) {
  const { focusX, focusY } = detail.focus;
  const { radiusX, radiusY } = detail.irisRadii ?? detail.focus;
  const id = useId().replaceAll(':', '');
  const gradientId = `museum-iris-gradient-${id}`;
  const maskId = `museum-iris-mask-${id}`;
  return (
    <svg
      data-export-ignore
      aria-hidden="true"
      focusable="false"
      className={`museum-observation-iris ${active ? 'is-active' : ''}`}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
    >
      <defs>
        <radialGradient
          id={gradientId}
          gradientUnits="userSpaceOnUse"
          cx="0" cy="0" r="1"
          gradientTransform={`translate(${focusX} ${focusY}) scale(${radiusX} ${radiusY})`}
        >
          <stop offset="62%" stopColor="white" stopOpacity="0" />
          <stop offset="72%" stopColor="white" stopOpacity="0.16" />
          <stop offset="81%" stopColor="white" stopOpacity="0.5" />
          <stop offset="90%" stopColor="white" stopOpacity="0.84" />
          <stop offset="100%" stopColor="white" stopOpacity="1" />
        </radialGradient>
        <mask id={maskId} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="1" height="1" style={{ maskType: 'alpha' }}>
          <rect width="1" height="1" fill={`url(#${gradientId})`} />
        </mask>
      </defs>
      {/* The presentation attribute is a native SVG fallback. CSS controls the
          tunable intensity; the mask never filters or duplicates the artwork. */}
      <rect className="museum-observation-iris-shade" width="1" height="1" fill="black" fillOpacity="0.4" mask={`url(#${maskId})`} />
    </svg>
  );
}

export function MuseumObservationPanel({ detail, language, active, panelId, panelRef, headingRef, onClose }: {
  detail: MuseumGuidedObservation;
  language: LanguageCode;
  active: boolean;
  panelId: string;
  panelRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
}) {
  const readingRef = useMuseumObservationScroll(active, detail.artworkId, language);
  return (
    <aside
      id={panelId}
      ref={panelRef}
      data-export-ignore
      lang={language.toLowerCase()}
      aria-labelledby={`${panelId}-title`}
      aria-hidden={!active}
      inert={!active}
      className={`museum-observation-panel ${garamond.variable} ${active ? 'is-active' : ''}`}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      <div className="museum-observation-page">
        <div ref={readingRef} className="museum-observation-reading">
          <div className="museum-observation-content">
            <p className="museum-observation-eyebrow">{t('museumObservationEyebrow', language)}</p>
            <h3 id={`${panelId}-title`} ref={headingRef} tabIndex={-1} lang="it">{detail.title}</h3>
            <p className="museum-observation-note" lang="it">{detail.note}</p>
            <p className="museum-observation-evidence">
              {t(detail.evidence === 'documented' ? 'museumObservationDocumented' : 'museumObservationVisual', language)}
            </p>
            <a className="museum-observation-source" href={detail.sourceUrl} target="_blank" rel="noopener noreferrer">
              {detail.sourceLabel} <span aria-hidden="true">↗</span>
            </a>
            <button type="button" className="museum-observation-return" onClick={onClose}>
              <span aria-hidden="true">←</span> {t('museumReturnToArtwork', language)}
            </button>
          </div>
        </div>
        <span aria-hidden="true" className="museum-observation-scroll-fade is-top" />
        <span aria-hidden="true" className="museum-observation-scroll-fade is-bottom" />
        <svg aria-hidden="true" focusable="false" className="museum-observation-scroll-hint" width="10" height="7" viewBox="0 0 10 7">
          <path d="M1 1.5 5 5.5 9 1.5" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </aside>
  );
}
