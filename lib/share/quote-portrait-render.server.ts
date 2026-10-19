import { getRenderPalette } from './background.server.ts';
import { createElement as h } from 'react';
import satori from 'satori';
import sharp from 'sharp';
import type { ShareAssets } from './assets.server.ts';
import { prepareShareArtwork } from './artwork.server.ts';
import { createPaperPixels } from './paper.server.ts';
import { getQuotePortraitPosition, getQuoteSignaturePosition, normalizeQuotePortraitBlendMode, normalizeQuotePortraitDarkPreset, normalizeQuotePortraitPosition, sanitizeQuotePortraitConfig, type QuotePortraitBlendMode, type QuotePortraitConfig, type QuotePortraitPosition } from './quote-portrait.ts';
import { blendDarkPortraitPixels, getDarkPortraitBounds, getDarkPrintDimensions, getDarkSlideDimensions, prepareDarkPortraitPrint, prepareDarkPortraitSlide, prepareOrganicPortraitImage } from './portrait-dark.server.ts';
import { getShareFrame, getShareSeal, measureShareNodes } from './renderer.server.ts';
import { ShareCompactFooter } from '../../components/share/ShareRevealFooter.ts';
import { getPortraitInkBounds, preparePortraitInk } from './portrait-ink.server.ts';
import { SHARE_FONTS } from './tokens.ts';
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

/** Light portrait blends and the approved signature compositing. Dark portraits
 * use portrait-dark.server.ts; signature ink in dark keeps its existing formula. */
export function blendQuotePortraitPixels(paper: Buffer, portrait: Buffer, width: number, portraitWidth: number,
  portraitHeight: number, left: number, top: number, theme: ShareTheme, preset?: QuotePortraitBlendMode): Buffer {
  const output = Buffer.from(paper);
  const ink = Buffer.from(getRenderPalette('dark').ink.slice(1), 'hex');
  for (let y = 0; y < portraitHeight; y++) for (let x = 0; x < portraitWidth; x++) {
    const source = (y * portraitWidth + x) * 4, target = ((top + y) * width + left + x) * 3;
    const alpha = portrait[source + 3] / 255;
    const coverage = alpha * (1 - (portrait[source] * 0.2126 + portrait[source + 1] * 0.7152 + portrait[source + 2] * 0.0722) / 255);
    // Knock out pale stock for source-over/darken as well as multiply. Dark and
    // coloured strokes keep their original alpha; no rectangular edge mask.
    const opacity = Math.min(alpha, coverage / 0.16);
    for (let channel = 0; channel < 3; channel++) {
      const background = paper[target + channel], colour = portrait[source + channel];
      let result: number;
      if (theme === 'dark') result = background + (ink[channel] - background) * coverage;
      else if (!preset || preset === 'multiply') result = background * (1 - alpha + alpha * colour / 255);
      else result = background + ((preset === 'darken' ? Math.min(background, colour) : colour) - background) * opacity;
      output[target + channel] = Math.round(result);
    }
  }
  return output;
}

export function QuotePortraitSignature(name: string, width: number, fontSize: number, theme: ShareTheme) {
  return h('div', { 'data-share-box': 'portrait-signature', style: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', width,
    fontFamily: SHARE_FONTS.display, fontSize, fontWeight: 400, lineHeight: 1.35,
    textAlign: 'center', wordBreak: 'break-word', color: getRenderPalette(theme).ink,
    paddingTop: 10, paddingBottom: 10,
  } }, name);
}

async function prepareUploadedSignature(config: QuotePortraitConfig, options: QuoteShareRenderOptions, width: number) {
  if (config.signature?.mode !== 'uploaded' || !config.signature.imageUrl) return undefined;
  const prepared = await prepareShareArtwork({ imageUrl: config.signature.imageUrl, credit: '', crop: { x: 50, y: 50, zoom: 1 } }, 'Quote signature');
  if (!prepared) return undefined;
  try {
    const source = await sharp(prepared.bytes, { limitInputPixels: 40_000_000 }).rotate().toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const clean = preparePortraitInk(source.data, source.info.width, source.info.height);
    const ink = getPortraitInkBounds(clean, source.info.width, source.info.height);
    if (!ink) return undefined;
    const position = getQuoteSignaturePosition(config, options.format);
    const image = await sharp(clean, { raw: { width: source.info.width, height: source.info.height, channels: 4 } })
      .extract(ink).resize({ width: Math.round(width * 0.46 * position.imageScale),
        height: Math.round((options.format === 'story' ? 110 : 100) * position.imageScale), fit: 'inside' })
      .raw().toBuffer({ resolveWithObject: true });
    return { pixels: image.data, width: image.info.width, height: image.info.height, position };
  } catch {
    return undefined; // An unusable signature must never remove the portrait or the Jane Austen fallback.
  }
}

export async function renderQuotePortrait(payload: QuoteSharePayload, options: QuoteShareRenderOptions, assets: ShareAssets) {
  if (!payload.portraitImageUrl || payload.dayAuthor.trim().toLocaleLowerCase('it') !== payload.quoteAuthor.trim().toLocaleLowerCase('it')) return undefined;
  const prepared = await prepareShareArtwork({ imageUrl: payload.portraitImageUrl, credit: '', crop: { x: 50, y: 50, zoom: 1 } }, 'Quote portrait');
  if (!prepared) return undefined;
  try {
    const frame = getShareFrame(options);
    const config = sanitizeQuotePortraitConfig(payload.portraitConfig);
    const source = await sharp(prepared.bytes, { limitInputPixels: 40_000_000 }).rotate().toColourspace('srgb').ensureAlpha().toBuffer({ resolveWithObject: true });
    let fontSize = options.format === 'story' ? 76 : 72;
    let signatureHeight = 0;
    for (; fontSize >= 36; fontSize -= 2) {
      const heights = await measureShareNodes([QuotePortraitSignature(payload.quoteAuthor, frame.contentWidth, fontSize, options.theme)], frame.contentWidth, assets);
      signatureHeight = heights.get('portrait-signature') ?? 0;
      if (signatureHeight > 0 && signatureHeight <= 220) break;
    }
    if (fontSize < 36) throw new ShareLayoutError('La firma del ritratto non entra nello spazio disponibile.');
    const uploaded = await prepareUploadedSignature(config, options, frame.contentWidth);
    if (uploaded) signatureHeight = uploaded.height;
    const footer = ShareCompactFooter(payload, frame.contentWidth, options.theme, getShareSeal(assets, options), options.format);
    const footerHeight = (await measureShareNodes([footer], frame.contentWidth, assets)).get('footer');
    if (!footerHeight) throw new ShareLayoutError('Misura mancante del footer del ritratto.');
    const footerTop = frame.height - frame.safeArea.bottom - footerHeight;
    const signatureGap = 24, footerGap = 64;
    const maxSignatureTop = footerTop - signatureHeight - footerGap;
    const area: PortraitArea = { left: frame.inset, top: frame.safeArea.top + 24,
      width: frame.contentWidth, height: maxSignatureTop - frame.safeArea.top - 24 - signatureGap - (uploaded ? 40 : 0) };
    const position = options.portraitPosition ?? getQuotePortraitPosition(config, options.format);
    const isDark = options.theme === 'dark';
    const organic = config.portraitType === 'standard' || config.portraitType === 'drawing' && isDark;
    const isSlide = isDark && !config.portraitType && normalizeQuotePortraitDarkPreset(config.darkPreset) === 'slide';
    const basis = isDark ? (isSlide ? getDarkSlideDimensions : getDarkPrintDimensions)(source.info.width, source.info.height) : source.info;
    let placement = getQuotePortraitPlacement(basis.width, basis.height, area, position);
    let mounted: { pixels: Buffer; width: number; height: number; photo?: PortraitArea; layoutBounds?: PortraitArea } | undefined;
    if (isDark) {
      const scale = Math.min(placement.width / basis.width, placement.height / basis.height);
      const width = Math.max(1, Math.round(source.info.width * scale)), height = Math.max(1, Math.round(source.info.height * scale));
      mounted = isSlide ? await prepareDarkPortraitSlide(source.data, width, height)
        : await prepareDarkPortraitPrint(source.data, width, height, organic);
      placement = { width: mounted.width, height: mounted.height,
        left: Math.round(area.left + (area.width - mounted.width) / 2 + area.width * position.imageOffsetX / 100),
        top: Math.round(area.top + (area.height - mounted.height) / 2 + area.height * position.imageOffsetY / 100) };
    }
    // Clip only user pan/zoom overflow; never cover the signature or Story's safe margins.
    const left = Math.max(area.left, placement.left), top = Math.max(area.top, placement.top);
    const width = Math.min(area.left + area.width, placement.left + placement.width) - left;
    const height = Math.min(area.top + area.height, placement.top + placement.height) - top;
    let paper = createPaperPixels(frame.width, frame.height, options.theme);
    let portraitInk: ShareLayoutBox | undefined;
    let photograph: PortraitArea | undefined;
    if (width > 0 && height > 0) {
      const resized = mounted?.pixels ?? (organic ? await prepareOrganicPortraitImage(source.data, placement.width, placement.height)
        : await sharp(source.data).resize(placement.width, placement.height, { fit: 'fill' }).ensureAlpha().raw().toBuffer());
      const portraitPixels = isDark || organic ? resized : preparePortraitInk(resized, placement.width, placement.height);
      const portrait = await sharp(portraitPixels, { raw: { width: placement.width, height: placement.height, channels: 4 } })
        .extract({ left: left - placement.left, top: top - placement.top, width, height }).raw().toBuffer();
      if (isDark || organic) {
        paper = blendDarkPortraitPixels(paper, portrait, frame.width, width, height, left, top);
      } else paper = blendQuotePortraitPixels(paper, portrait, frame.width, width, height, left, top, 'light', normalizeQuotePortraitBlendMode(config.blendMode));
      const ink = isDark || organic ? getDarkPortraitBounds(portrait, width, height) : getPortraitInkBounds(portrait, width, height);
      if (ink) portraitInk = { name: 'portrait-ink', ...ink, left: left + ink.left, top: top + ink.top };
      if (mounted?.photo) {
        const photo = mounted.photo;
        const photoLeft = Math.max(area.left, placement.left + photo.left), photoTop = Math.max(area.top, placement.top + photo.top);
        const photoRight = Math.min(area.left + area.width, placement.left + photo.left + photo.width);
        const photoBottom = Math.min(area.top + area.height, placement.top + photo.top + photo.height);
        if (photoRight > photoLeft && photoBottom > photoTop) photograph = {
          left: photoLeft, top: photoTop, width: photoRight - photoLeft, height: photoBottom - photoTop,
        };
      }
    }
    const anchor = mounted?.layoutBounds ? {
      left: Math.max(area.left, placement.left + mounted.layoutBounds.left),
      top: Math.max(area.top, placement.top + mounted.layoutBounds.top),
      right: Math.min(area.left + area.width, placement.left + mounted.layoutBounds.left + mounted.layoutBounds.width),
      bottom: Math.min(area.top + area.height, placement.top + mounted.layoutBounds.top + mounted.layoutBounds.height),
    } : undefined;
    const portraitBottom = anchor ? anchor.bottom : portraitInk ? portraitInk.top + portraitInk.height
      : Math.max(area.top, Math.min(area.top + area.height, placement.top + placement.height));
    // Follow visible ink in Light, original photo/alpha in Dark, with the same gap.
    const gap = uploaded ? Math.max(12, signatureGap + uploaded.position.imageOffsetY * 0.8) : signatureGap;
    const signatureTop = Math.min(maxSignatureTop, portraitBottom + gap);
    const boxes: ShareLayoutBox[] = [{ name: 'portrait-area', ...area }, ...(portraitInk ? [portraitInk] : []),
      ...(anchor && anchor.right > anchor.left && anchor.bottom > anchor.top ? [{ name: 'portrait-anchor', left: anchor.left,
        top: anchor.top, width: anchor.right - anchor.left, height: anchor.bottom - anchor.top }] : []),
      ...(isDark && !isSlide && portraitInk ? [{ ...portraitInk, name: 'portrait-print' }] : []),
      ...(photograph ? [{ ...photograph, name: 'portrait-photo' }] : []),
      ...(isSlide && portraitInk ? [{ ...portraitInk, name: 'portrait-slide' }] : [])];
    if (uploaded) {
      const signatureLeft = Math.round(Math.max(area.left, Math.min(area.left + area.width - uploaded.width,
        area.left + (area.width - uploaded.width) / 2 + area.width * uploaded.position.imageOffsetX / 100)));
      const signatureY = Math.round(signatureTop);
      paper = blendQuotePortraitPixels(paper, uploaded.pixels, frame.width, uploaded.width, uploaded.height, signatureLeft, signatureY, options.theme);
      boxes.push({ name: 'portrait-signature', left: signatureLeft, top: signatureY, width: uploaded.width, height: uploaded.height },
        { name: 'uploaded-signature', left: signatureLeft, top: signatureY, width: uploaded.width, height: uploaded.height });
    }
    const document = h('div', { 'data-share-box': 'page', style: { display: 'flex', width: frame.width, height: frame.height } },
      uploaded ? null : h('div', { style: { display: 'flex', position: 'absolute', left: frame.inset, top: signatureTop } },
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
