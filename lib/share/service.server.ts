import type { ReactNode } from 'react';
import { withShareBackground } from './background.server.ts';
import { BibleShareDocument } from '../../components/share/BibleShareDocument.ts';
import { WordShareDocument } from '../../components/share/WordShareDocument.ts';
import { SaintShareDocument } from '../../components/share/SaintShareDocument.ts';
import { layoutSaintShare } from './saint-render.server.ts';
import { loadShareAssets, shareAssetsForBackground } from './assets.server.ts';
import { layoutBibleShare } from './bible-render.server.ts';
import { getShareFilename, getShareText, withCanonicalShareUrl, type ShareImageManifest, type ShareImageRequest } from './home.ts';
import { renderQuoteShare } from './quote-render.server.ts';
import { layoutPoemShare, renderPoemPages } from './render.server.ts';
import { renderSharePages } from './renderer.server.ts';
import { layoutWordShare } from './word-render.server.ts';
import { readShareImageRequest, ShareRequestError } from './request.ts';
import { ShareLayoutError, type ShareDocumentLayout, type SharePageBase } from './types.ts';

const MAX_SHARE_PAGES = 24;

/** One public adapter over the approved layouts/documents; neither browser DOM nor Home theme is consulted. */
export async function renderShareImageRequest(request: ShareImageRequest) {
  return withShareBackground(request.options, () => renderShareImageRequestWithBackground(request));
}

async function renderShareImageRequestWithBackground(request: ShareImageRequest) {
  const payload = withCanonicalShareUrl(request.payload), options = { ...request.options, imageFormat: request.options.imageFormat ?? 'jpeg' };
  const assets = await shareAssetsForBackground(await loadShareAssets(payload.type === 'word' ? payload.seal : 'editorial'), options);
  async function render<Page extends SharePageBase>(layout: ShareDocumentLayout<Page>, document: (page: Page, seal: string) => ReactNode, background?: Buffer) {
    if (layout.pages.length > MAX_SHARE_PAGES) {
      throw new ShareLayoutError('Il contenuto supera il limite di 24 immagini per una condivisione. Il testo integrale resta disponibile.');
    }
    return { layout, ...await renderSharePages(layout, document, assets, background) };
  }
  if (payload.type === 'poem') {
    const layout = await layoutPoemShare(payload, options, assets);
    if (layout.pages.length > MAX_SHARE_PAGES) throw new ShareLayoutError('Il contenuto supera il limite di 24 immagini per una condivisione. Il testo integrale resta disponibile.');
    return { layout, ...await renderPoemPages(payload, layout, assets) };
  }
  if (payload.type === 'bible') {
    const layout = await layoutBibleShare(payload, options, assets);
    return render(layout, (page, seal) => BibleShareDocument(payload, layout, page, seal));
  }
  if (payload.type === 'word') {
    const layout = await layoutWordShare(payload, options, assets);
    return render(layout, (page, seal) => WordShareDocument(payload, layout, page, seal));
  }
  if (payload.type === 'saint') {
    const layout = await layoutSaintShare(payload, options, assets);
    return render(layout, (page, seal) => SaintShareDocument(payload, layout, page, seal),
      layout.artwork ? Buffer.from(layout.artwork.dataUrl.split(',')[1], 'base64') : undefined);
  }
  if (!options.composition) throw new ShareRequestError('Composizione Citazione richiesta.');
  return renderQuoteShare(payload, { ...options, composition: options.composition }, assets);
}

export async function createShareImageResponse(request: ShareImageRequest): Promise<Response> {
  request = { ...request, payload: withCanonicalShareUrl(request.payload),
    options: { ...request.options, imageFormat: request.options.imageFormat ?? 'jpeg' } };
  const result = await renderShareImageRequest(request);
  const { layout, pages } = result;
  const manifest: ShareImageManifest = {
    type: request.payload.type, ...request.options, imageFormat: request.options.imageFormat ?? 'jpeg', width: layout.width, height: layout.height,
    text: getShareText(request.payload), url: request.payload.url,
    pages: pages.map(({ page }) => ({ index: page.index, field: `page-${page.index}`, filename: getShareFilename(request.payload, request.options, page.index) })),
    ...('warning' in result && result.warning === 'quote-portrait-unavailable' ? { warning: 'quote-portrait-unavailable' as const } : {}),
  };
  const mimeType = request.options.imageFormat === 'png' ? 'image/png' : 'image/jpeg';
  // Multipart avoids a large base64 JSON response and carries only the selected image encoding.
  const form = new FormData();
  form.set('manifest', JSON.stringify(manifest));
  for (const [index, { image }] of pages.entries()) {
    const page = manifest.pages[index];
    form.set(page.field, new Blob([new Uint8Array(image)], { type: mimeType }), page.filename);
  }
  return new Response(form, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function handleShareImageRequest(request: Request): Promise<Response> {
  try {
    const input = await readShareImageRequest(request);
    if (request.signal.aborted) return new Response(null, { status: 499 });
    return await createShareImageResponse(input);
  } catch (error) {
    const known = error instanceof ShareRequestError || error instanceof ShareLayoutError;
    if (!known) console.error('Share image renderer:', error);
    return Response.json({
      code: error instanceof ShareLayoutError ? 'layout' : known ? 'request' : 'renderer',
      error: known ? error.message : 'Impossibile preparare le immagini. Il testo e il link restano disponibili.',
    }, { status: error instanceof ShareRequestError ? error.status : error instanceof ShareLayoutError ? 422 : 500,
      headers: { 'Cache-Control': 'no-store' } });
  }
}
