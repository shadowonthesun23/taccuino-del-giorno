'use client';

import Image from 'next/image';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Copy, Download, ImageIcon, Link as LinkIcon, Moon, Share2, Sun, Type, X } from 'lucide-react';
import { garamond, janeAust } from '@/lib/fonts';
import type { LanguageCode } from '@/lib/types';
import { t } from '@/lib/translation';
import { canShareImageFiles, canShareText, copyShareText, fetchShareImages, shareImageFiles, shareTextOrCopy, type PreparedShareImages, type ShareActionResult } from '@/lib/share/browser';
import { isShareBackdropClick, mountShareDialog } from '@/lib/share/dialog';
import { saveShareDownload } from '@/lib/share/download';
import { getShareImageOptions, getShareText, getShareTitle, rememberSharePreferences, type ShareMode, type SharePreferences } from '@/lib/share/home';
import { formatSharePage } from '@/lib/share/metadata';
import type { ShareCardStyle, SharePayload, ShareTheme } from '@/lib/share/types';
import { getAvailableShareCardStyles, getDefaultShareCardStyle, resolveShareCardStyle } from '@/lib/share/card-style';
import { ShareCardStyleControl } from './ShareCardStyleControl';
import { getQuotePortraitSettings, normalizeQuotePortraitPosition, rememberQuotePortraitSettings, type QuotePortraitSettings } from '@/lib/share/quote-portrait';
import { QuotePortraitControls } from './QuotePortraitControls';
import styles from './ShareDialog.module.css';

interface ShareDialogProps {
  id: string;
  payload: SharePayload;
  initialPreferences: SharePreferences;
  homeTheme: ShareTheme;
  lingua: LanguageCode;
  triggerRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export default function ShareDialog({ id, payload, initialPreferences, homeTheme, lingua, triggerRef, onClose }: ShareDialogProps) {
  const [mode, setMode] = useState<ShareMode>('image');
  const [preferences, setPreferences] = useState(initialPreferences);
  const [quotePortrait, setQuotePortrait] = useState<QuotePortraitSettings>(() => payload.type === 'quote'
    ? getQuotePortraitSettings(payload.date, payload.quoteAuthor)
    : { variant: 'standard', position: normalizeQuotePortraitPosition() });
  const supportsCardStyle = payload.type === 'saint' || payload.type === 'poem';
  const [cardStyle, setCardStyle] = useState<ShareCardStyle>(() => supportsCardStyle ? getDefaultShareCardStyle(payload) : 'base');
  const selectedStyle = supportsCardStyle ? resolveShareCardStyle(payload, cardStyle) : undefined;
  const [pageIndex, setPageIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [render, setRender] = useState<{ key: string; document?: PreparedShareImages; error?: string }>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const pointerStartedOutside = useRef(false);
  const titleId = useId();
  const request = useMemo(() => ({ payload, options: {
    ...getShareImageOptions(payload.type, preferences, selectedStyle),
    ...(payload.type === 'quote' && quotePortrait.variant === 'portrait'
      ? { quoteVariant: 'portrait' as const, portraitPosition: quotePortrait.position } : {}),
  } }), [payload, preferences, selectedStyle, quotePortrait]);
  const key = useMemo(() => `${JSON.stringify(request)}:${attempt}`, [request, attempt]);
  const document = render?.key === key ? render.document : undefined;
  const error = render?.key === key ? render.error : undefined;
  const page = document?.pages[Math.min(pageIndex, document.pages.length - 1)];
  const text = useMemo(() => getShareText(payload), [payload]);
  const title = getShareTitle(payload);

  const requestClose = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (dialogRef.current) dialogRef.current.dataset.visible = 'false';
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220;
    closeTimer.current = window.setTimeout(onClose, delay);
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current!;
    const cleanup = mountShareDialog(dialog, requestClose, triggerRef.current);
    const frame = window.requestAnimationFrame(() => { dialog.dataset.visible = 'true'; });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(closeTimer.current);
      cleanup();
    };
  }, [requestClose, triggerRef]);

  useEffect(() => {
    const controller = new AbortController();
    let ownedDocument: PreparedShareImages | undefined;
    const prepare = () => fetchShareImages(request, controller.signal).then(prepared => {
      if (controller.signal.aborted) { prepared.dispose(); return; }
      ownedDocument = prepared;
      setRender({ key, document: prepared });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setRender({ key, error: failure instanceof Error ? failure.message : t('sharePreviewError', lingua) });
    });
    // Sliders update immediately; render only once they settle, cancelling stale requests.
    const timer = window.setTimeout(prepare, request.options.quoteVariant === 'portrait' ? 220 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); ownedDocument?.dispose(); };
  }, [request, key, lingua]);

  function changeQuotePortrait(next: QuotePortraitSettings) {
    if (payload.type !== 'quote') return;
    const value = { ...next, position: normalizeQuotePortraitPosition(next.position) };
    rememberQuotePortraitSettings(payload.date, payload.quoteAuthor, value);
    setQuotePortrait(value);
    setPageIndex(value.variant === 'portrait' ? 1 : 0);
    setStatus('');
  }

  function changePreference(next: Partial<SharePreferences>) {
    if (Object.entries(next).every(([name, value]) => preferences[name as keyof SharePreferences] === value)) return;
    const value = { ...preferences, ...next };
    rememberSharePreferences(value);
    setPreferences(value);
    setPageIndex(0);
    setStatus('');
  }
  const action = async (perform: () => Promise<ShareActionResult> | ShareActionResult) => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    try {
      const result = await perform();
      if (result === 'copied') setStatus(t('shareCopied', lingua));
      if (result === 'saved') setStatus(t('shareSaved', lingua));
    } catch { setStatus(t('shareActionError', lingua)); }
    finally { setBusy(false); }
  };
  const copy = async (value: string) => { await copyShareText(value, dialogRef.current!); };
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  const nativeImages = !!document && canShareImageFiles(nav, document.files);
  const nativeText = canShareText(nav, mode === 'link' ? { url: payload.url, title } : { text, title });
  const save = () => { if (document) saveShareDownload(document.download); };

  return createPortal(
    <dialog ref={dialogRef} id={id} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
      data-ui-theme={homeTheme} data-visible="false" className={styles.dialog}
      onCancel={event => { event.preventDefault(); requestClose(); }}
      onPointerDown={event => { pointerStartedOutside.current = isShareBackdropClick(event, event.currentTarget); }}
      onClick={event => {
        if (pointerStartedOutside.current && isShareBackdropClick(event, event.currentTarget)) requestClose();
        pointerStartedOutside.current = false;
      }}>
      <header className={styles.header}>
        <h2 id={titleId} className={janeAust.className}>{t('share', lingua)}</h2>
        <button type="button" className={styles.iconButton} onClick={requestClose} aria-label={t('close', lingua)}><X aria-hidden="true" /></button>
      </header>
      <div className={styles.modes} role="group" aria-label={t('shareMode', lingua)}>
        {([
          ['image', 'shareImage', ImageIcon], ['text', 'shareText', Type], ['link', 'shareLink', LinkIcon],
        ] as const).map(([value, label, Icon]) => (
          <button type="button" key={value} aria-pressed={mode === value} onClick={() => { setMode(value); setStatus(''); }}>
            <Icon aria-hidden="true" /><span>{t(label, lingua)}</span>
          </button>
        ))}
      </div>
      {mode === 'image' ? (
        <div className={styles.imagePanel}>
          <div className={styles.options}>
            {supportsCardStyle && <ShareCardStyleControl availableStyles={getAvailableShareCardStyles(payload)}
              selected={selectedStyle!} lingua={lingua} className={styles.segment}
              onChange={style => { setCardStyle(style); setPageIndex(0); setStatus(''); }} />}
            <div className={styles.segment} role="group" aria-label={t('shareFormat', lingua)}>
              {(['post', 'story'] as const).map(format => <button type="button" key={format} aria-pressed={preferences.format === format} onClick={() => changePreference({ format })}>{format === 'post' ? 'Post' : 'Story'}</button>)}
            </div>
            <div className={styles.formatControl}>
              <span className={styles.formatLabel}>{t('shareOutputFormat', lingua)}</span>
              <div className={styles.segment} role="group" aria-label={t('shareOutputFormat', lingua)}>
                {(['jpeg', 'png'] as const).map(imageFormat => <button type="button" key={imageFormat}
                  aria-pressed={preferences.imageFormat === imageFormat} onClick={() => changePreference({ imageFormat })}>
                  {imageFormat.toUpperCase()}
                </button>)}
              </div>
            </div>
            <div className={styles.segment} role="group" aria-label={t('shareImageTheme', lingua)}>
              <button type="button" aria-pressed={preferences.theme === 'light'} onClick={() => changePreference({ theme: 'light' })}><Sun aria-hidden="true" />{t('shareLight', lingua)}</button>
              <button type="button" aria-pressed={preferences.theme === 'dark'} onClick={() => changePreference({ theme: 'dark' })}><Moon aria-hidden="true" />{t('shareDark', lingua)}</button>
            </div>
            {payload.type === 'quote' && <div className={styles.segment} role="group" aria-label={t('shareComposition', lingua)}>
              <button type="button" aria-pressed={preferences.composition === 'editorial'} onClick={() => changePreference({ composition: 'editorial' })}>{t('shareEditorial', lingua)}</button>
              <button type="button" aria-pressed={preferences.composition === 'signature'} onClick={() => changePreference({ composition: 'signature' })}>{t('shareSignature', lingua)}</button>
            </div>}
          </div>
          {payload.type === 'quote' && <QuotePortraitControls settings={quotePortrait} lingua={lingua}
            className={styles.portraitControls} segmentClassName={styles.segment} onChange={changeQuotePortrait} />}
          {document?.manifest.warning === 'quote-portrait-unavailable'
            && <p className={styles.portraitNotice} role="status">{t('sharePortraitUnavailable', lingua)}</p>}
          <div className={styles.imageStage} aria-busy={!document && !error}>
            {page && document ? <Image src={page.src} width={document.manifest.width} height={document.manifest.height} unoptimized
              alt={document.pages.length > 1 ? `${title} · ${formatSharePage(page.index, document.pages.length)}` : title} className={styles.previewImage} />
              : error ? <div className={styles.previewStatus} role="alert"><p>{error}</p><button type="button" className={styles.secondary} onClick={() => setAttempt(value => value + 1)}>{t('shareRetry', lingua)}</button></div>
                : <span className={styles.previewStatus} role="status">{t('sharePreparing', lingua)}</span>}
          </div>
          {document && document.pages.length > 1 && <div className={styles.pageNavigation}>
              <button type="button" className={styles.iconButton} disabled={pageIndex === 0} onClick={() => setPageIndex(value => Math.max(0, value - 1))} aria-label={t('sharePreviousPage', lingua)}><ChevronLeft aria-hidden="true" /></button>
              <span aria-live="polite">{formatSharePage((page?.index ?? 1), document.pages.length)}</span>
              <button type="button" className={styles.iconButton} disabled={pageIndex >= document.pages.length - 1} onClick={() => setPageIndex(value => Math.min(document.pages.length - 1, value + 1))} aria-label={t('shareNextPage', lingua)}><ChevronRight aria-hidden="true" /></button>
          </div>}
        </div>
      ) : mode === 'text' ? <div className={styles.textPanel}>
        <pre className={`${styles.textPreview} ${garamond.className}`}>{text}</pre>
      </div> : <div className={styles.linkPanel}>
        <div className={styles.linkContent}>
          <LinkIcon className={styles.linkIcon} aria-hidden="true" />
          <p className={styles.linkPreview}>{payload.url}</p>
        </div>
      </div>}
      <footer className={styles.footer}>
        <div className={styles.status} role="status" aria-live="polite">{status}</div>
        <div className={styles.actions}>
          {mode === 'image' ? <>
            {nativeImages && <button type="button" className={styles.primary} disabled={busy} onClick={() => action(() => shareImageFiles(nav, document!.files, save))}><Share2 aria-hidden="true" />{t('share', lingua)}</button>}
            <button type="button" className={nativeImages ? styles.secondary : styles.primary} disabled={busy || !document} onClick={() => action(() => { save(); return 'saved'; })}>
              <Download aria-hidden="true" />{t('save', lingua)}{document && document.pages.length > 1 && <span className={styles.fileHint}>ZIP</span>}
            </button>
          </> : <>
            <button type="button" className={nativeText ? styles.secondary : styles.primary} disabled={busy} onClick={() => action(async () => { await copy(mode === 'link' ? payload.url : text); return 'copied' as const; })}><Copy aria-hidden="true" />{t('shareCopy', lingua)}</button>
            {nativeText && <button type="button" className={styles.primary} disabled={busy} onClick={() => action(() => shareTextOrCopy(nav,
              mode === 'link' ? { url: payload.url, title } : { text, title }, () => copy(mode === 'link' ? payload.url : text)))}><Share2 aria-hidden="true" />{t('share', lingua)}</button>}
          </>}
        </div>
      </footer>
    </dialog>, window.document.body,
  );
}
