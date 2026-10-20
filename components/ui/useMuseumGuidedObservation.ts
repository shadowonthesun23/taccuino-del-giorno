import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { RESTING_MUSEUM_CAMERA, type MuseumCameraPose } from '@/lib/museum-camera';
import { getMuseumMobileObservationPose, getMuseumObservationWallBounds, MUSEUM_MOBILE_OBSERVATION_DURATION_MS, MUSEUM_OBSERVATION_DESKTOP_QUERY, MUSEUM_OBSERVATION_DURATION_MS } from '@/lib/museum-guided-camera';
import { isMuseumObservationReferenceImageReady, type MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import { getMuseumGuidedObservationLayout } from '@/lib/museum-observation-layout';

export type MuseumViewMode = 'room' | 'manual' | 'guided';
export type MuseumObservationPresentation = 'desktop' | 'mobile';
type ObservationPhase = 'idle' | 'open' | 'returning';
type ObservationPageTransition = 'idle' | 'out' | 'in';

const PAGE_FADE_OUT_MS = 120;
const PAGE_FADE_IN_MS = 165;
const MAX_BEGIN_GEOMETRY_RETRIES = 4;

function isValidCameraPose(pose: MuseumCameraPose | null | undefined): pose is MuseumCameraPose {
  return Boolean(pose && Number.isFinite(pose.x) && Number.isFinite(pose.y)
    && Number.isFinite(pose.scale) && pose.scale > 0);
}

function isValidObservationLayout(
  layout: ReturnType<typeof getMuseumGuidedObservationLayout>,
): layout is NonNullable<ReturnType<typeof getMuseumGuidedObservationLayout>> {
  return Boolean(layout && isValidCameraPose(layout.pose)
    && Number.isFinite(layout.panelCenterY) && Number.isFinite(layout.panelMaxHeight)
    && layout.panelMaxHeight > 0);
}

export function useMuseumGuidedObservation({
  detail: primary, details, roomOpen, roomRef, cameraRef, imageRef, exitRef, setCameraPose, setMode, resetInteraction, allowMobile = true,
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
  allowMobile?: boolean;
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
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const mobilePanelRef = useRef<HTMLElement>(null);
  const mobileHeadingRef = useRef<HTMLHeadingElement>(null);
  const mobileStageRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(false);
  const [mobileAvailable, setMobileAvailable] = useState(false);
  const [phase, setPhase] = useState<ObservationPhase>('idle');
  const phaseRef = useRef<ObservationPhase>('idle');
  const [presentation, setPresentation] = useState<MuseumObservationPresentation>('desktop');
  const presentationRef = useRef<MuseumObservationPresentation>('desktop');
  const [pageTransition, setPageTransition] = useState<ObservationPageTransition>('idle');
  const pageTransitionRef = useRef<ObservationPageTransition>('idle');
  const activeArtworkRef = useRef<string | null>(null);
  const navigationTargetRef = useRef<number | null>(null);
  const revealAfterRollbackRef = useRef(false);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beginFrameRef = useRef<number | null>(null);
  const beginRequestRef = useRef<{ artworkId: string; generation: number } | null>(null);
  const beginGenerationRef = useRef(0);
  const focusFrameRef = useRef<number | null>(null);
  const pageFrameRef = useRef<number | null>(null);

  const updatePhase = useCallback((next: ObservationPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);
  const updatePresentation = useCallback((next: MuseumObservationPresentation) => {
    presentationRef.current = next;
    setPresentation(next);
  }, []);
  const updatePageTransition = useCallback((next: ObservationPageTransition) => {
    pageTransitionRef.current = next;
    for (const panel of [panelRef.current, mobilePanelRef.current]) {
      if (next === 'idle') panel?.removeAttribute('data-observation-transition');
      else panel?.setAttribute('data-observation-transition', next);
    }
    setPageTransition(next);
  }, []);
  const cancelBeginRetry = useCallback(() => {
    beginGenerationRef.current += 1;
    if (beginFrameRef.current !== null) cancelAnimationFrame(beginFrameRef.current);
    beginFrameRef.current = null;
    beginRequestRef.current = null;
  }, []);
  const cancelPending = useCallback(() => {
    cancelBeginRetry();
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
  }, [cancelBeginRetry, updatePageTransition]);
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
    setAvailable(false);
    setMobileAvailable(false);
    updatePresentation('desktop');
    panelRef.current?.removeAttribute('data-observation-side');
    mobilePanelRef.current?.removeAttribute('data-observation-side');
    updatePhase('idle');
  }, [cancelPending, updatePhase, updatePresentation]);

  const measurePose = useCallback((candidate = detail) => {
    const detail = candidate;
    const diagnostic = process.env.NODE_ENV === 'development'
      && new URLSearchParams(window.location.search).get('museumObservationDebug') === '1';
    const trace: { reason: string; measurements?: unknown }[] = [];
    const report = (reason: string, measurements?: unknown) => {
      if (diagnostic) console.debug('[museum-observation]', JSON.stringify({ artworkId: detail?.artworkId, reason, measurements, trace }));
    };
    if (!roomOpen || !detail || !window.matchMedia(MUSEUM_OBSERVATION_DESKTOP_QUERY).matches) {
      report(!roomOpen ? 'room-closed' : !detail ? 'no-details' : 'desktop-media-mismatch');
      return null;
    }
    const room = roomRef.current;
    const camera = cameraRef.current;
    const image = imageRef.current;
    const panel = panelRef.current;
    if (!room || !camera || !image || !panel
      || !isMuseumObservationReferenceImageReady(detail.referenceImage, {
        src: image.getAttribute('src') ?? '', naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      })) {
      report(!room || !camera || !image || !panel ? 'missing-dom'
        : image.naturalWidth <= 0 || image.naturalHeight <= 0 ? 'image-not-loaded'
          : image.getAttribute('src') !== detail.referenceImage.src ? 'reference-source-mismatch' : 'reference-proportions-mismatch', {
        reference: detail.referenceImage,
        loaded: image ? { src: image.getAttribute('src'), width: image.naturalWidth, height: image.naturalHeight } : null,
      });
      return null;
    }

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
    if (!label || !triggerRef.current) { report('missing-plaques'); return null; }
    const roomScale = roomRect.width / room.clientWidth;
    const wallImage = getMuseumObservationWallBounds(
      { x: imageRect.left, y: imageRect.top, width: imageRect.width, height: imageRect.height },
      { x: cameraRect.left, y: cameraRect.top, width: cameraRect.width, height: cameraRect.height },
      camera.offsetWidth,
    );
    if (!wallImage || roomScale <= 0) { report('invalid-wall-bounds'); return null; }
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
    if (labels.some(rect => !rect)) { report('invalid-plaque-bounds'); return null; }
    const layout = getMuseumGuidedObservationLayout({
      width: room.clientWidth, height: room.clientHeight, image: wallImage,
      focus: detail.focus, panel: page, labels: labels as NonNullable<typeof labels[number]>[],
      navigationHeight,
      onDiagnostic: diagnostic ? (reason, measurements) => trace.push({ reason, measurements }) : undefined,
    });
    report(layout ? 'available' : 'layout-unavailable', { width: room.clientWidth, height: room.clientHeight, image: wallImage, focus: detail.focus, panel: page, labels, navigationHeight, layout });
    return isValidObservationLayout(layout) ? layout : null;
  }, [roomOpen, detail, roomRef, cameraRef, imageRef]);

  const measureMobilePose = useCallback((candidate = detail) => {
    if (!roomOpen || !candidate || !allowMobile || window.matchMedia(MUSEUM_OBSERVATION_DESKTOP_QUERY).matches) return null;
    const room = roomRef.current;
    const camera = cameraRef.current;
    const image = imageRef.current;
    const stage = mobileStageRef.current;
    if (!room || !camera || !image || !stage
      || !isMuseumObservationReferenceImageReady(candidate.referenceImage, {
        src: image.getAttribute('src') ?? '', naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      })) return null;
    const roomRect = room.getBoundingClientRect();
    const cameraRect = camera.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const roomScale = roomRect.width / room.clientWidth;
    const wallImage = getMuseumObservationWallBounds(
      { x: imageRect.left, y: imageRect.top, width: imageRect.width, height: imageRect.height },
      { x: cameraRect.left, y: cameraRect.top, width: cameraRect.width, height: cameraRect.height }, camera.offsetWidth,
    );
    if (!wallImage || roomScale <= 0) return null;
    const left = Math.max(0, (stageRect.left - roomRect.left) / roomScale);
    const top = Math.max(0, (stageRect.top - roomRect.top) / roomScale);
    const right = Math.min(room.clientWidth, (stageRect.left + stageRect.width - roomRect.left) / roomScale);
    const bottom = Math.min(room.clientHeight, (stageRect.top + stageRect.height - roomRect.top) / roomScale);
    const pose = getMuseumMobileObservationPose({ width: room.clientWidth, height: room.clientHeight,
      image: wallImage, focus: candidate.focus,
      viewport: { x: left, y: top, width: right - left, height: bottom - top },
    });
    return isValidCameraPose(pose) ? pose : null;
  }, [roomOpen, detail, allowMobile, roomRef, cameraRef, imageRef]);

  const refreshMobileCamera = useCallback(() => {
    if (phaseRef.current !== 'open' || presentationRef.current !== 'mobile') return;
    const pose = measureMobilePose();
    if (isValidCameraPose(pose)) setCameraPose(previous => Math.abs(previous.scale - pose.scale) < 0.001
      && Math.abs(previous.x - pose.x) < 0.1 && Math.abs(previous.y - pose.y) < 0.1 ? previous : pose);
  }, [measureMobilePose, setCameraPose]);

  const close = useCallback((restoreFocus = true) => {
    if (phaseRef.current !== 'open') {
      cancelBeginRetry();
      return;
    }
    const mobile = presentationRef.current === 'mobile';
    cancelPending();
    resetInteraction();
    setMode('room');
    setCameraPose(RESTING_MUSEUM_CAMERA);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const returnFocus = () => {
      focusFrameRef.current = requestAnimationFrame(() => {
        focusFrameRef.current = null;
        const target = mobile
          ? !window.matchMedia(MUSEUM_OBSERVATION_DESKTOP_QUERY).matches
            ? mobileTriggerRef.current ?? exitRef.current
            : exitRef.current
          : measurePose() ? triggerRef.current : exitRef.current ?? imageRef.current?.closest<HTMLElement>('[role="button"]');
        target?.focus({ preventScroll: true });
      });
    };
    updatePhase(reducedMotion ? 'idle' : 'returning');
    if (reducedMotion) {
      activeArtworkRef.current = null;
      if (mobile) updatePresentation('desktop');
      panelRef.current?.removeAttribute('data-observation-side');
      mobilePanelRef.current?.removeAttribute('data-observation-side');
    }
    if (!reducedMotion) {
      returnTimerRef.current = setTimeout(() => {
        returnTimerRef.current = null;
        activeArtworkRef.current = null;
        if (mobile) updatePresentation('desktop');
        panelRef.current?.removeAttribute('data-observation-side');
        mobilePanelRef.current?.removeAttribute('data-observation-side');
        updatePhase('idle');
        // The mobile entry becomes visible again only after the camera return.
        if (mobile && restoreFocus) returnFocus();
      }, mobile ? MUSEUM_MOBILE_OBSERVATION_DURATION_MS : MUSEUM_OBSERVATION_DURATION_MS);
    }
    if (restoreFocus && (!mobile || reducedMotion)) returnFocus();
  }, [cancelBeginRetry, cancelPending, resetInteraction, setMode, setCameraPose, updatePhase, updatePresentation, measurePose, exitRef, imageRef]);

  const begin = useCallback(() => {
    if (!roomOpen || !primary || phaseRef.current !== 'idle') return;
    if (beginRequestRef.current?.artworkId === primary.artworkId) return;
    cancelBeginRetry();

    const generation = beginGenerationRef.current;
    beginRequestRef.current = { artworkId: primary.artworkId, generation };
    setAvailable(false);

    const tryBegin = (retriesRemaining: number) => {
      const request = beginRequestRef.current;
      if (request?.generation !== generation || request.artworkId !== primary.artworkId) return;
      if (!roomOpen || !document.body.classList.contains('museum-room-open') || phaseRef.current !== 'idle') {
        cancelBeginRetry();
        return;
      }

      const layout = measurePose(primary);
      if (!isValidObservationLayout(layout)) {
        if (retriesRemaining === 0) {
          beginRequestRef.current = null;
          return;
        }
        beginFrameRef.current = requestAnimationFrame(() => {
          beginFrameRef.current = null;
          tryBegin(retriesRemaining - 1);
        });
        return;
      }

      beginRequestRef.current = null;
      setAvailable(true);
      cancelPending();
      resetInteraction();
      indexRef.current = 0;
      confirmedIndexRef.current = 0;
      previousIndexRef.current = null;
      setIndex(0);
      updatePresentation('desktop');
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
    };

    tryBegin(MAX_BEGIN_GEOMETRY_RETRIES);
  }, [roomOpen, measurePose, primary, cancelBeginRetry, cancelPending, resetInteraction, setMode, setCameraPose, updatePhase, updatePresentation]);

  const beginMobile = useCallback(() => {
    if (!allowMobile || !mobileAvailable || !primary || window.matchMedia(MUSEUM_OBSERVATION_DESKTOP_QUERY).matches || phaseRef.current !== 'idle') return;
    const pose = measureMobilePose(primary);
    if (!isValidCameraPose(pose)) {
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
    updatePresentation('mobile');
    setMode('guided');
    setCameraPose(pose);
    updatePhase('open');
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null;
      mobileHeadingRef.current?.focus({ preventScroll: true });
    });
  }, [allowMobile, mobileAvailable, primary, measureMobilePose, cancelPending, resetInteraction, setMode, setCameraPose, updatePresentation, updatePhase]);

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
      cancelBeginRetry();
      frame = requestAnimationFrame(() => {
        setAvailable(false);
        setMobileAvailable(false);
        if (phaseRef.current !== 'idle') {
          reset();
          resetInteraction();
          setMode('room');
          setCameraPose(RESTING_MUSEUM_CAMERA);
        }
      });
      return () => {
        if (frame !== null) cancelAnimationFrame(frame);
        cancelBeginRetry();
      };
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
      const image = imageRef.current;
      const imageMatchesDetail = Boolean(image && isMuseumObservationReferenceImageReady(detail.referenceImage, {
        src: image.getAttribute('src') ?? '', naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
      }));
      setMobileAvailable(Boolean(allowMobile && !desktop.matches && imageMatchesDetail));

      if (presentationRef.current === 'mobile') {
        setAvailable(false);
        if (phaseRef.current === 'open' && (desktop.matches || !allowMobile)) {
          close();
          return;
        }
        if (phaseRef.current !== 'open') return;
        if (!measureMobilePose()) {
          if (previousIndexRef.current !== null && indexRef.current !== previousIndexRef.current) {
            indexRef.current = previousIndexRef.current;
            navigationTargetRef.current = null;
            revealAfterRollbackRef.current = true;
            setIndex(indexRef.current);
          } else close();
          return;
        }
        refreshMobileCamera();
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
        return;
      }

      if (!desktop.matches) {
        setAvailable(false);
        if (phaseRef.current === 'open') close();
        return;
      }
      setMobileAvailable(false);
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
    // Plaque positioning writes coordinates after a separate RAF. Its size
    // can stay unchanged, so ResizeObserver alone misses this new geometry.
    const placementObserver = new MutationObserver(schedule);
    if (exhibit) placementObserver.observe(exhibit, { attributes: true, attributeFilter: ['style', 'data-label-placement'] });
    for (const node of [roomRef.current, imageRef.current, panelRef.current, triggerRef.current, exhibit, mobileStageRef.current,
      panelRef.current?.querySelector('.museum-observation-content'),
      panelRef.current?.querySelector('.museum-observation-reading'),
      panelRef.current?.querySelector('.museum-observation-navigation'),
      exhibit?.querySelector<HTMLElement>('.museum-wall-label')]) {
      if (node) observer.observe(node);
    }
    const image = imageRef.current;
    image?.addEventListener('load', schedule);
    image?.addEventListener('error', schedule);
    desktop.addEventListener('change', schedule);
    document.fonts?.addEventListener('loadingdone', schedule);
    schedule();
    return () => {
      observer.disconnect();
      placementObserver.disconnect();
      image?.removeEventListener('load', schedule);
      image?.removeEventListener('error', schedule);
      desktop.removeEventListener('change', schedule);
      document.fonts?.removeEventListener('loadingdone', schedule);
      if (frame !== null) cancelAnimationFrame(frame);
      cancelBeginRetry();
    };
  }, [roomOpen, detail, primary?.artworkId, allowMobile, roomRef, imageRef, exitRef, measurePose, measureMobilePose, refreshMobileCamera, close, reset, resetInteraction, setMode, setCameraPose, revealPage, cancelBeginRetry]);

  useEffect(() => () => {
    if (beginFrameRef.current !== null) cancelAnimationFrame(beginFrameRef.current);
    if (returnTimerRef.current !== null) clearTimeout(returnTimerRef.current);
    if (pageTimerRef.current !== null) clearTimeout(pageTimerRef.current);
    if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    if (pageFrameRef.current !== null) cancelAnimationFrame(pageFrameRef.current);
  }, []);

  return {
    available,
    mobileAvailable,
    detail,
    index,
    count,
    navigate,
    phase,
    pageTransition,
    presentation,
    active: phase === 'open',
    mobileActive: phase === 'open' && presentation === 'mobile',
    mobileTransitioning: phase !== 'idle' && presentation === 'mobile',
    transitioning: phase !== 'idle',
    triggerRef,
    panelRef,
    headingRef,
    mobileTriggerRef,
    mobilePanelRef,
    mobileHeadingRef,
    mobileStageRef,
    refreshMobileCamera,
    begin,
    beginMobile,
    close,
    reset,
  };
}
