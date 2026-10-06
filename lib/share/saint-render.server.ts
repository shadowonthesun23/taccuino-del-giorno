import { SaintShareCredit, SaintShareDocument, SaintShareFooter, SaintShareFragment, SaintShareHeader } from '../../components/share/SaintShareDocument.ts';
import { loadShareAssets, type ShareAssets } from './assets.server.ts';
import { getBibleParagraphs } from './bible.ts';
import { getShareFrame, getShareSeal, measureShareDocument, measureShareNodes, renderSharePages } from './renderer.server.ts';
import { paintSaintArtwork, prepareSaintArtwork } from './saint-image.server.ts';
import { SAINT_SPACE, SAINT_TYPE } from './saint.ts';
import { ShareLayoutError, type SaintShareBlock, type SaintShareLayout, type SaintSharePage, type SaintSharePayload, type ShareRenderOptions } from './types.ts';

type Fragment = Pick<SaintShareBlock, 'saint' | 'text' | 'showHeading'>;

/** The same fragments and widths are measured and painted. Paragraphs/sentences precede word cuts. */
async function paginateSaints(payload: SaintSharePayload, dimensions: (page: number) => { width: number; capacity: number }, measure: (block: Fragment, width: number) => Promise<number>) {
  const pages: SaintSharePage[] = [];
  let current: SaintShareBlock[] = [], height = 0;
  const size = () => dimensions(pages.length + 1);
  const heading = (saint: number) => saint > 0 && current.at(-1)?.saint !== saint;
  const gap = (saint: number) => !current.length ? 0 : current.at(-1)?.saint === saint ? SAINT_SPACE.paragraph : SAINT_SPACE.section;
  const finish = () => {
    if (current.length) pages.push({ index: pages.length + 1, total: 0, blocks: current, contentHeight: height,
      textWidth: size().width, textCapacity: size().capacity, showArtwork: false });
    if (pages.length > 24) throw new ShareLayoutError('Il contenuto supera 24 immagini. Il testo integrale resta disponibile.');
    current = []; height = 0;
  };
  const append = (block: SaintShareBlock) => { height += gap(block.saint) + block.height; current.push(block); };
  for (const [saint, entry] of payload.saints.entries()) {
    const paragraphs = getBibleParagraphs(entry.biography);
    // Missing biographies are legitimate: keep the name/role, without invented text.
    if (!paragraphs.length) paragraphs.push({ id: 'empty', paragraph: 0, text: '', raw: '', ending: '' });
    for (const paragraph of paragraphs) {
      const id = `saint-${saint}-${paragraph.paragraph}`;
      const fragment = (text: string): Fragment => ({ saint, text, showHeading: heading(saint) });
      let blockHeight = await measure(fragment(paragraph.text), size().width);
      if (height + gap(saint) + blockHeight > size().capacity && current.length) {
        const next = dimensions(pages.length + 2);
        if (await measure({ saint, text: paragraph.text, showHeading: saint > 0 }, next.width) <= next.capacity) {
          finish(); blockHeight = await measure(fragment(paragraph.text), size().width);
        }
      }
      if (height + gap(saint) + blockHeight <= size().capacity) {
        append({ id, ...fragment(paragraph.text), raw: paragraph.raw, height: blockHeight });
        continue;
      }
      const atoms = Array.from(new Intl.Segmenter('it', { granularity: 'sentence' }).segment(paragraph.text), ({ segment }) => segment);
      if (!atoms.length) throw new ShareLayoutError('Il nome del santo supera lo spazio disponibile. Nessun contenuto è stato troncato.');
      let start = 0, part = 0;
      while (start < atoms.length) {
        const available = size().capacity - height - gap(saint);
        let end = start, low = start + 1, high = atoms.length;
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          if (await measure(fragment(atoms.slice(start, mid).join('')), size().width) <= available) { end = mid; low = mid + 1; }
          else high = mid - 1;
        }
        if (end === start) {
          if (current.length) { finish(); continue; }
          const words = Array.from(atoms[start].matchAll(/\S+\s*|\s+/gu), match => match[0]);
          if (words.length <= 1) throw new ShareLayoutError('Una parola supera lo spazio leggibile. Nessun contenuto è stato troncato.');
          atoms.splice(start, 1, ...words); continue;
        }
        const text = atoms.slice(start, end).join('');
        append({ id: `${id}-part-${part}`, ...fragment(text), raw: text + (end === atoms.length ? paragraph.ending : ''),
          height: await measure(fragment(text), size().width) });
        start = end; part++;
        if (start < atoms.length) finish();
      }
    }
  }
  finish();
  pages.forEach(page => { page.total = pages.length; });
  return pages;
}

export async function layoutSaintShare(payload: SaintSharePayload, options: ShareRenderOptions, providedAssets?: ShareAssets): Promise<SaintShareLayout> {
  if (!payload.saints.length || payload.saints.some(saint => !saint.name.trim())) throw new ShareLayoutError('È necessario il nome reale del santo.');
  const assets = providedAssets ?? await loadShareAssets();
  const canvas = getShareFrame(options);
  const frameFor = async (total: number) => {
    const { frame } = await measureShareDocument(canvas, assets, [
      SaintShareHeader(payload, canvas.contentWidth, options, 1, total),
      SaintShareFooter(payload, canvas.contentWidth, options, getShareSeal(assets, options)),
    ], SAINT_TYPE.biography * SAINT_TYPE.lineHeight);
    return { ...frame, footerHeight: frame.footerHeight + 1, footerTop: frame.footerTop - 1, bodyCapacity: frame.bodyCapacity - 1 };
  };
  let frame = await frameFor(1);
  const prepared = await prepareSaintArtwork(payload.artwork, options, canvas.contentWidth);
  let artwork: SaintShareLayout['artwork'];
  if (prepared) {
    let { width, height } = prepared;
    let creditHeight = 0;
    for (let iteration = 0; iteration < 6; iteration++) {
      creditHeight = payload.artwork?.credit ? (await measureShareNodes([
        SaintShareCredit(payload.artwork.credit, width, options),
      ], canvas.contentWidth, assets)).get('saint-artwork-credit') ?? 0 : 0;
      const reserve = (creditHeight ? creditHeight + 12 : 0)
        + (prepared.portrait ? 0 : SAINT_SPACE.imageGap + 2 * SAINT_TYPE.biography * SAINT_TYPE.lineHeight);
      const available = Math.floor(frame.bodyCapacity - reserve);
      if (height <= available) break;
      if (available < 160) throw new ShareLayoutError('Il credito iconografico supera lo spazio disponibile. Il testo integrale resta disponibile.');
      height = available;
      if (prepared.portrait) width = Math.min(width, Math.floor(height * prepared.width / prepared.height));
      if (width < 160) throw new ShareLayoutError('Titolo e credito occupano lo spazio dell’iconografia. Il testo integrale resta disponibile.');
    }
    // Adapt only the painting field. The biography font and original crop semantics stay intact.
    if (height < 160 || width < 160 || height + creditHeight + (creditHeight ? 12 : 0) > frame.bodyCapacity) {
      throw new ShareLayoutError('Titolo e credito non lasciano spazio leggibile all’iconografia. Il testo integrale resta disponibile.');
    }
    const dataUrl = await paintSaintArtwork(prepared.bytes, payload.artwork!, width, height, options.theme);
    artwork = { dataUrl, width, height, portrait: prepared.portrait, creditHeight };
  }
  const cache = new Map<string, number>();
  const measure = async (block: Fragment, width: number) => {
    const key = JSON.stringify({ block, width });
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const measured = await measureShareNodes([SaintShareFragment(payload, { ...block, id: 'saint-measure' }, width, options)], width, assets);
    const height = measured.get('saint-measure');
    if (height === undefined) throw new ShareLayoutError('Misura della biografia mancante.');
    cache.set(key, height); return height;
  };
  const dimensions = (page: number) => ({
    width: page === 1 && artwork?.portrait ? canvas.contentWidth - artwork.width - SAINT_SPACE.columnGap : canvas.contentWidth,
    capacity: frame.bodyCapacity - (page === 1 && artwork && !artwork.portrait
      ? artwork.height + artwork.creditHeight + (artwork.creditHeight ? 12 : 0) + SAINT_SPACE.imageGap : 0),
  });
  let pages = await paginateSaints(payload, dimensions, measure);
  if (pages.length > 1) { frame = await frameFor(2); pages = await paginateSaints(payload, dimensions, measure); }
  if (artwork) {
    pages[0].showArtwork = true;
    pages[0].contentHeight = artwork.portrait
      ? Math.max(pages[0].contentHeight, artwork.height + artwork.creditHeight + (artwork.creditHeight ? 12 : 0))
      : pages[0].contentHeight + artwork.height + artwork.creditHeight + (artwork.creditHeight ? 12 : 0) + SAINT_SPACE.imageGap;
  }
  return { ...frame, pages, ...(artwork ? { artwork } : {}) };
}

export async function renderSaintShare(payload: SaintSharePayload, options: ShareRenderOptions) {
  const assets = await loadShareAssets();
  const layout = await layoutSaintShare(payload, options, assets);
  return { layout, ...await renderSharePages(layout, (page, seal) => SaintShareDocument(payload, layout, page, seal), assets) };
}
