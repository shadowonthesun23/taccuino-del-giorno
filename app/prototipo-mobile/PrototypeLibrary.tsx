'use client';

/* eslint-disable @next/next/no-img-element -- existing library covers, through the existing proxy. */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUpRight, BookOpen, X } from 'lucide-react';
import { useTheme } from '@/app/components/ThemeProvider';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { garamond } from '@/lib/fonts';
import { isShareBackdropClick, mountShareDialog } from '@/lib/share/dialog';
import { normalizeAuthorWorksName, sanitizeAuthorWorkResources, type AuthorWork, type AuthorWorksCollection } from '@/lib/author-works';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './library.module.css';

const providers = { googlebooks: 'Google Books', openlibrary: 'Open Library', sbn: 'SBN', wikisource: 'Wikisource', gutenberg: 'Project Gutenberg', librivox: 'LibriVox' };
const resourceLabels = { read: 'Leggi online', preview: 'Sfoglia un’anteprima', borrow: 'Prendilo in prestito', library: 'Trova in biblioteca', audio: 'Ascolta' };

function Cover({ work, detail = false, eager = false }: { work: AuthorWork; detail?: boolean; eager?: boolean }) {
  const { p } = usePrototypeLanguage();
  const [failed, setFailed] = useState(false);
  const original = work.cover || '';
  // Open Library already provides M/L renditions of the same cover. Other
  // sources (including editorial uploads) retain their exact original URL.
  const medium = /^https:\/\/covers\.openlibrary\.org\/b\/(?:id|isbn)\/[^/?]+-L\.jpg(?:\?.*)?$/u.test(original)
    ? original.replace(/-L\.jpg/u, '-M.jpg') : original;
  const src = getRenderableImageUrl(detail ? original : medium);
  return <div className={`${styles.cover} ${detail ? styles.detailCover : ''}`}>
    {src && !failed ? <img src={src} width="128" height="192" alt={`Copertina di ${work.title}`}
      loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />
      : <span className={styles.unavailable}><BookOpen aria-hidden="true" /><span>{p('Copertina non disponibile')}</span></span>}
  </div>;
}

function LibrarySheet({ collection, triggerRef, onDismiss }: {
  collection: AuthorWorksCollection; triggerRef: RefObject<HTMLButtonElement | null>; onDismiss: () => void;
}) {
  const { p } = usePrototypeLanguage();
  const { isDark } = useTheme();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const selectedTrigger = useRef<HTMLButtonElement | null>(null);
  const shelfOffset = useRef(0);
  const lastWork = useRef<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = collection.works.find(work => work.id === selectedId);
  const resources = sanitizeAuthorWorkResources(selected?.resources);
  const close = useCallback(() => {
    if (closeTimer.current) return;
    setVisible(false);
    closeTimer.current = setTimeout(onDismiss, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  }, [onDismiss]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const cleanup = mountShareDialog(dialog, close, triggerRef.current);
    const frame = requestAnimationFrame(() => setVisible(true));
    window.addEventListener('popstate', close);
    let x = 0, y = 0;
    const start = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      x = event.touches[0].clientX; y = event.touches[0].clientY;
    };
    const move = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - x, dy = event.touches[0].clientY - y;
      x = event.touches[0].clientX; y = event.touches[0].clientY;
      if (!dy || Math.abs(dx) >= Math.abs(dy)) return;
      // Only contain vertical movement that no inner scroller can consume.
      // Horizontal shelf gestures, taps and pinch zoom remain native.
      let node = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-library-scroll]') : null;
      while (node && dialog.contains(node)) {
        if (node.scrollHeight > node.clientHeight + 1 && (dy > 0 ? node.scrollTop > 0 : node.scrollTop < node.scrollHeight - node.clientHeight - 1)) return;
        node = node.parentElement?.closest<HTMLElement>('[data-library-scroll]') ?? null;
      }
      if (event.cancelable) event.preventDefault();
    };
    dialog.addEventListener('touchstart', start, { passive: true });
    dialog.addEventListener('touchmove', move, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      if (closeTimer.current) clearTimeout(closeTimer.current);
      window.removeEventListener('popstate', close);
      dialog.removeEventListener('touchstart', start); dialog.removeEventListener('touchmove', move);
      cleanup();
    };
  }, [close, triggerRef]);

  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    if (selectedId) titleRef.current?.focus({ preventScroll: true });
    else if (shelfRef.current && lastWork.current) {
      shelfRef.current.scrollLeft = shelfOffset.current;
      selectedTrigger.current?.focus({ preventScroll: true });
    }
  }, [selectedId]);

  useLayoutEffect(() => {
    if (selectedId) return;
    const dialog = dialogRef.current;
    const body = bodyRef.current;
    const view = body?.firstElementChild;
    const header = dialog?.querySelector('header');
    if (!dialog || !body || !view || !header) return;
    // Measure only intrinsic shelf/header content, never the animated sheet or
    // scroll position. Covers already reserve their height before loading.
    const measure = () => {
      const padding = getComputedStyle(body);
      const height = Math.ceil(header.getBoundingClientRect().height + view.getBoundingClientRect().height
        + parseFloat(padding.paddingTop) + parseFloat(padding.paddingBottom) + 2);
      const value = `${height}px`;
      if (dialog.style.getPropertyValue('--library-shelf-height') !== value) dialog.style.setProperty('--library-shelf-height', value);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header); observer.observe(view);
    return () => observer.disconnect();
  }, [selectedId]);

  return createPortal(<dialog ref={dialogRef} className={`${styles.sheet} ${garamond.className}`} data-theme={isDark ? 'dark' : 'light'}
    data-visible={visible} data-view={selected ? 'detail' : 'shelf'} aria-labelledby="prototype-library-title"
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (isShareBackdropClick(event, event.currentTarget)) close(); }}>
    <header className={styles.header}>
      <div><p>{p('La biblioteca')}</p><h2 id="prototype-library-title">{p('Le opere di')} {collection.authorName}</h2></div>
      <button type="button" className={styles.iconButton} aria-label={p("Chiudi la biblioteca")} onClick={close}><X aria-hidden="true" /></button>
    </header>
    <div ref={bodyRef} className={styles.body} data-library-scroll>
      {selected ? <article key={selected.id} className={styles.view}>
        <button className={styles.back} type="button" onClick={() => setSelectedId(null)}><ArrowLeft aria-hidden="true" />{p('Allo scaffale')}</button>
        <Cover work={selected} detail eager />
        <h3 ref={titleRef} tabIndex={-1} className={styles.workTitle}>{selected.title}</h3>
        <p className={styles.author}>{collection.authorName}</p>
        {selected.originalTitle && normalizeAuthorWorksName(selected.originalTitle) !== normalizeAuthorWorksName(selected.title)
          ? <p className={styles.metadata}>{p('Titolo originale')} · {selected.originalTitle}</p> : null}
        {selected.type || selected.year ? <p className={styles.metadata}>{[selected.type, selected.year].filter(Boolean).join(' · ')}</p> : null}
        {selected.description ? <p className={styles.description}>{selected.description}</p> : null}
        {selected.note ? <p className={styles.note}>{selected.note}</p> : null}
        {resources.length ? <nav className={styles.resources} aria-label={`Consulta ${selected.title}`}>
          {resources.map(resource => <a key={`${resource.provider}-${resource.kind}-${resource.url}`} href={resource.url} target="_blank" rel="noopener noreferrer">
            <span>{resource.label || p(resourceLabels[resource.kind])}<small>{providers[resource.provider]}</small></span><ArrowUpRight aria-hidden="true" />
          </a>)}
        </nav> : null}
      </article> : <div className={styles.view}>
        <div ref={shelfRef} className={styles.shelf} data-library-scroll role="list" aria-label={`Scaffale di ${collection.authorName}`}>
          {collection.works.map((work, index) => <div key={work.id} role="listitem" className={styles.book}>
            <button type="button" ref={node => { if (work.id === lastWork.current) selectedTrigger.current = node; }} aria-label={`${p('Esplora')} ${work.title}`}
              onClick={() => { shelfOffset.current = shelfRef.current?.scrollLeft ?? 0; lastWork.current = work.id; setSelectedId(work.id); }}>
              <Cover work={work} eager={index < 2} /><h3>{work.title}</h3>
              {work.type ? <p className={styles.metadata}>{work.type}</p> : null}
            </button>
          </div>)}
        </div>
      </div>}
    </div>
  </dialog>, document.body);
}

export default function PrototypeLibrary({ collection, onActiveChange }: {
  collection: AuthorWorksCollection | null; onActiveChange: (active: boolean) => void;
}) {
  const { p } = usePrototypeLanguage();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dismiss = useCallback(() => {
    setOpen(false); onActiveChange(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }, [onActiveChange]);
  if (!collection?.works.length) return null;
  return <>
    <div className={styles.entry}>
      <button ref={triggerRef} type="button" className={styles.trigger} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setOpen(true); onActiveChange(true); }}><BookOpen aria-hidden="true" />{p('Esplora le opere')}</button>
    </div>
    {open ? <LibrarySheet collection={collection} triggerRef={triggerRef} onDismiss={dismiss} /> : null}
  </>;
}
