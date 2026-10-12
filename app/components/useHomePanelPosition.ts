'use client';

import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** Portalled panels share the same anchor and visual-viewport geometry. */
export function useHomePanelPosition(open: boolean, trigger: RefObject<HTMLButtonElement | null>) {
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });

  useLayoutEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const applyPosition = (next: CSSProperties) => setStyle((current) => (
      current.top === next.top && current.bottom === next.bottom && current.left === next.left
      && current.right === next.right && current.maxHeight === next.maxHeight
      && current.visibility === next.visibility ? current : next
    ));
    const update = () => {
      const width = document.documentElement.clientWidth;
      const rect = trigger.current?.getBoundingClientRect();
      const controlsBottom = trigger.current?.closest<HTMLElement>('.top-control-panel')?.getBoundingClientRect().bottom ?? rect?.bottom;
      const height = viewport?.height ?? window.innerHeight;
      const offset = viewport?.offsetTop ?? 0;
      if (window.matchMedia('(max-width: 1179px)').matches) {
        applyPosition({
          left: 12, right: 12, top: 'auto',
          bottom: `calc(${Math.max(0, window.innerHeight - height - offset) + 12}px + env(safe-area-inset-bottom, 0px))`,
          maxHeight: `calc(${height - 24}px - env(safe-area-inset-bottom, 0px))`,
        });
      } else if (rect) {
        const top = Math.max(offset + 12, Math.min((controlsBottom ?? rect.bottom) + 10, offset + height - 80));
        applyPosition({ top, right: Math.max(16, Math.min(width - rect.right, width - Math.min(340, width - 32) - 16)),
          maxHeight: Math.max(60, offset + height - top - 16) });
      }
    };
    update();
    const observer = new ResizeObserver(update);
    const handleScroll = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-home-panel]')) return;
      update();
    };
    if (trigger.current) observer.observe(trigger.current);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', handleScroll, true);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
    };
  }, [open, trigger]);

  return style;
}
