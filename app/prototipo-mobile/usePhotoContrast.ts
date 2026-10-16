'use client';

import { useCallback, useEffect, useRef } from 'react';
import { getPhotoDrawRect, getPhotoInk } from './photo-contrast';

/** Summary only: tiny canvas, existing decoded image, no scroll listeners. */
export function usePhotoContrast(enabled: boolean, source?: string | null) {
  const rootRef = useRef<HTMLElement | null>(null);
  const ref = useCallback((element: HTMLElement | null) => { rootRef.current = element; }, []);
  useEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    let frame = 0;
    let active = true;
    const measure = () => {
      const image = root.querySelector('img');
      if (!image?.complete || !image.naturalWidth) return;
      const card = root.getBoundingClientRect();
      if (!card.width || !card.height) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = Math.max(1, Math.round(64 * card.height / card.width));
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return;
        const imageRect = image.getBoundingClientRect();
        const draw = getPhotoDrawRect(imageRect,
          { width: image.naturalWidth, height: image.naturalHeight }, getComputedStyle(image).objectPosition);
        const sx = canvas.width / card.width;
        const sy = canvas.height / card.height;
        context.drawImage(image, (draw.x - card.x) * sx, (draw.y - card.y) * sy, draw.width * sx, draw.height * sy);
        for (const zone of ['top', 'bottom'] as const) {
          const regions = [...root.querySelectorAll<HTMLElement>(`[data-photo-ink="${zone}"]`)];
          if (!regions.length) continue;
          // Check each actual block separately: a pale footer/CTA must not
          // overrule the grey or dark area behind the title above it.
          const blocks = regions.flatMap(region => {
            const children = [...region.querySelectorAll<HTMLElement>('h3, p')];
            return children.length ? children : [region];
          });
          const rectangles = blocks.map(region => {
            const rect = region.getBoundingClientRect();
            const style = getComputedStyle(region);
            return { left: rect.left + parseFloat(style.paddingLeft), right: rect.right - parseFloat(style.paddingRight),
              top: rect.top + parseFloat(style.paddingTop), bottom: rect.bottom - parseFloat(style.paddingBottom) };
          });
          const tones = rectangles.flatMap(rect => {
            const left = Math.max(0, Math.floor((rect.left - card.left) * sx));
            const top = Math.max(0, Math.floor((rect.top - card.top) * sy));
            const right = Math.min(canvas.width, Math.ceil((rect.right - card.left) * sx));
            const bottom = Math.min(canvas.height, Math.ceil((rect.bottom - card.top) * sy));
            return right > left && bottom > top
              ? [getPhotoInk(context.getImageData(left, top, right - left, bottom - top).data, zone)] : [];
          });
          root.setAttribute(`data-photo-${zone}-ink`, tones.length && tones.every(tone => tone === 'dark') ? 'dark' : 'light');
        }
      } catch {
        // CORS-restricted images retain the approved light ink and soft scrim.
        root.removeAttribute('data-photo-top-ink');
        root.removeAttribute('data-photo-bottom-ink');
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (active) measure(); });
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    const observeText = () => {
      root.querySelectorAll('[data-photo-ink]').forEach(element => resize.observe(element));
      schedule();
    };
    const content = new MutationObserver(observeText);
    content.observe(root, { childList: true, subtree: true, characterData: true });
    root.addEventListener('load', observeText, true);
    void document.fonts.ready.then(() => { if (active) observeText(); });
    observeText();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      content.disconnect();
      root.removeEventListener('load', observeText, true);
      root.removeAttribute('data-photo-top-ink');
      root.removeAttribute('data-photo-bottom-ink');
    };
  }, [enabled, source]);
  return ref;
}
