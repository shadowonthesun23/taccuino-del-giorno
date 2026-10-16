'use client';

import { useLayoutEffect, useRef } from 'react';
import styles from './prototype.module.css';

/** Fit the original text to the space reserved by the adjacent editorial card.
 * Only local resizes/content changes are measured; nothing runs on scroll. */
export default function AdaptivePreviewText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const paragraph = ref.current;
    const copy = paragraph?.parentElement;
    if (!paragraph || !copy) return;
    let active = true;
    const fit = () => {
      if (!active) return;
      const lineHeight = parseFloat(getComputedStyle(paragraph).lineHeight);
      if (!lineHeight || !copy.clientHeight) return;
      const available = copy.getBoundingClientRect().bottom - paragraph.getBoundingClientRect().top
        - parseFloat(getComputedStyle(copy).paddingBottom);
      // Half a pixel tolerates fractional font metrics without losing a line.
      const lines = Math.max(1, Math.floor((available + .5) / lineHeight));
      const value = String(lines);
      if (paragraph.style.getPropertyValue('--preview-lines') !== value) {
        paragraph.style.setProperty('--preview-lines', value);
      }
    };
    const observer = new ResizeObserver(fit);
    observer.observe(copy);
    const heading = copy.querySelector('h3');
    if (heading) observer.observe(heading);
    fit();
    void document.fonts.ready.then(fit);
    return () => { active = false; observer.disconnect(); };
  }, [text]);
  return <p ref={ref} className={styles.adaptiveExcerpt}>{text}</p>;
}
