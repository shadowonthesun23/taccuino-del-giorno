'use client';

import { useCallback, useRef } from 'react';

const revealedSources = new Set<string>();

/** Keep progressive/partially decoded pixels hidden without changing layout. */
export function prepareSoftImage(image: HTMLImageElement): () => void {
  const source = image.currentSrc || image.src;
  // Reopening an already displayed image is immediate. A first image that
  // downloaded before hydration must still receive its initial reveal.
  if (image.complete && (revealedSources.has(source) || image.naturalWidth === 0)) {
    image.removeAttribute('data-soft-image-pending');
    return () => {};
  }

  const view = image.ownerDocument.defaultView;
  const originalOpacity = image.style.opacity;
  const targetOpacity = view?.getComputedStyle(image).opacity || '1';
  let active = true;
  let decoding = false;
  let revealed = false;
  let animation: Animation | undefined;
  image.style.opacity = '0';

  const restore = () => {
    image.style.opacity = originalOpacity;
    image.removeAttribute('data-soft-image-pending');
  };
  const reveal = async () => {
    if (!active || decoding || revealed) return;
    decoding = true;
    try { await image.decode?.(); } catch { /* Some browsers reject decode despite a valid load. */ }
    decoding = false;
    if (!active || !image.complete || image.naturalWidth <= 0) return;
    revealed = true;
    revealedSources.add(image.currentSrc || image.src);
    if (revealedSources.size > 128) revealedSources.delete(revealedSources.values().next().value!);
    restore();
    if (!image.animate || view?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    animation = image.animate([{ opacity: 0 }, { opacity: targetOpacity }], {
      duration: 520,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    });
  };
  const onLoad = () => { void reveal(); };
  const onError = () => { active = false; restore(); };
  image.addEventListener('load', onLoad);
  image.addEventListener('error', onError);
  if (image.complete && image.naturalWidth > 0) void reveal();
  return () => {
    active = false;
    image.removeEventListener('load', onLoad);
    image.removeEventListener('error', onError);
    animation?.cancel();
    restore();
  };
}

/** Callback refs also handle conditional media and source changes before paint. */
export function useSoftImage(source: string | null | undefined) {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((image: HTMLImageElement | null) => {
    cleanup.current?.();
    cleanup.current = image && source ? prepareSoftImage(image) : null;
  }, [source]);
}
