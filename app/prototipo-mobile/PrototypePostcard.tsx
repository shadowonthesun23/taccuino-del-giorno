'use client';

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Mail, X } from 'lucide-react';
import DailyPostcard, { PostcardFront, PostcardBack, SEASON_LABELS } from '@/app/components/DailyPostcard';
import { AudioProvider } from '@/app/components/AudioProvider';
import { useTheme } from '@/app/components/ThemeProvider';
import { formatBookmarkDate, getDayOfYearInfo, getSeason } from '@/lib/date-utils';
import { getCanonicalDayUrl } from '@/lib/public-urls';
import { getLocalizedSeasonalArtwork } from '@/lib/seasonal-artwork';
import { garamond } from '@/lib/fonts';
import { isShareBackdropClick, mountShareDialog } from '@/lib/share/dialog';
import type { InstagramDay } from '@/lib/social/instagram';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './postcard.module.css';

type Day = Pick<InstagramDay, 'date' | 'data' | 'seasonalArtwork' | 'editorialMedia' | 'editorialMediaCrops'>;
const ignoreAddress = () => {};

function FacePreview({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    const measure = () => frame.style.setProperty('--face-scale', String(frame.clientWidth / 720));
    measure();
    const observer = new ResizeObserver(measure); observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={styles.faceFrame} inert aria-hidden="true"><div className={styles.faceCanvas}>{children}</div></div>;
}

function PostcardSheet({ day, triggerRef, onDismiss }: { day: Day; triggerRef: RefObject<HTMLButtonElement | null>; onDismiss: () => void }) {
  const { language, p } = usePrototypeLanguage();
  const { isDark } = useTheme();
  const ref = useRef<HTMLDialogElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [visible, setVisible] = useState(false);
  const close = useCallback(() => {
    if (timer.current) return;
    setVisible(false);
    timer.current = setTimeout(onDismiss, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
  }, [onDismiss]);
  useLayoutEffect(() => {
    const dialog = ref.current, editor = editorRef.current;
    if (!dialog || !editor) return;
    const cleanup = mountShareDialog(dialog, close, triggerRef.current);
    const frame = requestAnimationFrame(() => setVisible(true));
    const viewport = window.visualViewport;
    const measure = () => {
      const padding = getComputedStyle(editor);
      const width = editor.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
      editor.style.setProperty('--postcard-scale', String(Math.min(1, width / 720)));
      dialog.style.setProperty('--available-height', `${(viewport?.height ?? window.innerHeight) - 24}px`);
      dialog.style.setProperty('--keyboard-bottom', `${Math.max(0, window.innerHeight - (viewport?.height ?? window.innerHeight) - (viewport?.offsetTop ?? 0)) + 12}px`);
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(editor);
    viewport?.addEventListener('resize', measure); viewport?.addEventListener('scroll', measure);
    window.addEventListener('popstate', close);
    let x = 0, y = 0;
    const start = (event: TouchEvent) => { if (event.touches.length === 1) { x = event.touches[0].clientX; y = event.touches[0].clientY; } };
    const move = (event: TouchEvent) => {
      if (event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - x, dy = event.touches[0].clientY - y;
      x = event.touches[0].clientX; y = event.touches[0].clientY;
      if (!dy || Math.abs(dx) >= Math.abs(dy)) return;
      let node = event.target instanceof Element ? event.target as HTMLElement : null;
      while (node && node !== dialog) {
        if (/(auto|scroll)/u.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 1
          && (dy > 0 ? node.scrollTop > 0 : node.scrollTop < node.scrollHeight - node.clientHeight - 1)) return;
        node = node.parentElement;
      }
      if (event.cancelable) event.preventDefault();
    };
    dialog.addEventListener('touchstart', start, { passive: true }); dialog.addEventListener('touchmove', move, { passive: false });
    return () => {
      cancelAnimationFrame(frame); if (timer.current) clearTimeout(timer.current);
      observer.disconnect(); viewport?.removeEventListener('resize', measure); viewport?.removeEventListener('scroll', measure);
      window.removeEventListener('popstate', close);
      dialog.removeEventListener('touchstart', start); dialog.removeEventListener('touchmove', move); cleanup();
    };
  }, [close, triggerRef]);
  return createPortal(<dialog ref={ref} className={`${styles.sheet} ${garamond.className}`} data-visible={visible} data-theme={isDark ? 'dark' : 'light'} aria-label={p("La cartolina del giorno")}
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (isShareBackdropClick(event, event.currentTarget)) close(); }}>
    <header className={styles.header}><h2 className={styles.heading}>{p('La cartolina del giorno')}</h2><button type="button" onClick={close} aria-label={p("Chiudi la cartolina")}><X aria-hidden="true" /></button></header>
    <div ref={editorRef} className={styles.editor}>
      <AudioProvider><DailyPostcard dataIso={day.date} lingua={language} authorName={day.data.autore_giorno}
        authorBirthDate={day.data.autore_data_nascita} authorDeathDate={day.data.autore_data_decesso}
        authorImageUrl={day.editorialMedia?.autore || day.data.foto_autore_url} authorImageCrop={day.editorialMediaCrops?.autore}
        quote={day.data.citazione} seasonalArtworkOverride={day.seasonalArtwork} isActive embedded
        sourceUrlOverride={getCanonicalDayUrl(day.date)} onEmbeddedClose={close} /></AudioProvider>
    </div>
  </dialog>, document.body);
}

export default function PrototypePostcard({ day, onActiveChange }: { day: Day; onActiveChange: (active: boolean) => void }) {
  const { language, p } = usePrototypeLanguage();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dismiss = useCallback(() => {
    setOpen(false); onActiveChange(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }, [onActiveChange]);
  const { day: number, total } = getDayOfYearInfo(day.date);
  const dateLabel = formatBookmarkDate(day.date, language);
  const artwork = getLocalizedSeasonalArtwork(day.seasonalArtwork ?? undefined, language);
  const seasonLabel = SEASON_LABELS[getSeason(day.date)][language];
  return <section className={styles.summary} aria-labelledby="prototype-postcard-title">
    <h3 id="prototype-postcard-title" className={styles.label}>{p('La cartolina del giorno')}</h3>
    <div className={styles.faces}>
      <figure><FacePreview><PostcardFront artwork={artwork} dateLabel={dateLabel} seasonLabel={seasonLabel} day={number} total={total} dayToKeep={p("Il giorno da custodire")} /></FacePreview><figcaption>{p('Fronte')}</figcaption></figure>
      <figure><FacePreview><PostcardBack dataIso={day.date} lingua={language} sourceUrl={getCanonicalDayUrl(day.date)} dateLabel={dateLabel} day={number} total={total}
        quote={day.data.citazione} authorName={day.data.autore_giorno} authorBirthDate={day.data.autore_data_nascita} authorDeathDate={day.data.autore_data_decesso}
        authorImageUrl={day.editorialMedia?.autore || day.data.foto_autore_url} authorImageCrop={day.editorialMediaCrops?.autore}
        addressText="" isEditing={false} onAddressTextChange={ignoreAddress} setAddressInputRef={ignoreAddress} /></FacePreview><figcaption>{p('Retro')}</figcaption></figure>
    </div>
    <button ref={triggerRef} type="button" className={styles.openButton} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => { setOpen(true); onActiveChange(true); }}><Mail aria-hidden="true" />{p('Apri la cartolina')}</button>
    {open ? <PostcardSheet day={day} triggerRef={triggerRef} onDismiss={dismiss} /> : null}
  </section>;
}
