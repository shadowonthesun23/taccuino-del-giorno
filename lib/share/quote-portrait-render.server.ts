import { createElement as h } from 'react';
import satori from 'satori';
import sharp from 'sharp';
import type { ShareAssets } from './assets.server.ts';
import { prepareShareArtwork } from './artwork.server.ts';
import { createPaperPixels } from './paper.server.ts';
import { getQuotePortraitPosition, normalizeQuotePortraitPosition, type QuotePortraitPosition } from './quote-portrait.ts';
import { getShareFrame, getShareSeal, measureShareNodes } from './renderer.server.ts';
import { ShareCompactFooter } from '../../components/share/ShareRevealFooter.ts';
import { preparePortraitInk } from './portrait-ink.server.ts';
import { SHARE_FONTS, SHARE_PALETTES } from './tokens.ts';
import { ShareLayoutError, type QuoteSharePayload, type QuoteShareRenderOptions, type ShareLayoutBox, type ShareTheme } from './types.ts';

export interface PortraitArea { left: number; top: number; width: number; height: number }

/** Contain the full source at rest, then translate/scale freely inside the portrait area. */
export function getQuotePortraitPlacement(sourceWidth: number, sourceHeight: number, area: PortraitArea, settings?: QuotePortraitPosition) {
  const position = normalizeQuotePortraitPosition(settings);
  const scale = Math.min(area.width / sourceWidth, area.height / sourceHeight) * 0.94 * position.imageScale;
  const width = Math.max(1, Math.round(sourceWidth * scale)), height = Math.max(1, Math.round(sourceHeight * scale));
  return { width, height,
    left: Math.round(area.left + (area.width - width) / 2 + area.width * position.imageOffsetX / 100),
    top: Math.round(area.top + (area.height - height) / 2 + area.height * position.imageOffsetY / 100) };
}

/** Raster multiply with source alpha. White leaves every original paper pixel intact.
 * Dark paper uses the same drawing coverage with ivory ink, so dark strokes stay readable. */
export function blendQuotePortraitPixels(paper: Buffer, portrait: Buffer, width: number, portraitWidth: number,
  portraitHeight: number, left: number, top: number, theme: ShareTheme): Buffer {
  const output = Buffer.from(paper);
  const ink = Buffer.from(SHARE_PALETTES.dark.ink.slice(1), 'hex');
  for (let y = 0; y < portraitHeight; y++) for (let x = 0; x < portraitWidth; x++) {
    const source = (y * portraitWidth + x) * 4, target = ((top + y) * width + left + x) * 3;
    const alpha = portrait[source + 3] / 255;
    const coverage = alpha * (1 - (portrait[source] * 0.2126 + portrait[source + 1] * 0.7152 + portrait[source + 2] * 0.0722) / 255);
    for (let channel = 0; channel < 3; channel++) {
      output[target + channel] = Math.round(theme === 'light'
        ? paper[target + channel] * (1 - alpha + alpha * portrait[source + channel] / 255)
        : paper[target + channel] + (ink[channel] - paper[target + channel]) * coverage);
    }
  }
  return output;
}

export function QuotePortraitSignature(name: string, width: number, fontSize: number, theme: ShareTheme) {
  return h('div', { 'data-share-box': 'portrait-signature', style: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', width,
    fontFamily: SHARE_FONTS.display, fontSize, fontWeight: 400, lineHeight: 1.35,
    textAlign: 'center', wordBreak: 'break-word', color: SHARE_PALETTES[theme].ink,
    paddingTop: 10, paddingBottom: 10,
  } }, name);
}

export async function renderQuotePortrait(payload: QuoteSharePayload, options: QuoteShareRenderOptions, assets: ShareAssets) {
  if (!payload.portraitImageUrl || payload.dayAuthor.trim().toLocaleLowerCase('it') !== payload.quoteAuthor.trim().toLocaleLowerCase('it')) return undefined;
  const prepared = await prepareShareArtwork({ imageUrl: payload.portraitImageUrl, credit: '', crop: { x: 50, y: 50, zoom: 1 } }, 'Quote portrait');
  if (!prepared) return undefined;
  try {
    const frame = getShareFrame(options);
    const source = await sharp(prepared.bytes, { limitInputPixels: 40_000_000 }).rotate().toColourspace('srgb').ensureAlpha().toBuffer({ resolveWithObject: true });
    let fontSize = options.format === 'story' ? 76 : 72;
    let signatureHeight = 0;
    for (; fontSize >= 36; fontSize -= 2) {
      const heights = await measureShareNodes([QuotePortraitSignature(payload.quoteAuthor, frame.contentWidth, fontSize, options.theme)], frame.contentWidth, assets);
      signatureHeight = heights.get('portrait-signature') ?? 0;
      if (signatureHeight > 0 && signatureHeight <= 220) break;
    }
    if (fontSize < 36) throw new ShareLayoutError('La firma del ritratto non entra nello spazio disponibile.');
    const footer = ShareCompactFooter(payload, frame.contentWidth, options.theme, getShareSeal(assets, options), options.format);
    const footerHeight = (await measureShareNodes([footer], frame.contentWidth, assets)).get('footer');
    if (!footerHeight) throw new ShareLayoutError('Misura mancante del footer del ritratto.');
    const footerTop = frame.height - frame.safeArea.bottom - footerHeight;
    const signatureTop = footerTop - signatureHeight - 28;
    const area: PortraitArea = { left: frame.inset, top: frame.safeArea.top + 24,
      width: frame.contentWidth, height: signatureTop - frame.safeArea.top - 24 - 36 };
    const placement = getQuotePortraitPlacement(source.info.width, source.info.height, area,
      options.portraitPosition ?? getQuotePortraitPosition(payload.portraitConfig, options.format));
    // Clip only user pan/zoom overflow; never cover the signature or Story's safe margins.
    const left = Math.max(area.left, placement.left), top = Math.max(area.top, placement.top);
    const width = Math.min(area.left + area.width, placement.left + placement.width) - left;
    const height = Math.min(area.top + area.height, placement.top + placement.height) - top;
    let paper = createPaperPixels(frame.width, frame.height, options.theme);
    if (width > 0 && height > 0) {
      const resized = await sharp(source.data).resize(placement.width, placement.height, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
      const cleaned = preparePortraitInk(resized, placement.width, placement.height);
      const portrait = await sharp(cleaned, { raw: { width: placement.width, height: placement.height, channels: 4 } })
        .extract({ left: left - placement.left, top: top - placement.top, width, height }).raw().toBuffer();
      paper = blendQuotePortraitPixels(paper, portrait, frame.width, width, height, left, top, options.theme);
    }
    const boxes: ShareLayoutBox[] = [{ name: 'portrait-area', ...area }];
    const document = h('div', { 'data-share-box': 'page', style: { display: 'flex', width: frame.width, height: frame.height } },
      h('div', { style: { display: 'flex', position: 'absolute', left: frame.inset, top: signatureTop } },
        QuotePortraitSignature(payload.quoteAuthor, frame.contentWidth, fontSize, options.theme)),
      h('div', { style: { display: 'flex', position: 'absolute', left: frame.inset, top: footerTop } }, footer));
    const svg = await satori(document, { width: frame.width, height: frame.height, fonts: assets.fonts,
      onNodeDetected: node => boxes.push({ name: String(node.props['data-share-box'] ?? node.type), left: node.left, top: node.top, width: node.width, height: node.height }) });
    for (const box of boxes.filter(box => box.name !== 'page')) {
      if (box.left < frame.safeArea.left || box.top < frame.safeArea.top
        || box.left + box.width > frame.width - frame.safeArea.right + 1
        || box.top + box.height > frame.height - frame.safeArea.bottom + 1) throw new ShareLayoutError('Il ritratto supera l’area sicura.');
    }
    const output = sharp(paper, { raw: { width: frame.width, height: frame.height, channels: 3 } }).composite([{ input: Buffer.from(svg) }]);
    const image = options.imageFormat === 'png' ? await output.png().toBuffer()
      : await output.jpeg({ quality: 95, chromaSubsampling: '4:4:4', progressive: true }).toBuffer();
    return { image, boxes, signatureHeight };
  } catch (error) {
    console.warn('Quote portrait: uso della sola citazione.', error instanceof Error ? error.message : '');
    return undefined;
  }
}
