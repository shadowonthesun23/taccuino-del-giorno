import { createElement as h, type ReactNode } from 'react';
import satori from 'satori';
import sharp from 'sharp';
import type { ShareAssets } from './assets.server.ts';
import { createPaperPixels } from './paper.server.ts';
import { SHARE_FORMATS, SHARE_PALETTES, SHARE_SAFE_AREAS, SHARE_SPACE } from './tokens.ts';
import {
  ShareLayoutError, type ShareDocumentLayout, type ShareLayoutBox, type ShareLayoutFrame,
  type SharePageBase, type ShareRenderOptions,
} from './types.ts';

export function getShareFrame(options: ShareRenderOptions) {
  if (!Object.hasOwn(SHARE_FORMATS, options.format) || !Object.hasOwn(SHARE_PALETTES, options.theme)) {
    throw new ShareLayoutError('Formato o tema Share non supportato.');
  }
  const { width, height } = SHARE_FORMATS[options.format];
  const safeArea = SHARE_SAFE_AREAS[options.format];
  const inkInset = options.format === 'story' ? SHARE_SPACE.storyInkInset : 0;
  const inset = safeArea.left + inkInset;
  const contentWidth = width - safeArea.left - safeArea.right - inkInset * 2;
  return { ...options, width, height, safeArea, inset, contentWidth };
}

export function getShareSeal(assets: ShareAssets, options: ShareRenderOptions): string {
  return options.theme === 'dark' ? assets.darkSealDataUrl : assets.sealDataUrl;
}

/** Measure actual document elements with their final fonts, never character estimates. */
export async function measureShareNodes(nodes: ReactNode[], width: number, assets: ShareAssets) {
  const heights = new Map<string, number>();
  await satori(h('div', { style: { display: 'flex', flexDirection: 'column', width } }, ...nodes), {
    width, fonts: assets.fonts, embedFont: false,
    onNodeDetected: (node) => {
      const name = node.props['data-share-box'];
      if (typeof name === 'string') heights.set(name, Math.ceil(node.height));
    },
  });
  return heights;
}

export async function measureShareDocument(
  frame: ReturnType<typeof getShareFrame>, assets: ShareAssets, nodes: ReactNode[], minimumBodyHeight: number,
): Promise<{ frame: ShareLayoutFrame; heights: Map<string, number> }> {
  const heights = await measureShareNodes(nodes, frame.contentWidth, assets);
  const measuredHeight = (name: string) => {
    const measured = heights.get(name);
    if (measured === undefined) throw new ShareLayoutError(`Misura mancante: ${name}.`);
    return measured;
  };
  const headerHeight = measuredHeight('header');
  // Satori can round nested footer rows up by one pixel between measurement
  // and final rasterization. Reserve two extra Story pixels so the footer
  // (especially the seal, which reaches its lower edge) stays in the safe area.
  const footerHeight = measuredHeight('footer') + (frame.format === 'story' ? 2 : 0);
  const bodyTop = frame.safeArea.top + headerHeight + SHARE_SPACE.headerGap;
  const footerTop = frame.height - frame.safeArea.bottom - footerHeight;
  const bodyCapacity = footerTop - SHARE_SPACE.footerGap - bodyTop;
  if (bodyCapacity < minimumBodyHeight) {
    throw new ShareLayoutError('Titolo o metadati occupano lo spazio necessario al testo. Nessun contenuto è stato troncato.');
  }
  return { frame: { ...frame, headerHeight, footerHeight, bodyTop, footerTop, bodyCapacity }, heights };
}

export function assertSharePageBounds(layout: ShareLayoutFrame, boxes: ShareLayoutBox[]): void {
  for (const box of boxes) {
    if (!Number.isFinite(box.height) || box.left < -1 || box.top < -1
      || box.left + box.width > layout.width + 1 || box.top + box.height > layout.height + 1) {
      throw new ShareLayoutError(`Overflow nel blocco ${box.name}. L’immagine non è stata esportata.`);
    }
    // Only the full-bleed canvas is exempt: every editorial node, including
    // unnamed wrappers and the seal image, must stay inside Story's safe area.
    if (layout.format === 'story' && box.name !== 'page'
      && (box.left < layout.safeArea.left - 0.001 || box.top < layout.safeArea.top - 0.001
        || box.left + box.width > layout.width - layout.safeArea.right + 0.001
        || box.top + box.height > layout.height - layout.safeArea.bottom + 0.001)) {
      throw new ShareLayoutError(`Il blocco ${box.name} supera l’area sicura Story. L’immagine non è stata esportata.`);
    }
  }
  const content = boxes.find((box) => box.name === 'content');
  if (!content || content.top + content.height > layout.footerTop - SHARE_SPACE.footerGap + 1) {
    throw new ShareLayoutError('Il testo supera lo spazio misurato. L’immagine non è stata esportata.');
  }
  const header = boxes.find((box) => box.name === 'header');
  if (!header || header.top + header.height > layout.bodyTop - SHARE_SPACE.headerGap + 1) {
    throw new ShareLayoutError('L’intestazione supera lo spazio misurato. L’immagine non è stata esportata.');
  }
}

export async function renderSharePages<Page extends SharePageBase>(
  layout: ShareDocumentLayout<Page>, document: (page: Page, sealDataUrl: string) => ReactNode, assets: ShareAssets,
  background?: Buffer,
) {
  const sealDataUrl = getShareSeal(assets, layout);
  const paper = background ? undefined : createPaperPixels(layout.width, layout.height, layout.theme);
  if (background) {
    const info = await sharp(background).metadata();
    if (info.width !== layout.width || info.height !== layout.height) throw new ShareLayoutError('Dimensioni del fondale Share non valide.');
  }
  const pages = [];
  for (const page of layout.pages) {
    const boxes: ShareLayoutBox[] = [];
    const svg = await satori(document(page, sealDataUrl), {
      width: layout.width, height: layout.height, fonts: assets.fonts,
      onNodeDetected: (node) => {
        boxes.push({
          name: String(node.props['data-share-box'] ?? node.type),
          left: node.left, top: node.top, width: node.width, height: node.height,
        });
      },
    });
    assertSharePageBounds(layout, boxes);
    const canvas = background ? sharp(background) : sharp(paper!, { raw: { width: layout.width, height: layout.height, channels: 3 } });
    const output = canvas.composite([{ input: Buffer.from(svg) }]);
    const image = layout.imageFormat === 'png'
      ? await output.png().toBuffer()
      : await output.jpeg({ quality: 95, chromaSubsampling: '4:4:4', progressive: true }).toBuffer();
    pages.push({ page, image, boxes });
  }
  return { pages, monoDescription: assets.monoDescription };
}
