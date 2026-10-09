import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { RESTING_MUSEUM_CAMERA, type MuseumCameraPose } from '@/lib/museum-camera';
import { getMuseumObservationWallBounds, MUSEUM_OBSERVATION_DESKTOP_QUERY, MUSEUM_OBSERVATION_DURATION_MS } from '@/lib/museum-guided-camera';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { getMuseumGuidedObservationLayout } from '@/lib/museum-observation-layout';

export type MuseumViewMode = 'room' | 'manual' | 'guided';
type ObservationPhase = 'idle' | 'open' | 'returning';
type ObservationPageTransition = 'idle' | 'out' | 'in';

const PAGE_FADE_OUT_MS = 120;
const PAGE_FADE_IN_MS = 165;

export function useMuseumGuidedObservation({
  detail: primary, details, roomOpen, roomRef, cameraRef, imageRef, exitRef, setCameraPose, setMode, resetInteraction,
}: {
  detail: MuseumGuidedObservation | undefined;
  details?: readonly MuseumGuidedObservation[];
  roomOpen: boolean;
  roomRef: RefObject<HTMLDivElement | null>;
  cameraRef: RefObject<HTMLDivElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  exitRef: RefObject<HTMLButtonElement | null>;
  setCameraPose: Dispatch<SetStateAction<MuseumCameraPose>>;
  setMode: Dispatch<SetStateAction<MuseumViewMode>>;
  resetInteraction: () => void;
}) {
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const previousIndexRef = useRef<number | null>(null);
  const confirmedIndexRef = useRef(0);
  const detail = details?.[index] ?? primary;
  const count = details?.length || (primary ? 1 : 0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<ObservationPhase>('idle');
  const phaseRef = useRef<ObservationPhase>('idle');
  const [pageTransition, setPageTransition] = useState<ObservationPageTransition>('idle');
  const pageTransitionRef = useRef<ObservationPageTransition>('idle');
  const activeArtworkRef = useRef<string | null>(null);
  const navigationTargetRef = useRef<number | null>(null);
  const revealAfterRollbackRef = useRef(false);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusFrameRef = useRef<number | null>(null);
  const pageFrameRef = useRef<number | null>(null);

  const updatePhase = useCallback((next: ObservationPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);
  const updatePageTransition = useCallback((next: ObservationPageTransition) => {
    pageTransitionRef.current = next;
    if (next === 'idle') panelRef.current?.removeAttribute('data-observation-transition');
    else panelRef.current?.setAttribute('data-observation-transition', next);
    setPageTransition(next);
  }, []);
  const cancelPending = useCallback(() => {
    if (returnTimerRef.current !== null) clearTimeout(returnTimerRef.current);
    if (pageTimerRef.current !== null) clearTimeout(pageTimerRef.current);
    if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    if (pageFrameRef.current !== null) cancelAnimationFrame(pageFrameRef.current);
    returnTimerRef.current = null;
    pageTimerRef.current = null;
    focusFrameRef.current = null;
    pageFrameRef.current = null;
    navigationTargetRef.current = null;
    revealAfterRollbackRef.current = false;
    updatePageTransition('idle');
  }, [updatePageTransition]);
  const revealPage = useCallback(() => {
    if (pageFrameRef.current !== null) cancelAnimationFrame(pageFrameRef.current);
    pageFrameRef.current = requestAnimationFrame(() => {
      pageFrameRef.current = null;
      if (phaseRef.current !== 'open') return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        updatePageTransition('idle');
        return;
      }
      updatePageTransition('in');
      pageTimerRef.current = setTimeout(() => {
        pageTimerRef.current = null;
        if (phaseRef.current === 'open') updatePageTransition('idle');
      }, PAGE_FADE_IN_MS);
    });
  }, [updatePageTransition]);
  const reset = useCallback(() => {
    cancelPending();
    activeArtworkRef.current = null;
    indexRef.current = 0;
    confirmedIndexRef.current = 0;
    previousIndexRef.current = null;
    setIndex(0);
    panelRef.current?.removeAttribute('data-observation-side');
    updatePhase('idle');
  }, [cancelPending, updatePhase]);

  const measurePose = useCallback((candidate = detail) => {
    const detail = candidate;
    if (!roomOpen || !detail || !window.matchMedia(MUSEUM_OBSERVATION_DESKTOP_QUERY).matches) return null;
    const room = roomRef.current;
    const camera = cameraRef.current;
    const image = imageRef.current;
    const panel = panelRef.current;
    if (!room || !camera || !image || !panel
      || image.getAttribute('src') !== detail.referenceImage.src
      || image.naturalWidth !== detail.referenceImage.width || image.naturalHeight !== detail.referenceImage.height) return null;

    // Recover the actual image rectangle even during a manual approach/return.
    // The frame rails and any entry transform are excluded from these units.
    const roomRect = room.getBoundingClientRect();
    const cameraRect = camera.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const panelInset = Math.max(0, Number.parseFloat(window.getComputedStyle(panel).getPropertyValue('--museum-observation-panel-inset')) || 0);
    const paper = panel.querySelector<HTMLElement>('.museum-observation-page');
    const navigation = panel.querySelector<HTMLElement>('.museum-observation-navigation');
    const navigationHeight = navigation ? navigation.offsetHeight + (Number.parseFloat(window.getComputedStyle(navigation).marginBottom) || 0) : 0;
    const reading = paper?.querySelector<HTMLElement>('.museum-observation-reading');
    const exhibit = image.closest<HTMLElement>('.museum-main-exhibit');
    const label = exhibit?.querySelector<HTMLElement>('.museum-wall-label');
    if (!label || !triggerRef.current) return null;
    const roomScale = roomRect.width / room.clientWidth;
    const wallImage = getMuseumObservationWallBounds(
      { x: imageRect.left, y: imageRect.top, width: imageRect.width, height: imageRect.height },
      { x: cameraRect.left, y: cameraRect.top, width: cameraRect.width, height: cameraRect.height },
      camera.offsetWidth,
    );
    if (!wallImage || roomScale <= 0) return null;
    const paperHeight = Math.min(room.clientHeight - 128 - navigationHeight, paper
      ? (reading ?? paper).scrollHeight + paper.offsetHeight - paper.clientHeight : panelRect.height / roomScale);
    const page = {
      // Keep the solver's primary candidate anchored to the established right
      // rail; it may choose the left rail only when the measured plaques block it.
      x: room.clientWidth - panelRect.width / roomScale - panelInset,
      // Placement is recomputed below, so a stale top after resize cannot
      // invalidate an otherwise usable hidden page.
      y: (room.clientHeight - paperHeight) / 2,
      width: panelRect.width / roomScale,
      height: paperHeight,
    };
    const labels = [label, triggerRef.current].map(node => {
      const rect = node.getBoundingClientRect();
      return getMuseumObservationWallBounds(
        { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
        { x: cameraRect.left, y: cameraRect.top, width: cameraRect.width, height: cameraRect.height },
        camera.offsetWidth,
      );
    });
    if (labels.some(rect => !rect)) return null;
    return getMuseumGuidedObservationLayout({
      width: room.clientWidth, height: room.clientHeight, image: wallImage,
      focus: detail.focus, panel: page, labels: labels as NonNullable<typeof labels[number]>[],
      navigationHeight,
    });
  }, [roomOpen, detail, roomRef, cameraRef, imageRef]);

  const close = useCallback((restoreFocus = true) => {
    if (phaseRef.current !== 'open') return;
    cancelPending();
    resetInteraction();
    setMode('room');
    setCameraPose(RESTING_MUSEUM_CAMERA);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    updatePhase(reducedMotion ? 'idle' : 'returning');
    if (reducedMotion) activeArtworkRef.current = null;
    if (reducedMotion) panelRef.current?.removeAttribute('data-observation-side');
    if (!reducedMotion) {
      returnTimerRef.current = setTimeout(() => {
        returnTimerRef.current = null;
        activeArtworkRef.current = null;
        panelRef.current?.removeAttribute('data-observation-side');
        updatePhase('idle');
      }, MUSEUM_OBSERVATION_DURATION_MS);
    }
    if (restoreFocus) {
      focusFrameRef.current = requestAnimationFrame(() => {
        focusFrameRef.current = null;
        const target = measurePose() ? triggerRef.current : exitRef.current ?? imageRef.current?.closest<HTMLElement>('[role="button"]');
        target?.focus({ preventScroll: true });
      });
    }
  }, [cancelPending, resetInteraction, setMode, setCameraPose, updatePhase, measurePose, exitRef, imageRef]);

  const begin = useCallback(() => {
    const layout = measurePose(primary);
    if (!layout || !primary) {
      setAvailable(false);
      return;
    }
    cancelPending();
    resetInteraction();
    indexRef.current = 0;
    confirmedIndexRef.current = 0;
    previousIndexRef.current = null;
    setIndex(0);
    activeArtworkRef.current = primary.artworkId;
    panelRef.current?.setAttribute('data-observation-side', layout.panelSide);
    panelRef.current?.style.setProperty('--museum-observation-page-center-y', `${layout.panelCenterY}px`);
    panelRef.current?.style.setProperty('--museum-observation-page-max-height', `${layout.panelMaxHeight}px`);
    setMode('guided');
    // One React batch starts the shared camera, iris and delayed page together.
    setCameraPose(layout.pose);
    updatePhase('open');
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null;
      headingRef.current?.focus({ preventScroll: true });
    });
  }, [measurePose, primary, cancelPending, resetInteraction, setMode, setCameraPose, updatePhase]);

  const navigate = useCallback((direction: -1 | 1) => {
    if (phaseRef.current !== 'open' || !details || pageTransitionRef.current !== 'idle') return;
    const next = indexRef.current + direction;
    if (next < 0 || next >= details.length || details[next].artworkId !== activeArtworkRef.current) return;
    previousIndexRef.current = confirmedIndexRef.current;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      indexRef.current = next;
      setIndex(next);
      return;
    }

    navigationTargetRef.current = next;
    updatePageTransition('out');
    pageTimerRef.current = setTimeout(() => {
      pageTimerRef.current = null;
      if (phaseRef.current !== 'open' || navigationTargetRef.current !== next) return;
      // The panel stays faded while the new content is committed and measured.
      indexRef.current = next;
      setIndex(next);
    }, PAGE_FADE_OUT_MS);
  }, [details, updatePageTransition]);

  useEffect(() => {
    let frame: number | null = null;
    if (!roomOpen || !detail) {
      frame = requestAnimationFrame(() => {
        setAvailable(false);
        if (phaseRef.current !== 'idle') {
          reset();
          resetInteraction();
          setMode('room');
          setCameraPose(RESTING_MUSEUM_CAMERA);
        }
      });
      return () => { if (frame !== null) cancelAnimationFrame(frame); };
    }
    const desktop = window.matchMedia(MUSEUM_OBSERVATION_DESKTOP_QUERY);
    const refresh = () => {
      frame = null;
      if (activeArtworkRef.current && activeArtworkRef.current !== detail.artworkId) {
        if (phaseRef.current !== 'idle') {
          reset();
          resetInteraction();
          setMode('room');
          setCameraPose(RESTING_MUSEUM_CAMERA);
          (exitRef.current ?? imageRef.current?.closest<HTMLElement>('[role="button"]'))?.focus({ preventScroll: true });
        }
      }
      const layout = measurePose();
      setAvailable(Boolean(layout));
      if (phaseRef.current !== 'open') return;
      if (!layout && previousIndexRef.current !== null && indexRef.current !== previousIndexRef.current) {
        // If the new note cannot fit, retain the last usable stage, not the room.
        indexRef.current = previousIndexRef.current;
        navigationTargetRef.current = null;
        revealAfterRollbackRef.current = true;
        setIndex(indexRef.current);
      }
      else if (!layout) close();
      else {
        panelRef.current?.setAttribute('data-observation-side', layout.panelSide);
        panelRef.current?.style.setProperty('--museum-observation-page-center-y', `${layout.panelCenterY}px`);
        panelRef.current?.style.setProperty('--museum-observation-page-max-height', `${layout.panelMaxHeight}px`);
        const { pose } = layout;
        setCameraPose(previous => previous.scale === pose.scale && Math.abs(previous.x - pose.x) < 0.1
          && Math.abs(previous.y - pose.y) < 0.1 ? previous : pose);

        if (navigationTargetRef.current === indexRef.current && pageTransitionRef.current === 'out') {
          navigationTargetRef.current = null;
          previousIndexRef.current = null;
          confirmedIndexRef.current = indexRef.current;
          revealPage();
        } else if (revealAfterRollbackRef.current) {
          revealAfterRollbackRef.current = false;
          previousIndexRef.current = null;
          confirmedIndexRef.current = indexRef.current;
          revealPage();
        } else if (navigationTargetRef.current === null) {
          previousIndexRef.current = null;
          confirmedIndexRef.current = indexRef.current;
        }
      }
    };
    const schedule = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    const observer = new ResizeObserver(schedule);
    const exhibit = imageRef.current?.closest<HTMLElement>('.museum-main-exhibit');
    for (const node of [roomRef.current, imageRef.current, panelRef.current, triggerRef.current, exhibit,
      panelRef.current?.querySelector('.museum-observation-content'),
      panelRef.current?.querySelector('.museum-observation-navigation'),
      exhibit?.querySelector<HTMLElement>('.museum-wall-label')]) {
      if (node) observer.observe(node);
    }
    const image = imageRef.current;
    image?.addEventListener('load', schedule);
    image?.addEventListener('error', schedule);
    desktop.addEventListener('change', schedule);
    schedule();
    return () => {
      observer.disconnect();
      image?.removeEventListener('load', schedule);
      image?.removeEventListener('error', schedule);
      desktop.removeEventListener('change', schedule);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [roomOpen, detail, roomRef, imageRef, exitRef, measurePose, close, reset, resetInteraction, setMode, setCameraPose, revealPage]);

  useEffect(() => () => {
    if (returnTimerRef.current !== null) clearTimeout(returnTimerRef.current);
    if (pageTimerRef.current !== null) clearTimeout(pageTimerRef.current);
    if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    if (pageFrameRef.current !== null) cancelAnimationFrame(pageFrameRef.current);
  }, []);

  return { available, detail, index, count, navigate, phase, pageTransition, active: phase === 'open', transitioning: phase !== 'idle', triggerRef, panelRef, headingRef, begin, close, reset };
}
