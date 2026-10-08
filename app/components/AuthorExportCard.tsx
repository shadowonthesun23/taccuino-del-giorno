'use client';

import { useRef, useState, type CSSProperties } from 'react';
import { Download, EyeOff, Feather, Loader2 } from 'lucide-react';
import type { LanguageCode } from '@/lib/types';
import { garamond, janeAust } from '@/lib/fonts';
import { getCanonicalSiteLabel } from '@/lib/public-urls';
import { t } from '@/lib/translation';
import {
  clampText,
  formatAuthorCardDate,
  getAuthorInitials,
  getAuthorSocialCardLayout,
  splitAuthorNameForSocialCard,
} from '@/app/lib/authorCardDesign';
import type { EditorialMediaCrop } from '@/lib/editorial-media';
import { DEFAULT_EDITORIAL_MEDIA_CROP, getEditorialMediaCropImageStyle } from '@/lib/editorial-media';
import type { AuthorBiographicalMetadata } from '@/lib/author-metadata';
import { getAuthorShortPresentation } from '@/lib/author-presentation';

interface AuthorExportCardProps {
  autoreGiorno: string;
  breveDescrizione: string;
  authorMetadata?: AuthorBiographicalMetadata;
  fotoAutoreUrl?: string | null;
  fotoAutoreCrop?: EditorialMediaCrop;
  citazione: { testo: string; autore: string; fonte: string };
  dataOdierna: string;
  dataIso?: string;
  isDark: boolean;
  onHidePreview?: () => void;
  hidePreviewLabel?: string;
  saveImageLabel?: string;
  lingua?: LanguageCode;
}

const CARD_W = 360;
const CARD_H = 640;
const EXPORT_W = 1080;
const EXPORT_H = 1920;
const IMAGE_WAIT_TIMEOUT_MS = 8_000;
const MOBILE_IMAGE_MAX_DIMENSION = 1_600;

type ShareNavigator = Navigator & {
  canShare?: (data?: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
};

function isMobileBrowser(): boolean {
  const userAgent = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/iu.test(userAgent)
    || (navigator.maxTouchPoints > 1 && /Macintosh/iu.test(userAgent));
}

function waitForImage(image: HTMLImageElement): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      image.removeEventListener('load', finish);
      image.removeEventListener('error', finish);
      const decoded = typeof image.decode === 'function'
        ? image.decode().catch(() => undefined)
        : Promise.resolve();
      void Promise.race([
        decoded,
        new Promise<void>((done) => window.setTimeout(done, IMAGE_WAIT_TIMEOUT_MS)),
      ]).then(resolve);
    };
    const timeoutId = window.setTimeout(finish, IMAGE_WAIT_TIMEOUT_MS);

    if (image.complete) {
      finish();
      return;
    }

    image.addEventListener('load', finish, { once: true });
    image.addEventListener('error', finish, { once: true });
  });
}

function waitForImages(root: HTMLElement): Promise<void[]> {
  return Promise.all(Array.from(root.querySelectorAll('img'), waitForImage));
}

function findLoadedSourceImage(sourceRoot: HTMLElement, cloneImage: HTMLImageElement) {
  const sources = new Set([cloneImage.currentSrc, cloneImage.src, cloneImage.getAttribute('src') || ''].filter(Boolean));
  return Array.from(sourceRoot.querySelectorAll<HTMLImageElement>('img')).find((image) => (
    image.complete
    && image.naturalWidth > 0
    && [image.currentSrc, image.src, image.getAttribute('src') || ''].some((source) => sources.has(source))
  )) || null;
}

function rasterizeLoadedImage(image: HTMLImageElement | null): string | null {
  if (!image || !image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) return null;
  try {
    const scale = Math.min(1, MOBILE_IMAGE_MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const source = image.currentSrc || image.src || '';
    const preservesAlpha = /^data:image\/(?:png|webp|avif)/iu.test(source);
    return canvas.toDataURL(preservesAlpha ? 'image/png' : 'image/jpeg', 0.88);
  } catch {
    return null;
  }
}

async function fetchImageDataUrl(source: string): Promise<string | null> {
  try {
    const response = await fetch(source, { cache: 'force-cache', credentials: 'same-origin' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function inlineCloneImages(clone: HTMLElement, source: HTMLElement) {
  const cache = new Map<string, Promise<string | null>>();
  await Promise.all(Array.from(clone.querySelectorAll<HTMLImageElement>('img'), async (image) => {
    const url = image.currentSrc || image.src;
    if (!url || /^(data|blob):/iu.test(url)) return;
    let dataUrl = cache.get(url);
    if (!dataUrl) {
      const loadedImage = findLoadedSourceImage(source, image);
      dataUrl = fetchImageDataUrl(url).then((fetched) => fetched || rasterizeLoadedImage(loadedImage));
      cache.set(url, dataUrl);
    }
    const embedded = await dataUrl;
    if (!embedded) return;
    image.removeAttribute('srcset');
    image.removeAttribute('loading');
    image.src = embedded;
    await image.decode().catch(() => undefined);
  }));
}

function waitForNextPaint(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
}

function softenMobileExportEffects(clone: HTMLElement, isDark: boolean) {
  const photo = clone.querySelector<HTMLElement>('.author-social-photo');
  if (photo) {
    photo.style.boxShadow = 'none';
    photo.style.setProperty('border-top-color', 'transparent', 'important');

    // A pair of feathered edge layers creates depth only below and to the right.
    // Keeping these outside the rotated figure avoids iOS stamping its shadow on the top edge.
    const shadowLayer = document.createElement('span');
    shadowLayer.setAttribute('aria-hidden', 'true');
    shadowLayer.className = 'author-export-mobile-polaroid-shadow';
    shadowLayer.style.cssText = photo.style.cssText;
    shadowLayer.style.zIndex = '1';
    shadowLayer.style.padding = '0';
    shadowLayer.style.border = '0';
    shadowLayer.style.background = 'transparent';
    shadowLayer.style.boxShadow = 'none';
    shadowLayer.style.overflow = 'visible';
    shadowLayer.style.pointerEvents = 'none';

    const shadowColor = isDark ? '0, 0, 0' : '42, 37, 34';
    const shadowOpacity = isDark ? 0.4 : 0.12;
    const bottomShadow = document.createElement('span');
    bottomShadow.style.cssText = [
      'position:absolute',
      'left:8%',
      'right:-28px',
      'bottom:-28px',
      'height:60px',
      'pointer-events:none',
      `background:radial-gradient(ellipse 55% 50% at 50% 55%, rgba(${shadowColor}, ${shadowOpacity}) 0%, rgba(${shadowColor}, ${shadowOpacity * 0.62}) 38%, rgba(${shadowColor}, 0) 100%)`,
    ].join(';');
    const rightShadow = document.createElement('span');
    rightShadow.style.cssText = [
      'position:absolute',
      'top:10%',
      'right:-28px',
      'bottom:8%',
      'width:60px',
      'pointer-events:none',
      `background:radial-gradient(ellipse 50% 70% at 55% 50%, rgba(${shadowColor}, ${shadowOpacity}) 0%, rgba(${shadowColor}, ${shadowOpacity * 0.62}) 38%, rgba(${shadowColor}, 0) 100%)`,
    ].join(';');
    shadowLayer.append(bottomShadow, rightShadow);
    photo.parentElement?.insertBefore(shadowLayer, photo);
  }

  const haloCore = isDark ? 'rgba(43, 38, 31, 0.72)' : 'rgba(244, 240, 230, 0.72)';
  const haloEdge = isDark ? 'rgba(43, 38, 31, 0.3)' : 'rgba(244, 240, 230, 0.3)';
  const textShadow = `0 0 1px ${haloCore}, 0 0 3px ${haloEdge}`;
  const name = clone.querySelector<HTMLElement>('.author-social-name');
  if (name) {
    name.style.setProperty('-webkit-text-stroke', '0 transparent', 'important');
    name.style.setProperty('paint-order', 'fill', 'important');
    name.style.setProperty('text-shadow', textShadow, 'important');
  }

  const description = clone.querySelector<HTMLElement>('.author-social-description');
  if (description) {
    description.style.setProperty('-webkit-text-stroke', '0 transparent', 'important');
    description.style.setProperty('paint-order', 'fill', 'important');
    const paperColor = isDark ? '43, 38, 31' : '244, 240, 230';
    description.style.setProperty('text-shadow', `0 0 1px rgba(${paperColor}, 0.22)`, 'important');
    description.style.backgroundImage = 'none';
  }
}

function addMobileDescriptionWash(clone: HTMLElement, isDark: boolean) {
  const description = clone.querySelector<HTMLElement>('.author-social-description');
  if (!description) return;

  const cardRect = clone.getBoundingClientRect();
  const descriptionRect = description.getBoundingClientRect();
  const bleedX = 22;
  const bleedY = 18;
  const paperColor = isDark ? '43, 38, 31' : '244, 240, 230';
  const wash = document.createElement('span');
  wash.setAttribute('aria-hidden', 'true');
  wash.className = 'author-export-mobile-description-wash';
  wash.style.cssText = [
    'position:absolute',
    `left:${descriptionRect.left - cardRect.left - bleedX}px`,
    `top:${descriptionRect.top - cardRect.top - bleedY}px`,
    `width:${descriptionRect.width + bleedX * 2}px`,
    `height:${descriptionRect.height + bleedY * 2}px`,
    'z-index:1',
    'border-radius:50%',
    'pointer-events:none',
    `background:radial-gradient(ellipse 66% 76% at 50% 50%, rgba(${paperColor}, 0.62) 0%, rgba(${paperColor}, 0.38) 54%, rgba(${paperColor}, 0.12) 82%, rgba(${paperColor}, 0) 100%)`,
  ].join(';');

  // The wash sits above the paper texture but below the photo and text, so it improves copy contrast without tinting the photograph.
  clone.insertBefore(wash, description);
}

function canShareAuthorFile(file: File): boolean {
  const shareNavigator = navigator as ShareNavigator;
  if (!isMobileBrowser() || typeof shareNavigator.share !== 'function' || typeof shareNavigator.canShare !== 'function') {
    return false;
  }
  try {
    return shareNavigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function triggerAuthorFileDownload(file: File) {
  const objectUrl = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.download = file.name;
  link.href = objectUrl;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

async function deliverAuthorFile(file: File, shareTitle: string) {
  const shareNavigator = navigator as ShareNavigator;
  if (canShareAuthorFile(file)) {
    try {
      await shareNavigator.share!({ files: [file], title: shareTitle });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.warn('Condivisione immagine non riuscita; uso il download di ripiego.', error);
    }
  }
  triggerAuthorFileDownload(file);
}

function getComputedFontFamily(fontClassName: string): string | null {
  const probe = document.createElement('span');
  probe.className = fontClassName;
  probe.style.position = 'fixed';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);
  const family = window.getComputedStyle(probe).fontFamily || null;
  probe.remove();
  return family;
}

function normalizeInlineText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export default function AuthorExportCard({
  autoreGiorno,
  breveDescrizione,
  authorMetadata,
  fotoAutoreUrl,
  fotoAutoreCrop,
  citazione,
  dataOdierna,
  dataIso,
  isDark,
  onHidePreview,
  hidePreviewLabel = 'Nascondi',
  saveImageLabel = 'Salva',
  lingua = 'IT',
}: AuthorExportCardProps) {
  const exportRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  const authorName = normalizeInlineText(autoreGiorno) || t('author', lingua);
  const descriptionText = getAuthorShortPresentation(breveDescrizione, {
    authorName,
    date: dataIso,
    metadata: authorMetadata,
    language: lingua,
  });
  const dateLabel = normalizeInlineText(dataOdierna) || (dataIso ? formatAuthorCardDate(dataIso) : '');
  const layout = getAuthorSocialCardLayout(
    citazione.testo,
    descriptionText,
    authorName,
    Boolean(fotoAutoreUrl),
    dateLabel,
  );
  const citationText = clampText(citazione.testo, layout.quoteMaxChars);
  const authorNameLines = splitAuthorNameForSocialCard(authorName);
  const initials = getAuthorInitials(authorName).slice(0, 3) || 'TDG';
  const firstLetterIndex = citationText.search(/\p{L}/u);
  const quoteInitialIndex = firstLetterIndex >= 0 ? firstLetterIndex : citationText ? 0 : -1;
  const quotePrefix = quoteInitialIndex > 0 ? citationText.slice(0, quoteInitialIndex) : '';
  const quoteInitial = quoteInitialIndex >= 0 ? citationText[quoteInitialIndex] ?? '' : '';
  const quoteRemainder = quoteInitialIndex >= 0 ? citationText.slice(quoteInitialIndex + 1) : '';
  const quoteAuthor = clampText(normalizeInlineText(citazione.autore), 64);
  const quoteSource = clampText(normalizeInlineText(citazione.fonte), 76);
  const authorImageCrop = fotoAutoreCrop ?? DEFAULT_EDITORIAL_MEDIA_CROP;
  const scale = 1 / 3;

  const handleExport = async () => {
    if (exporting || !exportRef.current) return;
    setExporting(true);
    let exportFrame: HTMLDivElement | null = null;
    try {
      await document.fonts.ready;
      const exportFontFamily = getComputedFontFamily(garamond.className);
      const exportJaneAustFamily = getComputedFontFamily(janeAust.className);
      if (exportJaneAustFamily) {
        await document.fonts.load(`${layout.footerSignatureFontSize}px ${exportJaneAustFamily}`);
      }
      const { toPng } = await import('html-to-image');
      const mobileBrowser = isMobileBrowser();
      const exportRoot = exportRef.current;
      let exportTarget = exportRoot;

      if (mobileBrowser) {
        await waitForImages(exportRoot);
        const clone = exportRoot.cloneNode(true) as HTMLDivElement;
        clone.removeAttribute('id');
        clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
        clone.style.transform = 'none';
        clone.style.transformOrigin = 'top left';
        clone.style.width = `${EXPORT_W}px`;
        clone.style.height = `${EXPORT_H}px`;
        clone.style.maxWidth = 'none';
        clone.style.maxHeight = 'none';
        if (exportFontFamily) clone.style.fontFamily = exportFontFamily;
        softenMobileExportEffects(clone, isDark);

        exportFrame = document.createElement('div');
        exportFrame.style.position = 'fixed';
        exportFrame.style.left = '0';
        exportFrame.style.top = '0';
        exportFrame.style.width = `${EXPORT_W}px`;
        exportFrame.style.height = `${EXPORT_H}px`;
        exportFrame.style.overflow = 'hidden';
        exportFrame.style.pointerEvents = 'none';
        exportFrame.style.opacity = '0.001';
        exportFrame.style.zIndex = '0';
        exportFrame.appendChild(clone);
        document.body.appendChild(exportFrame);
        addMobileDescriptionWash(clone, isDark);
        exportTarget = clone;
        await waitForImages(clone);
        await inlineCloneImages(clone, exportRoot);
        await waitForImages(clone);
        await waitForNextPaint();
      }

      const options = {
        width: EXPORT_W,
        height: EXPORT_H,
        pixelRatio: 1,
        cacheBust: !mobileBrowser,
        ...(mobileBrowser ? { includeQueryParams: true } : {}),
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          ...(exportFontFamily ? { fontFamily: exportFontFamily } : {}),
        },
      };
      if (mobileBrowser) await toPng(exportTarget, options).catch(() => '');
      if (mobileBrowser) await waitForNextPaint();
      const url = await toPng(exportTarget, options);
      const fileName = authorName
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
      const downloadName = `taccuino-${fileName}.png`;
      if (mobileBrowser) {
        const blob = await fetch(url).then((response) => response.blob());
        await deliverAuthorFile(
          new File([blob], downloadName, { type: blob.type || 'image/png' }),
          `${t('authorOfTheDay', lingua)} · ${authorName}`,
        );
      } else {
        const link = document.createElement('a');
        link.download = downloadName;
        link.href = url;
        link.click();
      }
    } catch (error) {
      console.error("Errore durante l'export:", error);
      alert(`Errore: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      exportFrame?.remove();
      setExporting(false);
    }
  };

  const nameStyle: CSSProperties = {
    fontSize: `${layout.nameFontSize}px`,
    lineHeight: layout.nameLineHeight,
    width: `${layout.nameWidth}px`,
    display: 'block',
    overflow: 'visible',
  };

  const descriptionStyle: CSSProperties = {
    fontSize: `${layout.descriptionFontSize}px`,
    lineHeight: layout.descriptionLineHeight,
    width: `${layout.descriptionWidth}px`,
  };

  const quoteStyle: CSSProperties = {
    fontSize: `${layout.quoteFontSize}px`,
    lineHeight: layout.quoteLineHeight,
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: layout.quoteMaxLines,
  };

  return (
    <div className="relative group">
      <div className="author-export-actions">
        {onHidePreview && (
          <button
            onClick={onHidePreview}
            title={hidePreviewLabel}
            aria-label={hidePreviewLabel}
            className={`author-export-action notebook-action notebook-action-compact notebook-action-secondary ${isDark ? 'is-dark' : ''}`}
          >
            <EyeOff className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{hidePreviewLabel}</span>
          </button>
        )}
        <button
          onClick={handleExport}
          disabled={exporting}
          title={saveImageLabel}
          aria-label={saveImageLabel}
          className={`author-export-action notebook-action notebook-action-compact notebook-action-primary is-primary ${isDark ? 'is-dark' : ''}`}
        >
          {exporting ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <Download className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">{exporting ? t('generating', lingua) : saveImageLabel}</span>
        </button>
      </div>

      <div
        className="author-export-preview-frame"
        style={{
          position: 'relative',
          width: `${CARD_W}px`,
          height: `${CARD_H}px`,
          margin: '0 auto',
          overflow: 'hidden',
          borderRadius: '16px',
          border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(181,149,106,0.18)'}`,
          boxShadow: isDark
            ? '0 24px 54px -42px rgba(0,0,0,0.92)'
            : '0 22px 48px -40px rgba(42,37,34,0.46)',
        }}
      >
        <div
          ref={exportRef}
          data-date={dataIso || undefined}
          data-author-card-variant={layout.variant}
          data-author-card-quote-tier={citationText.length <= 120 ? 'short' : citationText.length <= 250 ? 'medium' : 'long'}
          className={`${garamond.className} social-export-card author-social-export-card${isDark ? ' is-dark' : ''}`}
          style={{
            width: `${EXPORT_W}px`,
            height: `${EXPORT_H}px`,
            transformOrigin: 'top left',
            transform: `scale(${scale})`,
            backgroundColor: paletteBackground(isDark),
            color: isDark ? '#F0E5D4' : '#2A2522',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* The same paper surfaces used by the notebook, kept quiet behind the data. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="author-social-paper-texture"
            src="/images/sfondo-taccuino.webp"
            alt=""
            aria-hidden="true"
            draggable={false}
          />
          <div className="author-social-paper-fiber" aria-hidden="true" />

          <div
            className="author-social-date"
            style={{
              position: 'absolute',
              top: '76px',
              left: '82px',
              width: `${layout.dateWidth}px`,
              zIndex: 5,
            }}
          >
            <span className={`${garamond.className} author-social-date-label`} style={{ fontSize: `${layout.dateFontSize}px` }}>
              {dateLabel}
            </span>
            <span className="author-social-date-rule" aria-hidden="true" />
          </div>

          <div
            className={`${garamond.className} author-tape-title-wrapper author-social-badge`}
            style={{
              position: 'absolute',
              top: '78px',
              right: '76px',
              width: `${layout.badgeWidth}px`,
              height: `${layout.badgeHeight}px`,
              zIndex: 5,
            }}
          >
            <span className="badge-tape-bg" aria-hidden="true" />
            <Feather className="author-social-badge-feather" size={28} strokeWidth={1.5} aria-hidden="true" />
            <span className={`${garamond.className} author-social-badge-label`}>
              {t('authorOfTheDay', lingua)}
            </span>
          </div>

          <figure
            className={`author-social-photo${fotoAutoreUrl ? '' : ' is-missing'}`}
            style={{
              position: 'absolute',
              top: `${layout.photoTop}px`,
              right: `${layout.photoRight}px`,
              width: `${layout.photoWidth}px`,
              height: `${layout.photoHeight}px`,
              padding: `${layout.photoPadding}px`,
              transform: `rotate(${layout.photoAngle}deg)`,
              zIndex: 2,
            }}
          >
            <span className="masking-tape author-social-photo-tape" aria-hidden="true" />
            <div className="author-social-photo-frame">
              {fotoAutoreUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="author-social-photo-image"
                  draggable={false}
                  src={fotoAutoreUrl}
                  alt={authorName}
                  crossOrigin="anonymous"
                  style={{
                    ...getEditorialMediaCropImageStyle(authorImageCrop),
                  }}
                />
              ) : (
                <div className="author-social-photo-fallback" aria-label={authorName}>
                  <span>{initials}</span>
                </div>
              )}
            </div>
          </figure>

          <h2
            className={`${garamond.className} author-social-name`}
            style={{
              position: 'absolute',
              top: `${layout.nameTop}px`,
              left: `${layout.nameLeft}px`,
              zIndex: 4,
              ...nameStyle,
            }}
          >
            {authorNameLines.map((line, index) => (
              <span key={`${line}-${index}`} style={{ display: 'block' }}>
                {line}
              </span>
            ))}
          </h2>

          <p
            className={`${garamond.className} author-social-description`}
            style={{
              position: 'absolute',
              top: `${layout.descriptionTop}px`,
              left: `${layout.descriptionLeft}px`,
              zIndex: 4,
              ...descriptionStyle,
            }}
          >
            {descriptionText}
          </p>

          <blockquote
            className={`${garamond.className} author-social-quote`}
            style={{
              position: 'absolute',
              top: `${layout.quoteTop}px`,
              left: `${layout.quoteLeft}px`,
              width: `${layout.quoteWidth}px`,
              zIndex: 4,
            }}
          >
            <span
              className="author-social-quote-rule"
              aria-hidden="true"
              style={{ width: `${layout.quoteRuleWidth}px` }}
            />
            <p className="author-social-quote-copy" aria-label={citationText} style={quoteStyle}>
              {quotePrefix && <span>{quotePrefix}</span>}
              {quoteInitial && (
                <span className="decorative-initial decorative-initial-red author-social-quote-initial" aria-hidden="true">
                  {quoteInitial}
                </span>
              )}
              <span>{quoteRemainder}</span>
            </p>
            {(quoteAuthor || quoteSource) && (
              <footer
                className="author-social-quote-attribution"
                style={{
                  marginTop: `${layout.attributionGap}px`,
                  fontSize: `${layout.attributionFontSize}px`,
                }}
              >
                {quoteAuthor && <span className="author-social-quote-author">— {quoteAuthor}</span>}
                {quoteSource && <cite className="author-social-quote-source">{quoteSource}</cite>}
              </footer>
            )}
          </blockquote>

          <footer
            className="author-social-footer"
            style={{
              position: 'absolute',
              right: '72px',
              bottom: `${layout.footerBottom}px`,
              left: '72px',
              zIndex: 4,
            }}
          >
            <span className="author-social-footer-rule" aria-hidden="true" />
            <strong
              className={`${janeAust.className} jane-aust-wordmark notebook-wordmark author-social-wordmark`}
              style={{ fontSize: `${layout.footerSignatureFontSize}px` }}
            >
              {t('dayTitle', lingua)}
            </strong>
            <span className="author-social-site" style={{ fontSize: `${layout.footerUrlFontSize}px` }}>
              {getCanonicalSiteLabel()}
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}

function paletteBackground(isDark: boolean): string {
  return isDark ? '#2B261F' : '#F4F0E6';
}
