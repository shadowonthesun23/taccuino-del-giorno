import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject, type SyntheticEvent } from 'react';
import type { LanguageCode } from '@/lib/types';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { MuseumObservationPanel } from './MuseumGuidedObservation';

export function MuseumMobileGuidedObservation({
  detail,
  language,
  active,
  transitioning,
  panelId,
  panelRef,
  headingRef,
  stageRef,
  onViewportChange,
  cardExpanded,
  onClose,
  onCardExpandedChange,
  index,
  count,
  navigationDisabled,
  onPrevious,
  onNext,
}: {
  detail: MuseumGuidedObservation;
  language: LanguageCode;
  active: boolean;
  transitioning: boolean;
  panelId: string;
  panelRef: RefObject<HTMLElement | null>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  stageRef: RefObject<HTMLDivElement | null>;
  onViewportChange: () => void;
  cardExpanded: boolean;
  onClose: () => void;
  onCardExpandedChange: (expanded: boolean) => void;
  index: number;
  count: number;
  navigationDisabled: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  const updateViewport = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const viewport = window.visualViewport;
    const height = `${viewport?.height ?? window.innerHeight}px`;
    const top = `${viewport?.offsetTop ?? 0}px`;
    root.style.setProperty('--museum-mobile-viewport-height', height);
    root.style.setProperty('--museum-mobile-viewport-top', top);
    onViewportChange();
  }, [onViewportChange]);

  useLayoutEffect(() => {
    let frame: number | null = null;
    const schedule = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = null;
        updateViewport();
      });
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    schedule();
    return () => {
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [updateViewport]);

  useEffect(() => {
    if (!active) return;
    const root = rootRef.current;
    if (!root) return;
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter(element => !element.hasAttribute('inert') && element.getAttribute('aria-hidden') !== 'true');
      if (focusable.length === 0) {
        event.preventDefault();
        headingRef.current?.focus({ preventScroll: true });
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focused = document.activeElement;
      if (event.shiftKey && (focused === first || !root.contains(focused))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (focused === last || !root.contains(focused))) {
        event.preventDefault();
        first.focus();
      }
    };
    root.addEventListener('keydown', trapTab);
    return () => root.removeEventListener('keydown', trapTab);
  }, [active, headingRef]);

  const stopRoomGesture = (event: SyntheticEvent) => event.stopPropagation();
  const rootStyle = {
    '--museum-mobile-viewport-height': '100dvh',
    '--museum-mobile-viewport-top': '0px',
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      data-export-ignore
      role="dialog"
      aria-modal={active ? true : undefined}
      aria-labelledby={`${panelId}-title`}
      aria-hidden={!active}
      inert={!active}
      className={`museum-mobile-observation ${transitioning ? 'is-visible' : ''} ${active ? 'is-active' : ''}`}
      style={rootStyle}
      data-card-expanded={cardExpanded ? 'true' : 'false'}
      onClick={stopRoomGesture}
      onPointerDown={stopRoomGesture}
      onPointerMove={stopRoomGesture}
      onTouchMove={stopRoomGesture}
    >
      <div ref={stageRef} className="museum-mobile-observation-stage" aria-hidden="true" />
      <MuseumObservationPanel
        detail={detail}
        language={language}
        active={active}
        panelId={panelId}
        panelRef={panelRef}
        headingRef={headingRef}
        onClose={onClose}
        index={index}
        count={count}
        navigationDisabled={navigationDisabled}
        onPrevious={onPrevious}
        onNext={onNext}
        presentation="mobile"
        cardExpanded={cardExpanded}
        onToggleCard={onCardExpandedChange}
      />
    </div>
  );
}
