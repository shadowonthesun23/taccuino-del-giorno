import { useId, useRef, type PointerEvent, type RefObject } from 'react';
import { garamond } from '@/lib/fonts';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import { useMuseumObservationScroll } from './useMuseumObservationScroll';
import { useMuseumObservationIris } from './useMuseumObservationIris';

// Distances are multiples of the existing focal ellipse, not new coordinates.
// The long tail lets the painting recede without tracing the ellipse's edge.
const focalFalloff = [
  { radius: 0.62, alpha: 0 },
  { radius: 0.78, alpha: 0.16 },
  { radius: 1, alpha: 0.52 },
  { radius: 1.35, alpha: 0.8 },
  { radius: 1.9, alpha: 0.94 },
  { radius: 2.6, alpha: 1 },
];

export function MuseumObservationIris({ detail, active }: { detail: MuseumGuidedObservation; active: boolean }) {
  const { gradientRef, initialTransform } = useMuseumObservationIris(detail, active);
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
          ref={gradientRef}
          id={gradientId}
          gradientUnits="userSpaceOnUse"
          cx="0" cy="0" r="2.6"
          gradientTransform={initialTransform}
        >
          {focalFalloff.map(({ radius, alpha }) => <stop key={radius} offset={radius / 2.6} stopColor="white" stopOpacity={alpha} />)}
        </radialGradient>
        <mask id={maskId} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="1" height="1" style={{ maskType: 'alpha' }}>
          <rect width="1" height="1" fill={`url(#${gradientId})`} />
        </mask>
      </defs>
      {/* A very small neutral mix reduces outer chroma/contrast before shading.
          Both layers share the transparent centre and need no artwork filter. */}
      <rect className="museum-observation-iris-neutral" width="1" height="1" fill="#606060" fillOpacity="0.04" mask={`url(#${maskId})`} />
      <rect className="museum-observation-iris-shade" width="1" height="1" fill="black" fillOpacity="0.44" mask={`url(#${maskId})`} />
    </svg>
  );
}

export function MuseumObservationPanel({ detail, language, active, panelId, panelRef, headingRef, onClose, index = 0, count = 1, navigationDisabled = false, onPrevious, onNext, presentation = 'desktop', cardExpanded = false, onToggleCard }: {
  detail: MuseumGuidedObservation;
  language: LanguageCode;
  active: boolean;
  panelId: string;
  panelRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
  index?: number;
  count?: number;
  navigationDisabled?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  presentation?: 'desktop' | 'mobile';
  cardExpanded?: boolean;
  onToggleCard?: (expanded: boolean) => void;
}) {
  const handleStartY = useRef<number | null>(null);
  const lastSwipeAt = useRef(0);
  const readingRef = useMuseumObservationScroll(active, detail.id ?? `${detail.artworkId}\u0000${detail.title}\u0000${detail.note}`, language);
  const translated = detail.translations?.[language];
  const title = translated?.title ?? detail.title;
  const note = translated?.note ?? detail.note;
  const titleLanguage = translated?.title ? language.toLowerCase() : 'it';
  const noteLanguage = translated?.note ? language.toLowerCase() : 'it';
  const hasMissingTranslation = language !== 'IT' && (!translated?.title || !translated?.note);
  const sources = detail.sources?.length ? detail.sources : [{ label: detail.sourceLabel, url: detail.sourceUrl }];
  return (
    <aside
      id={panelId}
      ref={panelRef}
      data-export-ignore
      lang={language.toLowerCase()}
      aria-labelledby={`${panelId}-title`}
      aria-hidden={!active}
      inert={!active}
      className={`museum-observation-panel ${presentation === 'mobile' ? 'museum-observation-panel--mobile' : ''} ${garamond.variable} ${active ? 'is-active' : ''}`}
      onClick={event => event.stopPropagation()}
      onPointerDown={event => event.stopPropagation()}
    >
      {presentation === 'mobile' ? <button
        type="button"
        className="museum-observation-card-handle"
        aria-label={t(cardExpanded ? 'museumObservationCollapseCard' : 'museumObservationExpandCard', language)}
        aria-expanded={cardExpanded}
        onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          handleStartY.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event: PointerEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          if (handleStartY.current === null) return;
          const delta = event.clientY - handleStartY.current;
          handleStartY.current = null;
          if (Math.abs(delta) < 32) return;
          lastSwipeAt.current = Date.now();
          onToggleCard?.(delta < 0);
        }}
        onPointerCancel={() => { handleStartY.current = null; }}
        onClick={event => {
          event.stopPropagation();
          if (event.detail !== 0 && Date.now() - lastSwipeAt.current < 450) return;
          onToggleCard?.(!cardExpanded);
        }}
      ><span className="museum-observation-card-grip" aria-hidden="true" /></button> : null}
      {count > 1 ? <nav className="museum-observation-navigation" aria-label={t('museumObservationEyebrow', language)}>
        <button type="button" aria-label={t('museumObservationPrevious', language)} aria-disabled={navigationDisabled || index === 0} disabled={index === 0} onClick={onPrevious}><span aria-hidden="true">←</span></button>
        <span aria-live="polite" aria-atomic="true">{t('museumObservationStep', language).replace('{current}', String(index + 1)).replace('{total}', String(count))}</span>
        <button type="button" aria-label={t('museumObservationNext', language)} aria-disabled={navigationDisabled || index === count - 1} disabled={index === count - 1} onClick={onNext}><span aria-hidden="true">→</span></button>
      </nav> : null}
      <div className="museum-observation-page">
        <div ref={readingRef} className="museum-observation-reading">
          <div className="museum-observation-content">
            <p className="museum-observation-eyebrow">{t('museumObservationEyebrow', language)}</p>
            <h3 id={`${panelId}-title`} ref={headingRef} tabIndex={-1} lang={titleLanguage}>{title}</h3>
            <p className="museum-observation-note" lang={noteLanguage}>{note}</p>
            {hasMissingTranslation ? <p className="museum-observation-translation">{t('museumObservationTranslationMissing', language)}</p> : null}
            <p className="museum-observation-evidence">
              {t(detail.evidence === 'documented' ? 'museumObservationDocumented' : 'museumObservationVisual', language)}
            </p>
            {sources.map((source, index) => <a key={`${source.url}-${index}`} className="museum-observation-source" href={source.url} target="_blank" rel="noopener noreferrer">
              {source.label} <span aria-hidden="true">↗</span>
            </a>)}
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
