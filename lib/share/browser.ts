import { createShareDownload } from './download.ts';
import { getShareFilename, type ShareImageManifest, type ShareImageRequest } from './home.ts';

export interface PreparedShareImages {
  manifest: ShareImageManifest;
  pages: { index: number; src: string; file: File }[];
  files: File[];
  download: File;
  dispose: () => void;
}
export type ShareNavigator = Pick<Navigator, 'share' | 'canShare'>;
export type ShareActionResult = 'shared' | 'cancelled' | 'saved' | 'copied';

export async function prepareShareImages(response: Response, request: ShareImageRequest): Promise<PreparedShareImages> {
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(typeof detail.error === 'string' ? detail.error : 'Impossibile preparare le immagini.');
  }
  const form = await response.formData();
  const raw = form.get('manifest');
  if (typeof raw !== 'string') throw new Error('Risposta Share non valida.');
  const manifest = JSON.parse(raw) as ShareImageManifest;
  if (!manifest.pages?.length || manifest.type !== request.payload.type || manifest.format !== request.options.format
    || manifest.imageFormat !== (request.options.imageFormat ?? 'jpeg')
    || manifest.theme !== request.options.theme || manifest.composition !== request.options.composition
    || manifest.bodyFontSize !== request.options.bodyFontSize
    || manifest.quoteVariant !== request.options.quoteVariant) {
    throw new Error('Risposta Share non coerente con le opzioni selezionate.');
  }
  const mimeType = manifest.imageFormat === 'png' ? 'image/png' : 'image/jpeg';
  const files = manifest.pages.map(page => {
    const blob = form.get(page.field);
    if (!(blob instanceof Blob) || blob.type !== mimeType || !blob.size) throw new Error('Pagina Share mancante.');
    return new File([blob], page.filename, { type: mimeType, lastModified: 0 });
  });
  const download = await createShareDownload(files, getShareFilename(request.payload, request.options));
  const pages = files.map((file, index) => ({ index: manifest.pages[index].index, file, src: URL.createObjectURL(file) }));
  return { manifest, files, pages, download, dispose: () => pages.forEach(page => URL.revokeObjectURL(page.src)) };
}

export async function fetchShareImages(request: ShareImageRequest, signal: AbortSignal): Promise<PreparedShareImages> {
  const response = await fetch('/api/share', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal,
  });
  return prepareShareImages(response, request);
}

export function canShareImageFiles(nav: Partial<ShareNavigator>, files: File[]): boolean {
  if (!files.length || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false;
  try { return nav.canShare({ files }); } catch { return false; }
}
export function canShareText(nav: Partial<ShareNavigator>, data: ShareData): boolean {
  if (typeof nav.share !== 'function') return false;
  try { return typeof nav.canShare !== 'function' || nav.canShare(data); } catch { return false; }
}
function cancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

// Files and the ZIP fallback are ready before the gesture, preserving transient user activation.
export async function shareImageFiles(nav: Partial<ShareNavigator>, files: File[], save: () => void): Promise<ShareActionResult> {
  if (canShareImageFiles(nav, files)) {
    try { await nav.share!({ files }); return 'shared'; }
    catch (error) { if (cancelled(error)) return 'cancelled'; }
  }
  save();
  return 'saved';
}

export async function shareTextOrCopy(nav: Partial<ShareNavigator>, data: ShareData, copy: () => Promise<void>): Promise<ShareActionResult> {
  if (canShareText(nav, data)) {
    try { await nav.share!(data); return 'shared'; }
    catch (error) { if (cancelled(error)) return 'cancelled'; }
  }
  await copy();
  return 'copied';
}

export async function copyShareText(text: string, container: HTMLElement): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
  } catch { /* Use the selection fallback inside the dialog, so inert Home nodes are never focused. */ }
  const doc = container.ownerDocument;
  const previousFocus = doc.activeElement as HTMLElement | null;
  const field = doc.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.tabIndex = -1;
  field.style.cssText = 'position:fixed;inset:0;opacity:0;pointer-events:none;font-size:16px;';
  container.appendChild(field);
  field.select();
  let copied = false;
  try { copied = typeof doc.execCommand === 'function' && doc.execCommand('copy'); }
  finally { field.remove(); previousFocus?.focus({ preventScroll: true }); }
  if (!copied) throw new Error('Copia non disponibile in questo browser.');
}
