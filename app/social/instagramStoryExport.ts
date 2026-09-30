import {
  canShareFiles, inlineCloneImages, isMobileBrowser, triggerBlobDownload, waitForImages, waitForNextPaint,
  SOCIAL_STORY_HEIGHT, SOCIAL_STORY_WIDTH,
} from '../components/socialStoryExport';

export { triggerBlobDownload as saveInstagramStoryFile };

/** Native image paint bypasses iOS foreignObject image loss; DOM retains the exact text/overlay. */
export async function renderInstagramStoryBlob(source: HTMLElement): Promise<Blob> {
  if (source.offsetWidth !== SOCIAL_STORY_WIDTH || source.offsetHeight !== SOCIAL_STORY_HEIGHT) {
    throw new Error('La Story non ha le dimensioni previste.');
  }
  await document.fonts.ready;
  await waitForImages(source);
  const sourceImages = Array.from(source.querySelectorAll('img'));
  if (!sourceImages.length || sourceImages.some(image => !image.complete || !image.naturalWidth)) {
    throw new Error('Il quadro non è pronto. Attendi il caricamento o riprova.');
  }
  const { toCanvas } = await import('html-to-image');
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  clone.style.transform = 'none';
  clone.style.transformOrigin = 'top left';
  clone.style.margin = '0';
  const frame = document.createElement('div');
  Object.assign(frame.style, {
    position: 'fixed', left: '0', top: '0', width: `${SOCIAL_STORY_WIDTH}px`, height: `${SOCIAL_STORY_HEIGHT}px`,
    overflow: 'hidden', pointerEvents: 'none', opacity: '0.001', zIndex: '0',
  });
  frame.setAttribute('aria-hidden', 'true');
  frame.appendChild(clone);
  document.body.appendChild(frame);
  try {
    await waitForImages(clone);
    await inlineCloneImages(clone, source);
    await waitForImages(clone);
    // Fail closed rather than download a blank painting when embedding/decoding fails.
    if (Array.from(clone.querySelectorAll('img')).some(image =>
      !image.complete || !image.naturalWidth || !/^(data:|blob:)/u.test(image.src))) {
      throw new Error('Impossibile incorporare il quadro nella Story. Riprova.');
    }
    const painting = clone.querySelector<HTMLImageElement>('img');
    if (!painting) throw new Error('Il clone della Story non contiene il quadro.');
    // These are the same fractional pixel coordinates React applies in the preview.
    // Do not infer a second crop from natural dimensions or the scaled viewport.
    const geometry = {
      x: Number.parseFloat(painting.style.left), y: Number.parseFloat(painting.style.top),
      width: Number.parseFloat(painting.style.width), height: Number.parseFloat(painting.style.height),
    };
    if (!Object.values(geometry).every(Number.isFinite) || geometry.width <= 0 || geometry.height <= 0) {
      throw new Error('La geometria del quadro non è pronta. Riprova.');
    }
    const canvas = document.createElement('canvas');
    canvas.width = SOCIAL_STORY_WIDTH;
    canvas.height = SOCIAL_STORY_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas di esportazione non disponibile.');
    context.fillStyle = '#211b15';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(painting, geometry.x, geometry.y, geometry.width, geometry.height);

    // The artwork is already painted natively. Rasterize only the transparent DOM
    // layers above it; retaining a dark root background here would hide the image.
    painting.style.visibility = 'hidden';
    clone.style.backgroundColor = 'transparent';
    const options = {
      width: SOCIAL_STORY_WIDTH, height: SOCIAL_STORY_HEIGHT, pixelRatio: 1,
      cacheBust: false, includeQueryParams: true, style: { opacity: '1' },
    };
    // Retain the existing iOS warm-up; only the final pass is encoded/delivered as a file.
    if (isMobileBrowser()) {
      await waitForNextPaint();
      await toCanvas(frame, options).catch(() => null);
      await waitForNextPaint();
    }
    const overlay = await toCanvas(frame, options);
    if (overlay.width !== SOCIAL_STORY_WIDTH || overlay.height !== SOCIAL_STORY_HEIGHT) {
      throw new Error('Dimensioni del file Story non valide.');
    }
    context.drawImage(overlay, 0, 0);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.96));
    if (!blob) throw new Error('Impossibile creare il JPEG della Story.');
    return blob;
  } finally {
    frame.remove();
  }
}

export async function shareInstagramStoryFile(file: File): Promise<'shared' | 'cancelled' | 'unavailable' | 'retry'> {
  if (!canShareFiles([file], false)) return 'unavailable';
  try {
    await navigator.share({ files: [file], title: 'Day Atlas · Il giorno da custodire' });
    return 'shared';
  } catch (error) {
    const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
    if (name === 'AbortError') return 'cancelled';
    // iOS can expire the initial gesture during rasterization. Keep the file for a fresh tap.
    if (name === 'NotAllowedError') return 'retry';
    return 'unavailable';
  }
}
