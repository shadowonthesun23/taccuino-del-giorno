'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export default function ArchiveAuthorName({ name }: { name: string }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const noteRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [noteBelow, setNoteBelow] = useState(false);

  const positionNote = useCallback(() => {
    const label = labelRef.current;
    const note = noteRef.current;
    const scroll = label?.closest('.archive-scroll');
    if (!label || !note || !scroll) return;
    const topEdge = scroll.getBoundingClientRect().top + (scroll.classList.contains('has-fade-top') ? 27 : 0);
    setNoteBelow(label.getBoundingClientRect().top - note.offsetHeight - 6 < topEdge);
  }, []);

  useEffect(() => {
    const label = labelRef.current;
    if (!label) return;
    let disposed = false;
    const measure = () => {
      if (!disposed) {
        setIsOverflowing(label.scrollWidth > label.clientWidth);
        positionNote();
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(label);
    const button = label.closest('button');
    button?.addEventListener('focus', positionNote);
    void document.fonts.ready.then(measure);
    return () => {
      disposed = true;
      observer.disconnect();
      button?.removeEventListener('focus', positionNote);
    };
  }, [name, positionNote]);

  return (
    <span className={`archive-entry-name${isOverflowing ? ' is-overflowing' : ''}`} onPointerEnter={positionNote}>
      <span ref={labelRef} className="archive-entry-title">{name}</span>
      {isOverflowing && (
        <span ref={noteRef} className={`archive-entry-name-note${noteBelow ? ' is-below' : ''}`} aria-hidden="true">{name}</span>
      )}
    </span>
  );
}
