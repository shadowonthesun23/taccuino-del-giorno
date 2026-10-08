import { useCallback, useEffect, useRef, type PointerEvent } from 'react';

const DESKTOP_MUSEUM = '(min-width: 1100px) and (min-height: 600px) and (hover: hover) and (pointer: fine)';

export function useMuseumArtworkTooltip(enabled: boolean, mode: string) {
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

  const settle = useCallback((event: PointerEvent<HTMLDivElement>) => {
    hide();
    if (!enabled || event.pointerType !== 'mouse' || !window.matchMedia(DESKTOP_MUSEUM).matches) return;
    const tooltip = tooltipRef.current;
    if (!tooltip) return;
    // Reposition only while hidden. After 300 ms without another pointer event,
    // reveal the pill at this settled position.
    const margin = 12;
    const gap = 16;
    const x = event.clientX + gap;
    const y = event.clientY - tooltip.offsetHeight - gap;
    tooltip.style.left = `${Math.max(margin, Math.min(x, window.innerWidth - tooltip.offsetWidth - margin))}px`;
    tooltip.style.top = `${Math.max(margin, Math.min(y, window.innerHeight - tooltip.offsetHeight - margin))}px`;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (tooltipRef.current) tooltipRef.current.dataset.visible = 'true';
    }, 300);
  }, [enabled, hide]);

  return { tooltipRef, enter: settle, move: settle, hide };
}
