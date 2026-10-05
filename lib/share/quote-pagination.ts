import { quoteBlockGap } from './quote.ts';
import { ShareLayoutError, type QuoteParagraph, type QuoteShareBlock } from './types.ts';

type Atom = { text: string; boundary: 'sentence' | 'word' };
type Measure = (text: string) => Promise<number>;
export interface QuoteTextPage { blocks: QuoteShareBlock[]; quoteHeight: number; quoteCapacity: number }

async function fittingPrefix(atoms: Atom[], start: number, available: number, measure: Measure): Promise<number> {
  let best = start, low = start + 1, high = atoms.length;
  while (low <= high) {
    const end = Math.floor((low + high) / 2);
    if (await measure(atoms.slice(start, end).map(atom => atom.text).join('')) <= available) {
      best = end; low = end + 1;
    } else high = end - 1;
  }
  for (let end = best; end > start; end -= 1) if (atoms[end - 1].boundary === 'sentence') return end;
  return best;
}

/** The first image reserves the bio; later images use their larger measured capacity. */
export async function paginateQuoteParagraphs(
  paragraphs: QuoteParagraph[], capacityForPage: (index: number) => number, measure: Measure,
): Promise<QuoteTextPage[]> {
  const pages: QuoteTextPage[] = [];
  let current: QuoteShareBlock[] = [], height = 0;
  const capacity = () => capacityForPage(pages.length + 1);
  const finish = () => {
    if (current.length) pages.push({ blocks: current, quoteHeight: height, quoteCapacity: capacity() });
    current = []; height = 0;
  };
  const append = (block: QuoteShareBlock) => {
    height += quoteBlockGap(current.at(-1), block) + block.height;
    current.push(block);
  };
  for (const paragraph of paragraphs) {
    const fullHeight = await measure(paragraph.text);
    if (fullHeight <= capacity()) {
      if (height + quoteBlockGap(current.at(-1), paragraph) + fullHeight > capacity()) finish();
      append({ ...paragraph, height: fullHeight, continued: false, breakAfter: 'paragraph' });
      continue;
    }
    if (current.length && fullHeight <= capacityForPage(pages.length + 2)) {
      finish();
      append({ ...paragraph, height: fullHeight, continued: false, breakAfter: 'paragraph' });
      continue;
    }
    const atoms: Atom[] = Array.from(new Intl.Segmenter('it', { granularity: 'sentence' }).segment(paragraph.text),
      ({ segment }) => ({ text: segment, boundary: 'sentence' }));
    let start = 0, part = 0;
    while (start < atoms.length) {
      const available = capacity() - height - quoteBlockGap(current.at(-1), atoms[start]);
      const end = await fittingPrefix(atoms, start, available, measure);
      if (end === start) {
        if (current.length) { finish(); continue; }
        // Only a sentence that cannot fit a whole current page permits word cuts.
        const words = Array.from(atoms[start].text.matchAll(/\S+\s*|\s+/gu), match => match[0]);
        if (atoms[start].boundary !== 'sentence' || words.length <= 1) {
          throw new ShareLayoutError('Una parola della citazione supera lo spazio leggibile previsto. Nessun testo è stato troncato.');
        }
        atoms.splice(start, 1, ...words.map((text, index) => ({
          text, boundary: index === words.length - 1 ? 'sentence' as const : 'word' as const,
        })));
        continue;
      }
      const text = atoms.slice(start, end).map(atom => atom.text).join('');
      const last = end === atoms.length;
      append({
        id: `${paragraph.id}-part-${part}`, paragraph: paragraph.paragraph, text,
        raw: text + (last ? paragraph.ending : ''), height: await measure(text),
        continued: part > 0, breakAfter: last ? 'paragraph' : atoms[end - 1].boundary,
      });
      start = end; part += 1;
      if (!last) finish();
    }
  }
  finish();
  return pages;
}
