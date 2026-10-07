import { SaintShareDocument, SaintShareFooter, SaintShareFragment, SaintShareHeader, SaintShareName } from '../../components/share/SaintShareDocument.ts';
import { createElement as h } from 'react';
import satori from 'satori';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { paintSaintArtwork, prepareSaintArtwork } from './saint-image.server.ts';
import { fitClassicSaintShareTitle, paintClassicSaintArtwork } from './saint-classic.server.ts';
import { getDefaultShareCardStyle, resolveShareCardStyle } from './card-style.ts';
import { paperTearBoundary, type PaperRevealVeil } from './paper-reveal.server.ts';
import { resolveShareReveal } from './reveal.ts';
import { SAINT_TYPE, saintTypographyCandidates } from './saint.ts';
import { SHARE_FONTS } from './tokens.ts';
import { ShareLayoutError, type SaintShareBlock, type SaintShareLayout, type SaintSharePayload, type SaintShareTitle, type ShareLayoutFrame, type ShareRenderOptions, type SaintShareRenderOptions } from './types.ts';

export const SAINT_TITLE_PAPER_GAP = 24;
const SAINT_TITLE_INK_GUARD = 8;
interface SaintTitlePaperArea {
  width: number;
  height: number;
  left: number;
  top: number;
  topRange: number;
  veils: PaperRevealVeil[];
}

/** Reserve the tightest real paper edge throughout the prospective title band.
 * The envelope includes all later header/footer spacing candidates and font swashes. */
function saintTitlePaperWidth(paper: SaintTitlePaperArea, contentWidth: number, titleHeight: number) {
  const scale = paper.width / 1080;
  let right = paper.left + contentWidth + SAINT_TITLE_PAPER_GAP * scale;
  const top = Math.max(0, Math.floor(paper.top - SAINT_TITLE_INK_GUARD * scale));
  const bottom = Math.min(paper.height - 1, Math.ceil(paper.top + paper.topRange + titleHeight + SAINT_TITLE_INK_GUARD * scale));
  for (const veil of paper.veils) for (let y = top; y <= bottom; y++) {
    right = Math.min(right, paperTearBoundary(y + 0.5, paper.width, paper.height, veil));
  }
  return Math.floor(right - paper.left - SAINT_TITLE_PAPER_GAP * scale);
}

/** Measure words and their joins at the actual candidate size, retaining kerning. */
async function saintNameMetrics(name: string, size: number, assets: ShareAssets) {
  const words = name.trim().split(/\s+/u);
  const joins = words.slice(1).map((word, index) => `${words[index]} ${word}`);
  const samples = [...new Set([...words, ...joins])], widths = new Map<string, number>();
  await satori(h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: Math.max(1080, name.length * size * 8) } },
    ...samples.map(text => h('div', { 'data-name-metric': text, style: { display: 'flex', flexShrink: 0,
      fontFamily: SHARE_FONTS.display, fontSize: size, whiteSpace: 'pre' } }, text))), {
    width: Math.max(1080, name.length * size * 8), fonts: assets.fonts, embedFont: false,
    onNodeDetected: node => {
      const text = node.props['data-name-metric'];
      if (typeof text === 'string') widths.set(text, node.width);
    },
  });
  const spaces = joins.map((join, index) => widths.get(join)! - widths.get(words[index])! - widths.get(words[index + 1])!);
  const prefix = [0];
  words.forEach((word, index) => prefix.push(prefix[index] + widths.get(word)! + (spaces[index - 1] ?? 0)));
  return { words, spaces, prefix };
}

/** Examine every word partition into the requested number of lines. Among fits
 * at the largest font, prefer similar line lengths and keep prepositions with their phrase. */
function balancedSaintName(metrics: Awaited<ReturnType<typeof saintNameMetrics>>, lines: 1 | 2 | 3, limit: number) {
  const { words, prefix, spaces } = metrics;
  if (words.length < lines) return undefined;
  let best: number[] | undefined, bestScore = Infinity;
  const dangling = /^(?:a|al|alla|da|de|del|della|dei|delle|di|e|of|the|von)$/iu;
  const consider = (cuts: number[]) => {
    const ends = [...cuts, words.length];
    let start = 0;
    const widths = ends.map(end => {
      const width = prefix[end] - prefix[start] - (spaces[start - 1] ?? 0);
      start = end; return width;
    });
    if (widths.some(width => width > limit)) return;
    const mean = widths.reduce((sum, width) => sum + width, 0) / lines;
    const score = widths.reduce((sum, width) => sum + ((width - mean) / Math.max(1, mean)) ** 2, 0) / lines
      + cuts.filter(cut => dangling.test(words[cut - 1])).length * 0.12;
    if (score < bestScore - 1e-8) { bestScore = score; best = ends; }
  };
  if (lines === 1) consider([]);
  else for (let a = 1; a < words.length; a++) {
    if (lines === 2) consider([a]);
    else for (let b = a + 1; b < words.length; b++) consider([a, b]);
  }
  if (!best) return undefined;
  let start = 0;
  return best.map(end => { const text = words.slice(start, end).join(' '); start = end; return text; }).join('\n');
}

/** Prefer one line, then two with a moderate reduction. Three lines preserve
 * the signature's size instead of turning a long real identity into a tiny title. */
export async function fitSaintShareTitle(payload: SaintSharePayload, options: ShareRenderOptions, readingWidth: number, contentWidth: number, assets: ShareAssets, paper?: SaintTitlePaperArea): Promise<SaintShareTitle> {
  const standard = (payload.saints.length > 1 ? SAINT_TYPE.multipleName : SAINT_TYPE.name)[options.format];
  const cache = new Map<number, Awaited<ReturnType<typeof saintNameMetrics>>>();
  const maximumLines = Math.min(3, payload.saints[0].name.trim().split(/\s+/u).length) as 1 | 2 | 3;
  for (const lines of [1, 2, 3] as const) {
    if (lines > maximumLines) break;
    const minimum = lines === maximumLines ? 0 : standard - (lines === 1 ? (paper ? 6 : 10) : 8);
    const lineHeight = lines === 1 || !paper ? 1.4 : 1.12;
    let size: number = standard;
    while (size >= minimum && size > 0) {
      const width = paper ? saintTitlePaperWidth(paper, contentWidth, lines * size * lineHeight + 12) : readingWidth;
      let metrics = cache.get(size);
      if (!metrics) { metrics = await saintNameMetrics(payload.saints[0].name, size, assets); cache.set(size, metrics); }
      const text = balancedSaintName(metrics, lines, Math.max(0, width - 1));
      if (!text) { size = size > 2 ? size - 2 : size / 2; continue; }
      const title = { width, size, lineHeight, text, letterSpacing: 0, overArtwork: false };
      const measured = await measureShareNodes([SaintShareName(payload, readingWidth, options, title)], contentWidth, assets);
      const height = measured.get('saint-name');
      if (height === undefined) throw new ShareLayoutError('Misura del nome del Santo mancante.');
      return { ...title, lines, height, top: 0 };
    }
  }
  // Valid nonempty names always fit at a positive scale; there is no title-length rejection.
  throw new ShareLayoutError('Misura del nome del Santo non disponibile.');
}

/** One measured editorial page. The background consumes no text capacity. */
export async function layoutSaintShare(payload: SaintSharePayload, options: SaintShareRenderOptions, providedAssets?: ShareAssets): Promise<SaintShareLayout> {
  if (!payload.saints.length || payload.saints.some(saint => !saint.name.trim())) throw new ShareLayoutError('È necessario il nome reale del santo.');
  const assets = providedAssets ?? await loadShareAssets();
  const canvas = getShareFrame({ format: options.format, theme: options.theme,
    ...(options.imageFormat ? { imageFormat: options.imageFormat } : {}) });
  // Requests without a user style retain the approved Editor/material path verbatim.
  const cardStyle = options.cardStyle === undefined
    ? payload.shareStyles ? getDefaultShareCardStyle(payload) : 'material'
    : resolveShareCardStyle(payload, options.cardStyle);
  const prepared = cardStyle === 'base' ? undefined : await prepareSaintArtwork(payload.artwork);
  const illustratedSingle = !!prepared && payload.saints.length === 1;
  const readingWidth = illustratedSingle ? Math.round(canvas.contentWidth * 0.6) : canvas.contentWidth;
  const textWidth = readingWidth;
  const reveal = prepared && cardStyle === 'material' ? resolveShareReveal(payload.date, payload.shareReveal) : undefined;
  const verticalFull = reveal?.variant === 'vertical-full';
  const candidates = saintTypographyCandidates();
  let paper: SaintTitlePaperArea | undefined;
  if (prepared && cardStyle === 'material') {
    const standard = candidates[0];
    const heights = await measureShareNodes([
      SaintShareHeader(payload, readingWidth, options, 1, 1, standard),
      SaintShareFooter(payload, verticalFull ? textWidth : canvas.contentWidth, options, getShareSeal(assets, options), true, standard, verticalFull),
    ], canvas.contentWidth, assets);
    const gaps = candidates.map(candidate => candidate.headerInnerGap);
    const footerTop = canvas.height - canvas.safeArea.bottom - heights.get('footer')! - 1;
    const compactFooterTop = footerTop + (payload.artwork?.credit
      ? standard.creditGap - Math.min(...candidates.map(candidate => candidate.creditGap)) : 0);
    const veil = { readingRight: canvas.inset + textWidth + 16, footerTop,
      top: canvas.safeArea.top, date: payload.date, reveal: payload.shareReveal };
    paper = { width: canvas.width, height: canvas.height, left: canvas.inset,
      top: canvas.safeArea.top + heights.get('saint-eyebrow')! + Math.min(...gaps),
      topRange: Math.max(...gaps) - Math.min(...gaps), veils: [veil, { ...veil, footerTop: compactFooterTop }] };
  }
  let title = (prepared && cardStyle === 'classic'
    ? await fitClassicSaintShareTitle(payload, options, readingWidth, canvas.contentWidth, true, assets) : undefined)
    ?? await fitSaintShareTitle(payload, options, readingWidth, canvas.contentWidth, assets, paper);
  let typography = candidates[0];
  let frame: ShareLayoutFrame | undefined;
  let blocks: SaintShareBlock[] = [], contentHeight = 0;
  // Every candidate remeasures both the frame and the original, unabridged text.
  for (const candidate of candidates) {
    typography = candidate;
    const { frame: measured, heights: headerHeights } = await measureShareDocument(canvas, assets, [
      SaintShareHeader(payload, readingWidth, options, 1, 1, typography, title),
      SaintShareFooter(payload, verticalFull ? textWidth : canvas.contentWidth, options, getShareSeal(assets, options), !!prepared, typography, verticalFull),
    ], 0);
    frame = { ...measured, footerHeight: measured.footerHeight + 1,
      footerTop: measured.footerTop - 1, bodyCapacity: measured.bodyCapacity - 1 };
    title = { ...title, top: canvas.safeArea.top + headerHeights.get('saint-eyebrow')! + typography.headerInnerGap };
    const fragments = payload.saints.map((saint, index) => ({
      id: `saint-${index}`, saint: index, text: saint.biography, raw: saint.biography, showHeading: index > 0,
    }));
    const heights = await measureShareNodes(fragments.map(block =>
      SaintShareFragment(payload, block, textWidth, options, typography.biographySize, typography)), textWidth, assets);
    blocks = fragments.map(block => {
      const height = heights.get(block.id);
      if (height === undefined) throw new ShareLayoutError('Misura della biografia mancante.');
      return { ...block, height };
    });
    contentHeight = blocks.reduce((sum, block, index) => sum + block.height + (index ? typography.sectionGap : 0), 0);
    if (contentHeight <= frame.bodyCapacity) break;
  }
  if (!frame || contentHeight > frame.bodyCapacity) {
    // A finite canvas cannot contain unlimited input at a readable size. Retain
    // the invariant against clipping/overlap instead of shrinking below the floor.
    throw new ShareLayoutError('Le misure del contenuto superano il canvas anche al limite tipografico di 28 px. Nessun contenuto è stato troncato.');
  }

  let artwork: SaintShareLayout['artwork'];
  if (prepared) {
    const { width, height } = canvas;
    const paint = cardStyle === 'classic' ? paintClassicSaintArtwork : paintSaintArtwork;
    const dataUrl = await paint(prepared.bytes, payload.artwork!, width, height, options.theme,
      { readingRight: canvas.inset + textWidth + 16, footerTop: frame.footerTop, top: canvas.safeArea.top, date: payload.date, reveal: payload.shareReveal,
        ...(title.overArtwork ? { title: { left: canvas.inset + textWidth + 16, top: title.top,
          width: title.width - textWidth - 16, height: title.height } } : {}) });
    artwork = { dataUrl, top: 0, width, height };
  }
  return { ...frame, biographySize: typography.biographySize, typography, title, pages: [{ index: 1, total: 1, blocks, contentHeight,
    textWidth, textCapacity: frame.bodyCapacity, showArtwork: !!artwork }], ...(artwork ? { artwork, reveal } : {}) };
}

export async function renderSaintShare(payload: SaintSharePayload, options: SaintShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutSaintShare(payload, options, assets);
  return { layout, ...await renderSharePages(layout, (page, seal) => SaintShareDocument(payload, layout, page, seal), assets,
    layout.artwork ? Buffer.from(layout.artwork.dataUrl.split(',')[1], 'base64') : undefined) };
}
