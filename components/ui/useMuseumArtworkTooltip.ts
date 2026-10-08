import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from 'react';

const DESKTOP_MUSEUM = '(min-width: 1100px) and (min-height: 600px) and (hover: hover) and (pointer: fine)';

export function useMuseumArtworkTooltip(roomRef: RefObject<HTMLDivElement | null>, enabled: boolean, mode: string) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (tooltipRef.current) delete tooltipRef.current.dataset.visible;
  }, []);

  useEffect(() => {
    hide();
    const desktop = window.matchMedia(DESKTOP_MUSEUM);
    desktop.addEventListener('change', hide);
    return () => { desktop.removeEventListener('change', hide); hide(); };
  }, [enabled, mode, hide]);

  const enter = useCallback((event: PointerEvent<HTMLDivElement>) => {
    hide();
    if (!enabled || event.pointerType !== 'mouse' || !window.matchMedia(DESKTOP_MUSEUM).matches) return;
    const room = roomRef.current;
    const tooltip = tooltipRef.current;
    if (!room || !tooltip) return;
    const bounds = room.getBoundingClientRect();
    // Capture the entry point once. The hint never follows cursor movement or
    // inherits the magnification of the moving museum camera.
    const scaleX = bounds.width / room.clientWidth;
    const scaleY = bounds.height / room.clientHeight;
    if (!scaleX || !scaleY) return;
    const x = (event.clientX - bounds.left) / scaleX + 12;
    const y = (event.clientY - bounds.top) / scaleY + 18;
    tooltip.style.left = `${Math.max(16, Math.min(x, room.clientWidth - tooltip.offsetWidth - 16))}px`;
    tooltip.style.top = `${Math.max(16, Math.min(y, room.clientHeight - tooltip.offsetHeight - 16))}px`;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      tooltip.dataset.visible = 'true';
    }, 400);
  }, [enabled, roomRef, hide]);

  return { tooltipRef, enter, hide };
}
