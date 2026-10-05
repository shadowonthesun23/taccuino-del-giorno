import { createElement as h } from 'react';
import satori from 'satori';
import sharp from 'sharp';
import {
  PoemShareDocument, PoemShareFooter, PoemShareHeader, PoemShareLine,
} from '../../components/share/PoemShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { paginateShareUnits } from './pagination.ts';
import { getShareTextUnits } from './poem.ts';
import { SHARE_FORMATS, SHARE_PALETTES, SHARE_PAPER, SHARE_SAFE_AREAS, SHARE_SPACE, SHARE_TYPE } from './tokens.ts';
import {
  ShareLayoutError, type PoemShareLayout, type PoemSharePayload,
  type ShareLayoutBox, type ShareRenderOptions, type ShareTheme,
} from './types.ts';

function paperNoise(x: number, y: number): number {
  let hash = Math.imul(x, 374761393) + Math.imul(y, 668265263) + 0x1a71a5;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0xffffffff * 2 - 1;
}

function softPaperNoise(x: number, y: number, scaleX: number, scaleY: number): number {
  const gridX = x / scaleX;
  const gridY = y / scaleY;
  const cellX = Math.floor(gridX);
  const cellY = Math.floor(gridY);
  const dx = gridX - cellX;
  const dy = gridY - cellY;
  const sx = dx * dx * (3 - 2 * dx);
  const sy = dy * dy * (3 - 2 * dy);
  const top = paperNoise(cellX, cellY) * (1 - sx) + paperNoise(cellX + 1, cellY) * sx;
  const bottom = paperNoise(cellX, cellY + 1) * (1 - sx) + paperNoise(cellX + 1, cellY + 1) * sx;
  return top * (1 - sy) + bottom * sy;
}

/** Subtle paper grain, fibres and broad tonal variation, with a fixed seed. */
function createPaperPixels(width: number, height: number, theme: ShareTheme): Buffer {
  const colour = Buffer.from(SHARE_PALETTES[theme].paper.replace('#', ''), 'hex');
  const texture = SHARE_PAPER[theme];
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const variation = paperNoise(x, y) * texture.grain
      + softPaperNoise(x, y, 18, 3) * texture.fibres
      + softPaperNoise(x, y, 128, 128) * texture.mottling;
    const offset = (y * width + x) * 3;
    for (let channel = 0; channel < 3; channel += 1) {
      pixels[offset + channel] = Math.max(0, Math.min(255, Math.round(colour[channel] + variation)));
    }
  }
  return pixels;
}

export async function layoutPoemShare(
  payload: PoemSharePayload,
  options: ShareRenderOptions,
  providedAssets?: ShareAssets,
): Promise<PoemShareLayout> {
  const assets = providedAssets ?? await loadShareAssets();
  if (payload.type !== 'poem') throw new ShareLayoutError('In questa fase è disponibile soltanto la poesia.');
  if (!payload.body.trim()) throw new ShareLayoutError('Il testo editoriale della poesia è vuoto.');
  if (!Object.hasOwn(SHARE_FORMATS, options.format) || !Object.hasOwn(SHARE_PALETTES, options.theme)) {
    throw new ShareLayoutError('Formato o tema Share non supportato.');
  }
  const { width, height } = SHARE_FORMATS[options.format];
  const safeArea = SHARE_SAFE_AREAS[options.format];
  const inkInset = options.format === 'story' ? SHARE_SPACE.storyInkInset : 0;
  const inset = safeArea.left + inkInset;
  const contentWidth = width - safeArea.left - safeArea.right - inkInset * 2;
  // The payload may retain its note, but poem sharing uses only the complete body.
  const units = getShareTextUnits(payload.body, 'verse');
  const sealDataUrl = options.theme === 'dark' ? assets.darkSealDataUrl : assets.sealDataUrl;
  const heights = new Map<string, number>();

  // Satori measures the same elements and fonts used in the final image.
  // There is no estimated character count, browser viewport or DOM capture.
  await satori(h('div', { style: { display: 'flex', flexDirection: 'column', width: contentWidth } },
    PoemShareHeader(payload, contentWidth, options.theme, options.format),
    PoemShareFooter(payload, contentWidth, options.theme, sealDataUrl),
    ...units.map((unit) => PoemShareLine(unit, contentWidth, options.theme)),
  ), {
    width: contentWidth, fonts: assets.fonts, embedFont: false,
    onNodeDetected: (node) => {
      const name = node.props['data-share-box'];
      if (typeof name === 'string') heights.set(name, Math.ceil(node.height));
    },
  });
  const measuredHeight = (name: string) => {
    const measured = heights.get(name);
    if (measured === undefined) throw new ShareLayoutError(`Misura mancante: ${name}.`);
    return measured;
  };
  const headerHeight = measuredHeight('header');
  const footerHeight = measuredHeight('footer');
  const bodyTop = safeArea.top + headerHeight + SHARE_SPACE.headerGap;
  const footerTop = height - safeArea.bottom - footerHeight;
  // Story capacity starts with 1420 usable pixels, before header/footer and gaps.
  const bodyCapacity = footerTop - SHARE_SPACE.footerGap - bodyTop;
  const noteHeadingHeight = 0;
  if (bodyCapacity < SHARE_TYPE.body * SHARE_TYPE.bodyLineHeight) {
    throw new ShareLayoutError('Titolo o metadati occupano lo spazio necessario al testo. Nessun contenuto è stato troncato.');
  }
  const measuredUnits = units.map((unit) => ({ ...unit, height: measuredHeight(unit.id) }));
  return {
    ...options, width, height, safeArea, inset, contentWidth, headerHeight, footerHeight,
    bodyTop, footerTop, bodyCapacity, noteHeadingHeight,
    pages: paginateShareUnits(measuredUnits, bodyCapacity, noteHeadingHeight),
  };
}

export function assertSharePageBounds(layout: PoemShareLayout, boxes: ShareLayoutBox[]): void {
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

export async function renderPoemShare(payload: PoemSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutPoemShare(payload, options, assets);
  const sealDataUrl = options.theme === 'dark' ? assets.darkSealDataUrl : assets.sealDataUrl;
  const paper = createPaperPixels(layout.width, layout.height, options.theme);
  const pages = [];
  for (const page of layout.pages) {
    const boxes: ShareLayoutBox[] = [];
    const svg = await satori(PoemShareDocument(payload, layout, page, sealDataUrl), {
      width: layout.width, height: layout.height, fonts: assets.fonts,
      onNodeDetected: (node) => {
        boxes.push({
          name: String(node.props['data-share-box'] ?? node.type),
          left: node.left, top: node.top, width: node.width, height: node.height,
        });
      },
    });
    assertSharePageBounds(layout, boxes);
    const png = await sharp(paper, { raw: { width: layout.width, height: layout.height, channels: 3 } })
      .composite([{ input: Buffer.from(svg) }]).png().toBuffer();
    pages.push({ page, png, boxes });
  }
  return { layout, pages, monoDescription: assets.monoDescription };
}
