'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';
import { getTavolaContentRect, getTavolaFigureInk, getTavolaPhotoInk, getTavolaPhotoFocusToneAlpha, getTavolaToneAlpha, type TavolaContentRect, type TavolaInk } from '@/lib/tavola-photo-contrast';
import { getPhotoDrawRect } from '../prototipo-mobile/photo-contrast';

/** Desktop-only, decoded-image sampling. No requests or scroll listeners. */
export function useTavolaPhotoContrast(enabled: boolean, source?: string | null, photoFocus = false) {
  const rootRef = useRef<HTMLButtonElement | null>(null);
  const ref = useCallback((element: HTMLButtonElement | null) => { rootRef.current = element; }, []);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    const desktop = matchMedia('(min-width: 1100px)');
    const changed = new Set<HTMLElement>();
    const tone = root.querySelector<HTMLCanvasElement>('.tavola-photo-tone');
    let sourceAnalysis: { image: HTMLImageElement; url: string; crop: TavolaContentRect | null } | null = null;
    let frame = 0;
    let active = true;
    const clear = () => {
      changed.forEach(element => {
        element.style.removeProperty('color');
        element.style.removeProperty('text-shadow');
        element.style.removeProperty('--correspondence-hover-ink');
        element.style.removeProperty('--tavola-heading-ink');
        element.removeAttribute('data-tavola-contrast');
      });
      changed.clear();
      root.removeAttribute('data-tavola-photo-measured');
      root.removeAttribute('data-tavola-content-crop');
      for (const key of ['left', 'top', 'width', 'height']) root.style.removeProperty(`--tavola-content-${key}`);
      tone?.getContext('2d')?.clearRect(0, 0, tone.width, tone.height);
    };
    const measure = () => {
      if (!desktop.matches) { clear(); return; }
      if (photoFocus) {
        const heading = root.querySelector<HTMLElement>(':scope > .correspondence-entry-label, :scope > .correspondence-reading-label');
        const hint = root.querySelector<HTMLElement>('.tavola-photo-focus-hint');
        const fullLabel = hint?.querySelector<HTMLElement>('.tavola-read-more-label');
        if (heading && hint && fullLabel) {
          const range = document.createRange();
          range.selectNodeContents(heading);
          const right = root.getBoundingClientRect().right - parseFloat(getComputedStyle(root).paddingRight);
          const available = right - range.getBoundingClientRect().right - 8;
          // Measure actual glyphs after fonts/resize/localization, leaving the
          // section label intact. An impossibly narrow header keeps only the
          // accessible invitation, rather than painting over its section name.
          hint.dataset.variant = available >= fullLabel.getBoundingClientRect().width ? 'text' : available >= 18 ? 'arrow' : 'hidden';
        }
      }
      const image = root.querySelector('img');
      if (!image?.complete || !image.naturalWidth) return;
      const card = root.getBoundingClientRect();
      if (!card.width || !card.height) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 192;
        canvas.height = Math.max(1, Math.round(192 * card.height / card.width));
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return;
        if (root.matches('.correspondence-artwork, .correspondence-music')) {
          if (sourceAnalysis?.image !== image || sourceAnalysis.url !== image.currentSrc) {
            const original = document.createElement('canvas');
            original.width = 160;
            original.height = Math.max(1, Math.round(160 * image.naturalHeight / image.naturalWidth));
            const originalContext = original.getContext('2d', { willReadFrequently: true });
            if (!originalContext) return;
            originalContext.drawImage(image, 0, 0, original.width, original.height);
            sourceAnalysis = { image, url: image.currentSrc,
              crop: getTavolaContentRect(originalContext.getImageData(0, 0, original.width, original.height).data, original.width, original.height) };
          }
          const crop = sourceAnalysis.crop;
          if (crop) {
            const scale = Math.max((card.width + 2) / (image.naturalWidth * crop.width), (card.height + 2) / (image.naturalHeight * crop.height));
            const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
            const verticalAnchor = root.matches('.correspondence-music') ? .25 : .5;
            root.style.setProperty('--tavola-content-width', `${width}px`);
            root.style.setProperty('--tavola-content-height', `${height}px`);
            root.style.setProperty('--tavola-content-left', `${-1 + (card.width + 2 - width * crop.width) / 2 - width * crop.x}px`);
            root.style.setProperty('--tavola-content-top', `${-1 + (card.height + 2 - height * crop.height) * verticalAnchor - height * crop.y}px`);
            root.dataset.tavolaContentCrop = 'true';
          }
        }
        const sx = canvas.width / card.width, sy = canvas.height / card.height;
        const draw = getPhotoDrawRect(image.getBoundingClientRect(),
          { width: image.naturalWidth, height: image.naturalHeight }, getComputedStyle(image).objectPosition);
        context.drawImage(image, (draw.x - card.x) * sx, (draw.y - card.y) * sy, draw.width * sx, draw.height * sy);
        const photograph = context.getImageData(0, 0, canvas.width, canvas.height);
        const correction = context.createImageData(canvas.width, canvas.height);
        const priority = new Float32Array(canvas.width * canvas.height);
        const figureCaption = root.matches('.correspondence-author')
          ? root.querySelector<HTMLElement>('.correspondence-author-caption') : null;
        let figureInk: TavolaInk = 'light';
        if (figureCaption) {
          const rect = figureCaption.getBoundingClientRect();
          const left = Math.max(0, Math.floor((rect.left - card.left) * sx));
          const top = Math.max(0, Math.floor((rect.top - card.top) * sy));
          const width = Math.min(canvas.width - left, Math.ceil(rect.width * sx));
          const height = Math.min(canvas.height - top, Math.ceil(rect.height * sy));
          if (width > 0 && height > 0) figureInk = getTavolaFigureInk(context.getImageData(left, top, width, height).data);
        }
        const paintTextTone = (block: HTMLElement, ink: TavolaInk) => {
          const mask = document.createElement('canvas');
          mask.width = canvas.width;
          mask.height = canvas.height;
          const maskContext = mask.getContext('2d', { willReadFrequently: true });
          if (!maskContext) return;
          const bounds = block.getBoundingClientRect();
          const nodes = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
          let node: Node | null;
          // Follow the letters instead of filling caption rectangles. The soft
          // photographic correction is restricted to the glyphs and their halo.
          while ((node = nodes.nextNode())) {
            const style = getComputedStyle(node.parentElement ?? block);
            maskContext.font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * sx}px ${style.fontFamily}`;
            maskContext.fillStyle = maskContext.strokeStyle = '#fff';
            maskContext.lineWidth = 2 * sx;
            maskContext.lineJoin = 'round';
            maskContext.shadowColor = '#fff';
            maskContext.shadowBlur = 5 * sx;
            const range = document.createRange();
            const drawText = (text: string, start: number, end: number) => {
              range.setStart(node!, start);
              range.setEnd(node!, end);
              const rect = range.getBoundingClientRect();
              if (rect.top >= bounds.bottom || rect.bottom <= bounds.top || rect.left >= bounds.right) return;
              const x = (rect.left - card.left) * sx;
              const metrics = maskContext.measureText(text);
              const y = (rect.top - card.top) * sy + (metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent);
              maskContext.strokeText(text, x, y);
              maskContext.fillText(text, x, y);
            };
            for (const word of (node.textContent ?? '').matchAll(/\S+/gu)) {
              range.setStart(node, word.index);
              range.setEnd(node, word.index + word[0].length);
              if (range.getClientRects().length <= 1) drawText(word[0], word.index, word.index + word[0].length);
              else {
                let index = word.index;
                for (const character of word[0]) {
                  drawText(character, index, index + character.length);
                  index += character.length;
                }
              }
            }
          }
          const coverage = maskContext.getImageData(0, 0, mask.width, mask.height).data;
          const target = ink === 'dark' ? [255, 248, 237] : [48, 40, 32];
          for (let i = 0; i < coverage.length; i += 4) {
            const pixel = i / 4, weight = coverage[i + 3] / 255;
            if (!weight || weight < priority[pixel]) continue;
            const toneAlpha = photoFocus ? getTavolaPhotoFocusToneAlpha : getTavolaToneAlpha;
            const alpha = toneAlpha(photograph.data[i], photograph.data[i + 1], photograph.data[i + 2], ink) * weight;
            if (weight === priority[pixel] && alpha * 255 < correction.data[i + 3]) continue;
            priority[pixel] = weight;
            correction.data.set([...target, Math.round(alpha * 255)], i);
          }
        };
        const regions = root.querySelectorAll<HTMLElement>('[data-photo-ink], .correspondence-read-more, :scope > small');
        const blocks = new Set<HTMLElement>();
        regions.forEach(region => {
          const children = region.querySelectorAll<HTMLElement>('strong, em, .tavola-author-name, .correspondence-author-full-description');
          if (children.length) children.forEach(child => blocks.add(child));
          else blocks.add(region);
        });
        blocks.forEach(block => {
          // The preview museum pill has its own contrast-safe translucent
          // material; the photo sampler still protects the bare title/artist.
          if (photoFocus && block.matches('.tavola-museum-invitation')) return;
          if (getComputedStyle(block).display === 'none') return;
          const bounds = block.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(block);
          const pixels: number[] = [];
          // Range rectangles follow the actual lines, excluding empty caption space
          // and text hidden below a line clamp.
          for (const rect of range.getClientRects()) {
            const left = Math.max(0, Math.floor((Math.max(rect.left, bounds.left) - card.left) * sx));
            const top = Math.max(0, Math.floor((Math.max(rect.top, bounds.top) - card.top) * sy));
            const right = Math.min(canvas.width, Math.ceil((Math.min(rect.right, bounds.right) - card.left) * sx));
            const bottom = Math.min(canvas.height, Math.ceil((Math.min(rect.bottom, bounds.bottom) - card.top) * sy));
            if (right > left && bottom > top) {
              pixels.push(...context.getImageData(left, top, right - left, bottom - top).data);
            }
          }
          if (!pixels.length) return;
          const isHeading = block.matches('.correspondence-entry-label, .correspondence-reading-label, .correspondence-author-label, .daily-correspondences-seasonal-full-label, .tavola-seasonal-label');
          // Headings use their own sampled region; all other captions retain
          // the existing ink and photographic correction in each presentation.
          const ink = isHeading ? getTavolaPhotoInk(pixels) : photoFocus ? 'light' : figureCaption?.contains(block) ? figureInk
            : getTavolaPhotoInk(pixels, root.matches('.correspondence-music') ? 'light' : undefined);
          if (!block.matches('.correspondence-read-more')) paintTextTone(block, ink);
          const color = ink === 'dark' ? '#302820' : '#fff8ed';
          if (isHeading) block.style.setProperty('--tavola-heading-ink', color);
          block.style.color = color;
          block.style.textShadow = isHeading ? 'none' : ink === 'dark' ? '0 1px 2px #ffffff50' : '0 1px 3px #0009';
          block.style.setProperty('--correspondence-hover-ink', color);
          block.dataset.tavolaContrast = ink;
          changed.add(block);
        });
        if (tone) {
          tone.width = canvas.width;
          tone.height = canvas.height;
          tone.getContext('2d')?.putImageData(correction, 0, 0);
        }
        root.dataset.tavolaPhotoMeasured = 'true';
      } catch {
        // A restricted image keeps the light-ink fallback and lower soft shade.
        clear();
      }
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (active) measure(); });
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    root.querySelectorAll('[data-photo-ink]').forEach(element => resize.observe(element));
    const content = new MutationObserver(schedule);
    content.observe(root, { childList: true, subtree: true, characterData: true });
    const onLoad = (event: Event) => { if (event.target === root.querySelector('img')) measure(); };
    root.addEventListener('load', onLoad, true);
    desktop.addEventListener('change', schedule);
    void document.fonts.ready.then(() => { if (active) schedule(); });
    measure();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      content.disconnect();
      root.removeEventListener('load', onLoad, true);
      desktop.removeEventListener('change', schedule);
      clear();
    };
  }, [enabled, source, photoFocus]);
  return ref;
}
