'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { annotationKey, occurrenceStart, type DailyAnnotation } from '@/lib/annotations';
import styles from './AnnotatedText.module.css';

type Mark = { key: string; left: number; top: number; width: number; height: number; path: string; overlap?: string; style: DailyAnnotation['style']; length: number };

function hashText(text: string) {
  let hash = 2166136261;
  for (const character of text) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function underlinePath(width: number, seed: number) {
  const drift = (shift: number) => (((seed >>> shift) & 15) / 15 - 0.5) * 1.1;
  return `M 1 ${5 + drift(0)} C ${width * 0.18} ${4.6 + drift(4)}, ${width * 0.34} ${5.4 + drift(8)}, ${width * 0.51} ${5 + drift(12)} S ${width * 0.83} ${4.7 + drift(16)}, ${width - 1} ${5 + drift(20)}`;
}

function highlightPath(width: number, height: number, seed: number) {
  const drift = (shift: number) => (((seed >>> shift) & 15) / 15 - 0.5) * 1.1;
  return `M 1 ${height * 0.18 + drift(0)}
    Q ${width * 0.22} ${height * 0.07 + drift(4)}, ${width * 0.48} ${height * 0.14 + drift(8)}
    Q ${width * 0.75} ${height * 0.22 + drift(12)}, ${width - 1} ${height * 0.09 + drift(16)}
    L ${width - 2 + drift(20)} ${height * 0.83}
    Q ${width * 0.7} ${height * 0.96 + drift(0)}, ${width * 0.49} ${height * 0.88 + drift(4)}
    Q ${width * 0.2} ${height * 0.81 + drift(8)}, ${1 + drift(12)} ${height * 0.94} Z`;
}

function highlightOverlap(width: number, height: number, seed: number) {
  const drift = (((seed >>> 7) & 15) / 15 - 0.5) * 0.8;
  return `M ${width * 0.1} ${height * 0.51 + drift} Q ${width * 0.43} ${height * 0.45}, ${width * 0.67} ${height * 0.53} L ${width * 0.9} ${height * 0.57 + drift} Q ${width * 0.54} ${height * 0.68}, ${width * 0.24} ${height * 0.61} Z`;
}

function textNodes(root: Node): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const result: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) result.push(node as Text);
  return result;
}

function rangeForOffsets(nodes: Text[], start: number, end: number): Range | null {
  let offset = 0;
  let startNode: Text | null = null;
  let endNode: Text | null = null;
  let startOffset = 0;
  let endOffset = 0;
  for (const node of nodes) {
    const next = offset + node.length;
    if (!startNode && start >= offset && start < next) {
      startNode = node;
      startOffset = start - offset;
    }
    if (startNode && end <= next) {
      endNode = node;
      endOffset = end - offset;
      break;
    }
    offset = next;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

function buildMark(rect: DOMRect, anchor: DOMRect, fontSize: number, seed: number, annotation: DailyAnnotation, index: number): Mark {
  const key = `${annotationKey(annotation)}:${index}`;
  if (annotation.style === 'highlight') {
    const width = rect.width + 8;
    const height = fontSize * 0.68;
    return {
      key, left: rect.left - anchor.left - 4, top: rect.bottom - anchor.top - fontSize * 0.78,
      width, height, path: highlightPath(width, height, seed), overlap: highlightOverlap(width, height, seed),
      style: 'highlight', length: 0,
    };
  }
  const width = rect.width + 2;
  return {
    key, left: rect.left - anchor.left - 1,
    top: rect.bottom - anchor.top - Math.max(3, fontSize * 0.2) - 5,
    width, height: 10, path: underlinePath(width, seed), style: 'underline', length: width + 12,
  };
}

export default function AnnotatedText({
  text, target, date, annotations, children,
}: {
  text: string;
  target: string;
  date: string;
  annotations: DailyAnnotation[];
  children?: ReactNode;
}) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const [measurement, setMeasurement] = useState<{ key: string; marks: Mark[] } | null>(null);
  const [enteredKey, setEnteredKey] = useState<string | null>(null);
  const relevantJson = JSON.stringify(annotations.filter((item) => item.target === target && occurrenceStart(text, item.text, item.occurrence) >= 0));
  const relevant = useMemo(() => JSON.parse(relevantJson) as DailyAnnotation[], [relevantJson]);
  const key = JSON.stringify([date, target, text, relevant]);
  const entered = enteredKey === key;
  const marks = measurement?.key === key ? measurement.marks : [];

  useEffect(() => {
    const host = hostRef.current;
    if (!host || relevant.length === 0) return;
    let disposed = false;
    const measure = () => {
      const nodes = textNodes(host);
      const renderedText = nodes.map((node) => node.data).join('');
      const anchor = host.getClientRects()[0];
      if (!anchor) return;
      const fontSize = Number.parseFloat(getComputedStyle(host).fontSize);
      const next: Mark[] = [];
      for (const annotation of relevant) {
        const start = occurrenceStart(renderedText, annotation.text, annotation.occurrence);
        if (start < 0) continue;
        const range = rangeForOffsets(nodes, start, start + annotation.text.length);
        if (!range) continue;
        const seed = hashText(`${date}:${target}:${annotation.text}:${annotation.occurrence}:${annotation.style}`);
        Array.from(range.getClientRects()).forEach((rect, index) => {
          if (rect.width > 4) next.push(buildMark(rect, anchor, fontSize, seed + index * 97, annotation, index));
        });
      }
      setMeasurement({ key, marks: next });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host.parentElement ?? host);
    window.addEventListener('resize', measure);
    document.fonts.addEventListener('loadingdone', measure);
    void document.fonts.ready.then(() => { if (!disposed) measure(); });
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', measure);
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [date, key, relevant, target]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || marks.length === 0 || entered) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setEnteredKey(key);
        observer.disconnect();
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [entered, key, marks.length]);

  if (relevant.length === 0) return children ?? text;

  return (
    <span ref={hostRef} className={styles.host}>
      {children ?? text}
      {marks.map((mark) => (
        <svg
          key={mark.key}
          className={`${styles.mark} ${styles[mark.style]}`}
          aria-hidden="true"
          data-export-ignore
          focusable="false"
          width={mark.width}
          height={mark.height}
          viewBox={`0 0 ${mark.width} ${mark.height}`}
          style={{ left: mark.left, top: mark.top }}
        >
          <path
            d={mark.path}
            strokeDasharray={mark.style === 'underline' ? mark.length : undefined}
            strokeDashoffset={mark.style === 'underline' ? entered ? 0 : mark.length : undefined}
            style={mark.style === 'highlight' ? { clipPath: entered ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)' } : undefined}
          />
          {mark.overlap ? <path d={mark.overlap} style={{ clipPath: entered ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)' }} /> : null}
        </svg>
      ))}
    </span>
  );
}
