import { useCallback, useEffect, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { RESTING_MUSEUM_CAMERA, type MuseumCameraPose } from '@/lib/museum-camera';
import { getMuseumGuidedObservationPose, getMuseumObservationWallBounds, MUSEUM_OBSERVATION_DESKTOP_QUERY, MUSEUM_OBSERVATION_DURATION_MS } from '@/lib/museum-guided-camera';
import type { MuseumGuidedObservation } from '@/lib/museum-guided-observation';

export type MuseumViewMode = 'room' | 'manual' | 'guided';
type ObservationPhase = 'idle' | 'open' | 'returning';

export function useMuseumGuidedObservation({
  detail, roomOpen, roomRef, cameraRef, imageRef, exitRef, setCameraPose, setMode, resetInteraction,
}: {
  detail: MuseumGuidedObservation | undefined;
  roomOpen: boolean;
  roomRef: RefObject<HTMLDivElement | null>;
  cameraRef: RefObject<HTMLDivElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  exitRef: RefObject<HTMLButtonElement | null>;
  setCameraPose: Dispatch<SetStateAction<MuseumCameraPose>>;
  setMode: Dispatch<SetStateAction<MuseumViewMode>>;
  resetInteraction: () => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<ObservationPhase>('idle');
  const phaseRef = useRef<ObservationPhase>('idle');
  const activeArtworkRef = useRef<string | null>(null);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusFrameRef = useRef<number | null>(null);

  const updatePhase = useCallback((next: ObservationPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);
  const cancelPending = useCallback(() => {
    if (returnTimerRef.current !== null) clearTimeout(returnTimerRef.current);
    if (focusFrameRef.current !== null) cancelAnimationFrame(focusFrameRef.current);
    returnTimerRef.current = null;
    focusFrameRef.current = null;
  }, []);
  const reset = useCallback(() => {
    cancelPending();
    activeArtworkRef.current = null;
    updatePhase('idle');
  }, [cancelPending, updatePhase]);

  const measurePose = useCallback(() => {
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
    const roomScale = roomRect.width / room.clientWidth;
    const wallImage = getMuseumObservationWallBounds(
      { x: imageRect.left, y: imageRect.top, width: imageRect.width, height: imageRect.height },
      { x: cameraRect.left, y: cameraRect.top, width: cameraRect.width, height: cameraRect.height },
      camera.offsetWidth,
    );
    if (!wallImage || roomScale <= 0) return null;
    return getMuseumGuidedObservationPose({
      width: room.clientWidth,
      height: room.clientHeight,
      image: wallImage,
      focus: detail.focus,
      panel: {
        x: (panelRect.left - roomRect.left) / roomScale,
        y: (panelRect.top - roomRect.top) / roomScale,
        width: panelRect.width / roomScale,
        height: panelRect.height / roomScale,
      },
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
    if (!reducedMotion) {
      returnTimerRef.current = setTimeout(() => {
        returnTimerRef.current = null;
        activeArtworkRef.current = null;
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
    const pose = measurePose();
    if (!pose || !detail) {
      setAvailable(false);
      return;
    }
    cancelPending();
    resetInteraction();
    activeArtworkRef.current = detail.artworkId;
    setMode('guided');
    // One React batch starts the shared camera, iris and delayed page together.
    setCameraPose(pose);
    updatePhase('open');
    focusFrameRef.current = requestAnimationFrame(() => {
      focusFrameRef.current = null;
      headingRef.current?.focus({ preventScroll: true });
    });
  }, [measurePose, detail, cancelPending, resetInteraction, setMode, setCameraPose, updatePhase]);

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
      const pose = measurePose();
      setAvailable(Boolean(pose));
      if (phaseRef.current !== 'open') return;
      if (!pose) close();
      else setCameraPose(previous => previous.scale === pose.scale && Math.abs(previous.x - pose.x) < 0.1
        && Math.abs(previous.y - pose.y) < 0.1 ? previous : pose);
    };
    const schedule = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    const observer = new ResizeObserver(schedule);
    for (const node of [roomRef.current, imageRef.current, panelRef.current]) {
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
  }, [roomOpen, detail, roomRef, imageRef, exitRef, measurePose, close, reset, resetInteraction, setMode, setCameraPose]);

  useEffect(() => cancelPending, [cancelPending]);

  return { available, phase, active: phase === 'open', transitioning: phase !== 'idle', triggerRef, panelRef, headingRef, begin, close, reset };
}
