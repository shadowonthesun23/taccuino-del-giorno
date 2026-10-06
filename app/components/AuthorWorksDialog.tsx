'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, BookMarked, BookOpen, Eye, Headphones, Library, X } from 'lucide-react';
import { normalizeAuthorWorksName, sanitizeAuthorWorkResources, type AuthorWork, type AuthorWorkResourceKind, type AuthorWorksCollection } from '@/lib/author-works';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { garamond, janeAust } from '@/lib/fonts';
import styles from './AuthorWorksDialog.module.css';

const resourceLabels: Record<AuthorWorkResourceKind, string> = {
  read: 'Leggi online',
  preview: 'Sfoglia un’anteprima',
  borrow: 'Prendilo in prestito',
  library: 'Trova in biblioteca',
  audio: 'Ascolta',
};

const providerLabels = {
  googlebooks: 'Google Books',
  openlibrary: 'Open Library',
  sbn: 'SBN',
  wikisource: 'Wikisource',
  gutenberg: 'Project Gutenberg',
  librivox: 'LibriVox',
} as const;

const resourceIcons = {
  read: BookOpen,
  preview: Eye,
  borrow: BookMarked,
  library: Library,
  audio: Headphones,
} as const;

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
      role="img"
      aria-label={`Copertina editoriale segnaposto di ${work.title}`}
    >
      <span className={styles.coverAuthor}>{authorName}</span>
      <span className={styles.coverTitle}>{work.title}</span>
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
  const [worksScrollState, setWorksScrollState] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });
  const [selectedWorkId, setSelectedWorkId] = useState(initialWorkId);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const worksScrollerRef = useRef<HTMLDivElement>(null);
  const worksListRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const workTitleRef = useRef<HTMLHeadingElement>(null);

  const selectedWork = useMemo(
    () => collection.works.find((work) => work.id === selectedWorkId) ?? collection.works[0],
    [collection.works, selectedWorkId],
  );
  const works = collection.works;
  const resources = sanitizeAuthorWorkResources(selectedWork?.resources);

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

  useEffect(() => {
    if (!isOpen || works.length === 0) return;

    const scroller = worksScrollerRef.current;
    const list = worksListRef.current;
    if (!scroller || !list) return;

    const updateWorksScrollState = () => {
      const maxScrollLeft = Math.max(0, list.scrollWidth - list.clientWidth);
      const controlPadding = list.classList.contains(styles.worksListWithControls)
        ? Number.parseFloat(window.getComputedStyle(list).getPropertyValue('--works-control-padding')) || 0
        : 0;
      const hasOverflow = maxScrollLeft - controlPadding * 2 > 2;
      const nextState = {
        hasOverflow,
        canScrollLeft: hasOverflow && list.scrollLeft > 2,
        canScrollRight: hasOverflow && list.scrollLeft < maxScrollLeft - 2,
      };

      setWorksScrollState((current) => (
        current.hasOverflow === nextState.hasOverflow
        && current.canScrollLeft === nextState.canScrollLeft
        && current.canScrollRight === nextState.canScrollRight
          ? current
          : nextState
      ));
    };

    updateWorksScrollState();
    list.addEventListener('scroll', updateWorksScrollState, { passive: true });
    window.addEventListener('resize', updateWorksScrollState, { passive: true });

    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateWorksScrollState);
    resizeObserver?.observe(scroller);
    resizeObserver?.observe(list);

    return () => {
      list.removeEventListener('scroll', updateWorksScrollState);
      window.removeEventListener('resize', updateWorksScrollState);
      resizeObserver?.disconnect();
    };
  }, [isOpen, works.length, worksScrollState.hasOverflow]);

  const closeDialog = () => {
    setIsOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const selectWork = (workId: string) => {
    setSelectedWorkId(workId);
    window.requestAnimationFrame(() => workTitleRef.current?.focus());
  };

  const scrollWorks = (direction: -1 | 1) => {
    const list = worksListRef.current;
    if (!list) return;
    list.scrollBy({ left: direction * Math.max(120, list.clientWidth * 0.72), behavior: 'smooth' });
  };

  const dialog = isMounted && selectedWork ? createPortal(
    <div
      className={`${styles.overlay} ${isOpen ? styles.overlayOpen : ''} ${isDark ? styles.overlayDark : ''} ${garamond.className}`}
      aria-hidden={!isOpen}
      inert={!isOpen}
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
          aria-label="Chiudi la biblioteca dell’autore"
        >
          <X className={styles.closeIcon} strokeWidth={1.35} aria-hidden="true" />
        </button>

        <div ref={scrollAreaRef} className={`${styles.scrollArea} ${hasMoreScroll ? styles.scrollAreaHasMore : ''}`}>
          <header className={styles.header}>
            <p className={styles.kicker}>Biblioteca dell’autore</p>
            <h2 id="author-works-title" className={`${styles.title} ${janeAust.className}`}>
              {collection.authorName}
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
              <h3 ref={workTitleRef} className={styles.workTitle} tabIndex={-1}>{selectedWork.title}</h3>
              {selectedWork.originalTitle && normalizeAuthorWorksName(selectedWork.originalTitle) !== normalizeAuthorWorksName(selectedWork.title) ? (
                <p className={styles.originalTitle}>Titolo originale · {selectedWork.originalTitle}</p>
              ) : null}
              {(selectedWork.year || selectedWork.type) ? (
                <p className={styles.metadata}>
                  {selectedWork.year ? <span>{selectedWork.year}</span> : null}
                  {selectedWork.type ? <span>{selectedWork.type}</span> : null}
                </p>
              ) : null}
              <div className={styles.rule} aria-hidden="true" />
              {selectedWork.description ? <p className={styles.description}>{selectedWork.description}</p> : null}
              {selectedWork.note ? <p className={styles.note}>“{selectedWork.note}”</p> : null}
              {resources.length > 0 ? (
                <section className={styles.resources} aria-label={`Continua la lettura di ${selectedWork.title}`}>
                  <h4 className={styles.resourcesTitle}>Continua la lettura</h4>
                  <div className={styles.resourceList}>
                    {resources.map((resource) => {
                      const Icon = resourceIcons[resource.kind];
                      const label = resource.label ?? resourceLabels[resource.kind];
                      const provider = providerLabels[resource.provider];
                      return (
                        <a
                          key={`${resource.provider}-${resource.kind}-${resource.url}`}
                          className={styles.resourceLink}
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${label}, ${provider} (si apre in una nuova scheda)`}
                        >
                          <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                          <span className={styles.resourceLabel}>{label}</span>
                          <span className={styles.resourceProvider}>{provider}</span>
                          <ArrowUpRight size={15} strokeWidth={1.4} aria-hidden="true" />
                        </a>
                      );
                    })}
                  </div>
                </section>
              ) : null}
            </article>
          </div>

          {works.length > 0 ? (
            <nav className={styles.selector} aria-label={`Altre opere di ${collection.authorName}`}>
              <p className={styles.selectorLabel}>Le altre opere</p>
              <div ref={worksScrollerRef} className={styles.worksScroller}>
                {worksScrollState.canScrollLeft ? (
                  <button
                    type="button"
                    className={`${styles.scrollHint} ${styles.scrollHintLeft}`}
                    onClick={() => scrollWorks(-1)}
                    aria-label="Scorri le altre opere verso sinistra"
                  >
                    <span aria-hidden="true">‹</span>
                  </button>
                ) : null}
                <div
                  ref={worksListRef}
                  className={`${styles.worksList} ${worksScrollState.hasOverflow ? styles.worksListWithControls : ''}`}
                >
                  {works.map((work) => (
                    <button
                      key={work.id}
                      type="button"
                      className={styles.workButton}
                      onClick={() => selectWork(work.id)}
                      aria-label={`Mostra ${work.title}`}
                      aria-pressed={work.id === selectedWorkId}
                    >
                      <WorkCover work={work} authorName={collection.authorName} thumbnail />
                      <span className={styles.workButtonTitle}>{work.title}</span>
                    </button>
                  ))}
                </div>
                {worksScrollState.canScrollRight ? (
                  <button
                    type="button"
                    className={`${styles.scrollHint} ${styles.scrollHintRight}`}
                    onClick={() => scrollWorks(1)}
                    aria-label="Scorri le altre opere verso destra"
                  >
                    <span aria-hidden="true">›</span>
                  </button>
                ) : null}
              </div>
            </nav>
          ) : null}

          {collection.quote ? (
            <footer className={styles.footer}>
              <p className={styles.footerLine}>{collection.quote}</p>
              <p className={`${styles.footerSignature} ${janeAust.className}`}>Day Atlas</p>
            </footer>
          ) : null}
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
        className={`${styles.trigger} ${styles.triggerCompact} notebook-action notebook-action-secondary ${isDark ? 'is-dark' : ''}`}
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
