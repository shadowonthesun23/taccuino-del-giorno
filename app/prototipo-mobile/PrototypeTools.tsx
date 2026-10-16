'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import { LANGUAGES, THEME_MODE_COPY, SYSTEM_THEME_DESCRIPTION } from '@/app/components/language-config';
import MobileToolsPanel from '@/app/components/MobileToolsPanel';
import CompactArchiveEntries from './CompactArchiveEntries';
import SavedCardsList from '@/app/components/SavedCardsList';
import { useSavedCards } from '@/app/components/useSavedCards';
import { useTheme } from '@/app/components/ThemeProvider';
import { filterArchiveItems, getArchiveCenteredScrollTop, getArchiveRenderGroups, getArchiveSelectionRestorePlan, getPublicArchiveItems, groupByMonth } from '@/lib/archive-utils';
import { formatDataItaliana, getRomeDateIso, getSavedVisitedDates, normalizeArchiveText } from '@/lib/date-utils';
import { garamond } from '@/lib/fonts';
import { isShareBackdropClick, mountShareDialog } from '@/lib/share/dialog';
import type { ArchivioItem, SavedCardItem } from '@/lib/types';
import { usePrototypeLanguage } from './PrototypeLanguage';
import { prototypeArchiveCache } from './prototype-archive-cache';
import styles from './prototype.module.css';

const subscribeClient = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function CollectionSheet({ title, kind, triggerRef, bodyRef, onClose, children }: {
  title: string; kind: 'archive' | 'saved'; triggerRef: RefObject<HTMLButtonElement | null>; onClose: () => void; children: ReactNode;
  bodyRef: RefObject<HTMLDivElement | null>;
}) {
  const { p } = usePrototypeLanguage();
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const [visible, setVisible] = useState(false);
  const [entered, setEntered] = useState(kind !== 'archive' || prototypeArchiveCache.peek() !== null);
  const requestClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setVisible(false);
    onClose();
  }, [onClose]);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const cleanup = mountShareDialog(dialog, requestClose, triggerRef.current);
    let nextFrame = 0;
    let contentTimer = 0;
    const frame = requestAnimationFrame(() => {
      nextFrame = requestAnimationFrame(() => {
        if (closing.current) return;
        // Paint before transitioning. Defer cold rows/thumbnail decoding until
        // after entry; a warm archive already has its content at first paint.
        setVisible(true);
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setEntered(true);
        else contentTimer = window.setTimeout(() => {
          if (!closing.current && dialog.dataset.visible === 'true') setEntered(true);
        }, 200);
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(nextFrame); clearTimeout(contentTimer); cleanup(); };
  }, [requestClose, triggerRef]);
  return createPortal(<dialog ref={ref} className={`${styles.collectionSheet} ${garamond.className}`}
    data-prototype-collection data-collection={kind} data-visible={visible} aria-label={title}
    onTransitionEnd={event => {
      if (event.target === event.currentTarget && event.propertyName === 'transform'
        && !closing.current && event.currentTarget.dataset.visible === 'true') setEntered(true);
    }}
    onCancel={(event) => { event.preventDefault(); requestClose(); }}
    onClick={(event) => { if (isShareBackdropClick(event, event.currentTarget)) requestClose(); }}>
    <header className={styles.collectionHeader}>
      <h2>{title}</h2>
      <button type="button" className={styles.iconButton} aria-label={`${p('Chiudi')} ${title}`} onClick={requestClose}><X aria-hidden="true" /></button>
    </header>
    <div ref={bodyRef} className={styles.collectionBody}>{entered ? children : <p role="status">{p('Caricamento dell’archivio…')}</p>}</div>
  </dialog>, document.body);
}

function ArchiveContents({ date, scrollRef, onSelect }: {
  date: string; scrollRef: RefObject<HTMLDivElement | null>; onSelect: (date: string) => void;
}) {
  const { language, p } = usePrototypeLanguage();
  const [items, setItems] = useState<ArchivioItem[]>(() => prototypeArchiveCache.peek() ?? []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() => prototypeArchiveCache.peek() !== null ? 'ready' : 'loading');
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(45);
  const [visited] = useState(getSavedVisitedDates);
  const restoreDate = useRef<string | null>(date);
  useEffect(() => {
    let current = true;
    prototypeArchiveCache.load().then((rows) => {
      if (current) { setItems(rows); setStatus('ready'); }
    }).catch(() => {
      if (current && prototypeArchiveCache.peek() === null) setStatus('error');
    });
    return () => { current = false; };
  }, [attempt]);
  const today = getRomeDateIso();
  const filtered = useMemo(() => filterArchiveItems(getPublicArchiveItems(items, today),
    normalizeArchiveText(query.trim()), formatDataItaliana), [items, today, query]);
  const groups = useMemo(() => getArchiveRenderGroups(groupByMonth(filtered, language), query.trim() ? Infinity : limit), [filtered, query, limit, language]);
  useLayoutEffect(() => {
    const selectedDate = restoreDate.current;
    if (!selectedDate || status !== 'ready') return;
    const plan = getArchiveSelectionRestorePlan(filtered, selectedDate, limit, 45);
    if (!plan) { restoreDate.current = null; return; }
    if (!query.trim() && plan.visibleCount > limit) {
      setLimit(plan.visibleCount);
      return;
    }
    // A cached list mounts before CollectionSheet's layout effect opens the
    // native dialog. Measure on the next frame, once its scrollport exists.
    const frame = requestAnimationFrame(() => {
      const container = scrollRef.current;
      const target = container?.querySelector<HTMLElement>(`[data-archive-date="${selectedDate}"]`);
      if (!container || !target || !container.clientHeight) return;
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      container.scrollTop = getArchiveCenteredScrollTop({
        currentScrollTop: container.scrollTop,
        containerTop: containerRect.top,
        entryTop: targetRect.top,
        containerHeight: container.clientHeight,
        entryHeight: targetRect.height,
        maxScrollTop: Math.max(0, container.scrollHeight - container.clientHeight),
      });
      restoreDate.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [filtered, groups, limit, query, scrollRef, status]);
  const formatter = useMemo(() => new Intl.DateTimeFormat(language.toLowerCase(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), [language]);
  return <>
    <label className={styles.archiveSearch}><Search aria-hidden="true" />
      <input type="search" aria-label={p("Cerca figura, data o tema")} placeholder={p("Cerca figura, data o tema")} value={query}
        onChange={(event) => { restoreDate.current = null; setQuery(event.target.value); setLimit(45); }} />
    </label>
    {status === 'loading' ? <p role="status">{p('Caricamento dell’archivio…')}</p>
      : status === 'error' ? <div role="alert"><p>{p('Archivio non disponibile.')}</p><button type="button" className={styles.collectionLink}
        onClick={() => { setStatus('loading'); setAttempt(value => value + 1); }}>{p('Riprova')}</button></div>
        : <>
          <CompactArchiveEntries groups={groups} today={today} selectedDate={date} visitedDates={visited}
            dateFormatter={formatter} onSelect={onSelect} />
          {!filtered.length ? <p>{p('Nessun risultato trovato.')}</p> : null}
          {!query.trim() && limit < filtered.length ? <button type="button" className={styles.collectionLink}
            onClick={() => setLimit(value => value + 45)}>{p('Altri giorni')}</button> : null}
        </>}
  </>;
}

function SavedContents({ onOpen }: { onOpen: (item: SavedCardItem) => void }) {
  const { language, p } = usePrototypeLanguage();
  const { items, remove } = useSavedCards();
  return items.length ? <>
    <SavedCardsList items={items} language={language} onOpen={onOpen} onRemove={remove} />
    <p className={styles.collectionNote}>{p('Le schede si riaprono nelle letture del prototipo.')}</p>
  </> : <p>{p('Qui ritroverai le schede che vorrai tenere con te.')}</p>;
}

export default function PrototypeTools({ open, date, triggerRef, onRequestClose, onActiveChange, onSelectDay, onOpenSaved }: {
  open: boolean; date: string; triggerRef: RefObject<HTMLButtonElement | null>;
  onRequestClose: () => void; onActiveChange: (active: boolean) => void;
  onSelectDay: (date: string) => void; onOpenSaved: (item: SavedCardItem) => void;
}) {
  const { language, p, loading, selectLanguage } = usePrototypeLanguage();
  const { themeMode, setThemeMode } = useTheme();
  const mounted = useSyncExternalStore(subscribeClient, clientSnapshot, serverSnapshot);
  const [collection, setCollection] = useState<'archive' | 'saved' | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const toolsRoot = useRef<HTMLDivElement>(null);
  const collectionBodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = toolsRoot.current;
    if (!open || !root) return;
    const documentRoot = document.documentElement;
    const previousOverflow = documentRoot.style.overflow;
    documentRoot.style.overflow = 'hidden';
    let x = 0;
    let y = 0;
    const start = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      x = event.touches[0].clientX;
      y = event.touches[0].clientY;
    };
    const move = (event: TouchEvent) => {
      // Leave taps, horizontal gestures and multi-touch (including zoom) alone.
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - x;
      const dy = touch.clientY - y;
      x = touch.clientX;
      y = touch.clientY;
      if (!dy || Math.abs(dx) >= Math.abs(dy)) return;
      const scroller = event.target instanceof Element
        ? event.target.closest<HTMLElement>('.mobile-tools-scroll') : null;
      // WebKit can chain gestures from a short scroller or its edges to the
      // viewport despite the fixed body. Only cancel movement it cannot consume.
      const canScroll = scroller && root.contains(scroller)
        && scroller.scrollHeight > scroller.clientHeight
        && (dy > 0 ? scroller.scrollTop > 0
          : scroller.scrollTop < scroller.scrollHeight - scroller.clientHeight - 1);
      if (!canScroll && event.cancelable) event.preventDefault();
    };
    root.addEventListener('touchstart', start, { passive: true });
    root.addEventListener('touchmove', move, { passive: false });
    return () => {
      root.removeEventListener('touchstart', start);
      root.removeEventListener('touchmove', move);
      documentRoot.style.overflow = previousOverflow;
    };
  }, [open, mounted]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelTimer = useCallback(() => { if (timer.current) clearTimeout(timer.current); }, []);
  const finish = useCallback(() => {
    setCollection(null);
    setTransitioning(false);
  }, []);
  useEffect(() => {
    if (!open && !collection && !transitioning) {
      // CollectionSheet's layout cleanup must close the native dialog and
      // restore its locks before the Home leaves its explicit inert state.
      onActiveChange(false);
    }
  }, [open, collection, transitioning, onActiveChange]);
  const close = useCallback(() => {
    setTransitioning(true);
    onRequestClose();
    cancelTimer();
    // Animate native collection sheets before releasing focus/scroll ownership.
    document.querySelector<HTMLDialogElement>('dialog[data-prototype-collection]')?.setAttribute('data-visible', 'false');
    timer.current = setTimeout(finish, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  }, [cancelTimer, finish, onRequestClose]);
  const handoff = (next: 'archive' | 'saved') => {
    // Overlap the first request with the outgoing Tools transition. The sheet
    // joins this same request and later openings reuse its result.
    if (next === 'archive') void prototypeArchiveCache.load().catch(() => {});
    setTransitioning(true);
    onRequestClose();
    cancelTimer();
    timer.current = setTimeout(() => {
      setCollection(next);
      setTransitioning(false);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };
  useEffect(() => () => cancelTimer(), [cancelTimer]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault(); event.stopPropagation(); close();
    };
    const dismissOnNavigation = () => { cancelTimer(); onRequestClose(); finish(); };
    document.addEventListener('keydown', escape, true);
    window.addEventListener('popstate', dismissOnNavigation);
    return () => { document.removeEventListener('keydown', escape, true); window.removeEventListener('popstate', dismissOnNavigation); };
  }, [open, close, cancelTimer, finish, onRequestClose]);
  const select = (next: () => void) => {
    onRequestClose();
    cancelTimer();
    document.querySelector<HTMLDialogElement>('dialog[data-prototype-collection]')?.setAttribute('data-visible', 'false');
    // Selection is navigation; do it after releasing the outgoing modal.
    timer.current = setTimeout(() => { finish(); next(); }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  };
  if (!mounted) return null;
  return <>
    {/* Fully release hidden fixed/backdrop-filter layers after the exit. On
        WebKit, retaining them can leave a stale touch region over the Home. */}
    {open || collection || transitioning ? createPortal(<div ref={toolsRoot} className={styles.toolsPortal} data-prototype-tools>
      <MobileToolsPanel open={open} handoff={Boolean(collection)} language={language} theme={themeMode} languages={LANGUAGES}
        themeLabels={THEME_MODE_COPY[language]} systemDescription={SYSTEM_THEME_DESCRIPTION[language]}
        translating={loading} triggerRef={triggerRef} onClose={close} onArchive={() => handoff('archive')} onSaved={() => handoff('saved')}
        onLanguage={selectLanguage} onTheme={setThemeMode} showLanguage showExport={false} />
    </div>, document.body) : null}
    {collection ? <CollectionSheet kind={collection} title={p(collection === 'archive' ? 'Archivio' : 'Cose custodite')} triggerRef={triggerRef} bodyRef={collectionBodyRef} onClose={close}>
      {collection === 'archive' ? <ArchiveContents date={date} scrollRef={collectionBodyRef} onSelect={(selected) => select(() => onSelectDay(selected))} />
        : <SavedContents onOpen={(item) => select(() => onOpenSaved(item))} />}
    </CollectionSheet> : null}
  </>;
}
