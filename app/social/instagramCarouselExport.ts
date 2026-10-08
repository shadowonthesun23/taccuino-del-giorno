import { blobToDataUrl, proxiedImageUrl } from '@/lib/browser-utils';
import { getDayOfYearInfo, getSeason } from '@/lib/date-utils';
import { getCanonicalSiteLabel } from '@/lib/public-urls';
import type { InstagramDay } from '@/lib/social/instagram';
import {
  INSTAGRAM_MASTER, INSTAGRAM_SLIDE, instagramFilenames, instagramImageGeometry, instagramSlideCrops,
  instagramQuoteExcerpt, type InstagramFraming, type InstagramCarouselVariant,
} from '@/lib/social/instagram-carousel';

export type InstagramCanvasFonts = { editorial: string; signature: string };

export async function loadInstagramPainting(source: string, signal: AbortSignal) {
  const resolved = new URL(source, window.location.href);
  const url = resolved.origin === window.location.origin ? resolved.href : proxiedImageUrl(resolved.href);
  const response = await fetch(url, { signal, cache: 'force-cache', credentials: 'same-origin' });
  if (!response.ok) throw new Error('Il quadro non è disponibile. Riprova prima di esportare.');
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) throw new Error('La sorgente del quadro non è un’immagine.');
  // Like existing Story exports, inline the exact downloaded painting before rasterization.
  const dataUrl = await blobToDataUrl(blob);
  if (signal.aborted) throw new DOMException('Caricamento annullato', 'AbortError');
  const image = new Image();
  const loaded = new Promise<void>((resolve, reject) => {
    const abort = () => { cleanup(); reject(new DOMException('Caricamento annullato', 'AbortError')); };
    const cleanup = () => { image.onload = null; image.onerror = null; signal.removeEventListener('abort', abort); };
    image.onload = () => { cleanup(); resolve(); };
    image.onerror = () => { cleanup(); reject(new Error('Impossibile decodificare il quadro.')); };
    signal.addEventListener('abort', abort, { once: true });
  });
  image.src = dataUrl;
  await loaded;
  await image.decode();
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('Il quadro è vuoto.');
  return image;
}

function fittedText(context: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, font: string, size: number, italic = false) {
  let fittedSize = size;
  do {
    context.font = `${italic ? 'italic ' : ''}${fittedSize}px ${font}`;
    if (context.measureText(text).width <= width) break;
    fittedSize -= 1;
  } while (fittedSize > 20);
  // For exceptionally long titles use explicit wrapping elsewhere, never cross the cut.
  context.fillText(text, x, y, width);
}

function titleLines(context: CanvasRenderingContext2D, title: string, font: string, width: number) {
  let size = 68;
  let lines: string[] = [];
  do {
    context.font = `${size}px ${font}`;
    lines = [''];
    for (const word of title.split(/\s+/u)) {
      const last = lines.length - 1;
      const candidate = [lines[last], word].filter(Boolean).join(' ');
      if (lines[last] && context.measureText(candidate).width > width) lines.push(word);
      else lines[last] = candidate;
    }
    if (lines.length <= 3) break;
    size -= 2;
  } while (size > 28);
  return { lines, size };
}

/** Native canvas avoids foreignObject/iOS rendering passes. Preview and export use this ONE master. */
export function paintInstagramMaster(
  master: HTMLCanvasElement, image: HTMLImageElement, day: InstagramDay,
  framing: InstagramFraming, fonts: InstagramCanvasFonts,
  variant: InstagramCarouselVariant = 'classic',
) {
  master.width = INSTAGRAM_MASTER.width;
  master.height = INSTAGRAM_MASTER.height;
  const context = master.getContext('2d');
  if (!context) throw new Error('Il browser non permette di preparare il carosello.');
  const { width, height } = INSTAGRAM_MASTER;
  const rect = instagramImageGeometry(image.naturalWidth, image.naturalHeight, framing);
  context.fillStyle = '#e6d8c0';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height);

  // Continuous vignette and restrained paper grain, including across x=1080.
  const shade = context.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, 'rgba(24,20,15,0.72)');
  shade.addColorStop(0.27, 'rgba(24,20,15,0.02)');
  shade.addColorStop(0.54, 'rgba(24,20,15,0.02)');
  shade.addColorStop(1, 'rgba(24,20,15,0.86)');
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);
  context.fillStyle = 'rgba(248,239,217,0.075)';
  let seed = 1979;
  for (let index = 0; index < 8000; index++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const x = seed % width;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    context.fillRect(x, seed % height, 1, 1);
  }

  context.fillStyle = '#fbf2df';
  context.shadowColor = 'rgba(0,0,0,0.5)';
  context.shadowBlur = 4;
  context.shadowOffsetY = 2;
  context.textBaseline = 'alphabetic';
  const dateLabel = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${day.date}T12:00:00Z`));
  const seasons = { spring: 'Primavera', summer: 'Estate', autumn: 'Autunno', winter: 'Inverno' };
  const count = getDayOfYearInfo(day.date);
  fittedText(context, dateLabel, 104, 160, 850, fonts.editorial, 62);
  fittedText(context, `${seasons[getSeason(day.date)]} · ${count.day}/${count.total}`, 1250, 160, 800, fonts.editorial, 48);

  const artwork = day.seasonalArtwork;
  if (variant === 'quote') {
    // The entire additional block is clipped to slide 1, including its shadow.
    context.save();
    context.beginPath();
    context.rect(104, 480, 850, 460);
    context.clip();
    context.font = `48px ${fonts.editorial}`;
    let excerpt = instagramQuoteExcerpt(day.data.citazione?.testo);
    const wrap = (text: string) => {
      const lines = [''];
      for (const word of text.split(/\s+/u)) {
        const last = lines.length - 1;
        const candidate = [lines[last], word].filter(Boolean).join(' ');
        if (lines[last] && context.measureText(candidate).width > 850) lines.push(word);
        else lines[last] = candidate;
      }
      return lines;
    };
    // Account for actual font metrics rather than relying only on character count.
    while (excerpt && wrap(excerpt).length > 4) {
      excerpt = instagramQuoteExcerpt(day.data.citazione?.testo, excerpt.length - 8);
    }
    if (excerpt && excerpt !== '…') {
      const lines = wrap(excerpt);
      lines.forEach((line, index) => context.fillText(line, 104, 570 + index * 58, 850));
      const author = day.data.citazione?.autore?.trim();
      if (author) fittedText(context, `— ${author}`, 104, 570 + lines.length * 58 + 18, 850, fonts.editorial, 32);
    }
    context.restore();
  }
  const title = titleLines(context, artwork?.title || '', fonts.editorial, 850);
  if (variant === 'quote') {
    const firstTitleBaseline = 1120 - (title.lines.length - 1) * (title.size + 6);
    fittedText(context, 'OPERA DEL GIORNO', 104, firstTitleBaseline - title.size - 8, 850, fonts.editorial, 28);
  }
  context.font = `${title.size}px ${fonts.editorial}`;
  title.lines.forEach((line, index) => context.fillText(line, 104, 1120 - (title.lines.length - 1 - index) * (title.size + 6), 850));
  fittedText(context, [artwork?.artist, artwork?.year].filter(Boolean).join(' · '), 104, 1204, 850, fonts.editorial, 40, true);
  context.save();
  context.textAlign = 'right';
  fittedText(context, 'Il giorno da custodire', width - 104, 1140, 800, fonts.signature, 88);
  fittedText(context, getCanonicalSiteLabel(), width - 104, 1218, 800, fonts.editorial, 38);
  context.restore();
  context.shadowBlur = 0;
  context.shadowOffsetY = 0;
}

/** Both drawImage calls read the same master canvas, with adjacent integer source rectangles. */
export async function exportInstagramSlides(master: HTMLCanvasElement, date: string) {
  if (master.width !== INSTAGRAM_MASTER.width || master.height !== INSTAGRAM_MASTER.height) {
    throw new Error('La tela del carosello non ha le dimensioni previste.');
  }
  const names = instagramFilenames(date);
  // Snapshot synchronously: a later framing edit cannot change the second slide while JPEG encoding awaits.
  const slides = instagramSlideCrops().map((crop) => {
    const canvas = document.createElement('canvas');
    canvas.width = INSTAGRAM_SLIDE.width;
    canvas.height = INSTAGRAM_SLIDE.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas di esportazione non disponibile.');
    context.drawImage(master, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    return canvas;
  });
  return Promise.all(slides.map(async (canvas, index) => {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
    if (!blob) throw new Error('Impossibile creare i JPEG del carosello.');
    return new File([blob], names[index], { type: 'image/jpeg' });
  }));
}

export function canShareInstagramFiles(files: File[]) {
  try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files }); }
  catch { return false; }
}

export function saveInstagramFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function shareInstagramFiles(files: File[]) {
  if (!canShareInstagramFiles(files)) return 'unavailable' as const;
  try {
    await navigator.share({ files, title: 'Day Atlas · Instagram' });
    return 'shared' as const;
  } catch (error) {
    if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return 'cancelled' as const;
    return 'unavailable' as const;
  }
}
