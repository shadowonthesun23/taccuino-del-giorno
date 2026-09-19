'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, X } from 'lucide-react';
import type { AuthorWork, AuthorWorksCollection } from '@/lib/author-works';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { garamond, janeAust } from '@/lib/fonts';
import styles from './AuthorWorksDialog.module.css';

type AuthorWorksDialogProps = {
  collection: AuthorWorksCollection;
  isDark?: boolean;
  triggerLabel?: string;
};

function WorkCover({
  work,
  authorName,
  thumbnail = false,
}: {
  work: AuthorWork;
  authorName: string;
  thumbnail?: boolean;
}) {
  const [coverFailed, setCoverFailed] = useState(false);
  const cover = getRenderableImageUrl(work.cover);

  if (cover && !coverFailed) {
    return (
      <div className={`${styles.cover} ${thumbnail ? styles.thumbnail : ''}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.coverImage}
          src={cover}
          alt={`Copertina di ${work.title}`}
          onError={() => setCoverFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`${styles.cover} ${thumbnail ? styles.thumbnail : ''}`}
      data-work={work.id}
      role="img"
      aria-label={`Copertina editoriale segnaposto di ${work.title}`}
    >
      <span className={styles.coverAuthor}>{authorName}</span>
      <span className={styles.coverTitle}>{work.title}</span>
      <span className={styles.coverArtwork} aria-hidden="true" />
      <span className={styles.coverMark}>Day Atlas</span>
    </div>
  );
}

export default function AuthorWorksDialog({
  collection,
  isDark = false,
  triggerLabel = 'Scopri le opere',
}: AuthorWorksDialogProps) {
  const initialWorkId = collection.featuredWorkId ?? collection.works[0]?.id ?? '';
  const [isMounted, setIsMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [hasMoreScroll, setHasMoreScroll] = useState(false);
  const [selectedWorkId, setSelectedWorkId] = useState(initialWorkId);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const selectedWork = useMemo(
    () => collection.works.find((work) => work.id === selectedWorkId) ?? collection.works[0],
    [collection.works, selectedWorkId],
  );

  useEffect(() => {
    const mountedTimer = window.setTimeout(() => setIsMounted(true), 0);
    return () => window.clearTimeout(mountedTimer);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const scrollArea = scrollAreaRef.current;
    const updateScrollHint = () => {
      if (!scrollArea) return;
      setHasMoreScroll(scrollArea.scrollTop + scrollArea.clientHeight < scrollArea.scrollHeight - 2);
    };
    updateScrollHint();
    scrollArea?.addEventListener('scroll', updateScrollHint, { passive: true });

    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;

    const focusFrame = window.requestAnimationFrame(() => closeRef.current?.focus());

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        window.requestAnimationFrame(() => triggerRef.current?.focus());
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      scrollArea?.removeEventListener('scroll', updateScrollHint);
      setHasMoreScroll(false);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, [isOpen]);

  const closeDialog = () => {
    setIsOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const dialog = isMounted && selectedWork ? createPortal(
    <div
      className={`${styles.overlay} ${isOpen ? styles.overlayOpen : ''} ${isDark ? styles.overlayDark : ''} ${garamond.className}`}
      aria-hidden={!isOpen}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeDialog();
      }}
    >
      <section
        ref={dialogRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="author-works-title"
        aria-describedby={collection.subtitle ? 'author-works-subtitle' : undefined}
      >
        <button
          ref={closeRef}
          type="button"
          className={styles.close}
          onClick={closeDialog}
          aria-label="Chiudi le opere dell’autore"
        >
          <X className={styles.closeIcon} strokeWidth={1.35} aria-hidden="true" />
        </button>

          <div ref={scrollAreaRef} className={styles.scrollArea}>
          <header className={styles.header}>
            <p className={styles.breadcrumb}>
              Autori <span aria-hidden="true">/</span> {collection.authorName}
            </p>
            <h2 id="author-works-title" className={styles.title}>
              Le opere di {collection.authorName}
            </h2>
            {collection.subtitle ? (
              <p id="author-works-subtitle" className={`${styles.subtitle} ${janeAust.className}`}>
                {collection.subtitle}
              </p>
            ) : null}
          </header>

          <div className={styles.main}>
            <div className={`${styles.coverStage} ${styles.workSwap}`} key={`cover-${selectedWork.id}`}>
              <WorkCover work={selectedWork} authorName={collection.authorName} />
            </div>

            <article className={`${styles.details} ${styles.workSwap}`} key={`details-${selectedWork.id}`}>
              <h3 className={styles.workTitle}>{selectedWork.title}</h3>
              {(selectedWork.year || selectedWork.type) ? (
                <p className={styles.metadata}>
                  {selectedWork.year ? <span>{selectedWork.year}</span> : null}
                  {selectedWork.type ? <span>{selectedWork.type}</span> : null}
                </p>
              ) : null}
              <div className={styles.rule} aria-hidden="true" />
              {selectedWork.description ? <p className={styles.description}>{selectedWork.description}</p> : null}
              {selectedWork.note ? <p className={styles.note}>“{selectedWork.note}”</p> : null}
            </article>
          </div>

          <nav className={styles.selector} aria-label={`Opere di ${collection.authorName}`}>
            <p className={styles.selectorLabel}>Sfoglia la selezione</p>
            <div className={styles.worksList}>
              {collection.works.map((work) => {
                const isSelected = work.id === selectedWork.id;
                return (
                  <button
                    key={work.id}
                    type="button"
                    className={`${styles.workButton} ${isSelected ? styles.workButtonSelected : ''}`}
                    onClick={() => setSelectedWorkId(work.id)}
                    aria-pressed={isSelected}
                    aria-label={`Mostra ${work.title}`}
                  >
                    <WorkCover work={work} authorName={collection.authorName} thumbnail />
                    <span className={styles.workButtonTitle}>{work.title}</span>
                  </button>
                );
              })}
            </div>
          </nav>

          <footer className={styles.footer}>
            <p className={styles.footerLine}>{collection.quote ?? 'Letture che restano.'}</p>
            <p className={`${styles.footerSignature} ${janeAust.className}`}>Day Atlas</p>
          </footer>
          </div>
          <div className={`${styles.scrollHint} ${hasMoreScroll ? styles.scrollHintVisible : ''}`} aria-hidden="true">
            <span className={styles.scrollHintChevron} />
          </div>
        </section>
    </div>,
    document.body,
  ) : null;

  return (
    <div className={styles.feature}>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${isDark ? styles.triggerDark : ''}`}
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <BookOpen className={styles.triggerIcon} strokeWidth={1.45} aria-hidden="true" />
        <span>{triggerLabel}</span>
      </button>
      {dialog}
    </div>
  );
}
