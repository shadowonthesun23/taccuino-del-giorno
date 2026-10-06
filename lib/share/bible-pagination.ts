import { bibleBlockGap } from './bible.ts';
import { ShareLayoutError, type BibleParagraph, type BibleShareBlock, type BibleSharePage } from './types.ts';

type Atom = { text: string; boundary: 'sentence' | 'word' };
type Measure = (text: string) => Promise<number>;

/** Fit continuous text, not the sum of independently wrapped sentences. */
async function fittingPrefix(atoms: Atom[], start: number, available: number, measure: Measure): Promise<number> {
  let best = start;
  let low = start + 1;
  let high = atoms.length;
  while (low <= high) {
    const end = Math.floor((low + high) / 2);
    const text = atoms.slice(start, end).map(atom => atom.text).join('');
    if (await measure(text) <= available) { best = end; low = end + 1; }
    else high = end - 1;
  }
  // A complete sentence always wins over starting the next oversized sentence.
  for (let end = best; end > start; end -= 1) if (atoms[end - 1].boundary === 'sentence') return end;
  return best;
}

export async function paginateBibleParagraphs(paragraphs: BibleParagraph[], capacity: number, measure: Measure): Promise<BibleSharePage[]> {
  const pages: BibleSharePage[] = [];
  let current: BibleShareBlock[] = [];
  let height = 0;
  const finish = () => {
    if (current.length) pages.push({ index: pages.length + 1, total: 0, blocks: current, contentHeight: height });
    current = [];
    height = 0;
  };
  const append = (block: BibleShareBlock) => {
    height += bibleBlockGap(current.at(-1), block) + block.height;
    current.push(block);
  };

  for (const paragraph of paragraphs) {
    const fullHeight = await measure(paragraph.text);
    const gap = bibleBlockGap(current.at(-1), paragraph);
    if (fullHeight <= capacity) {
      if (height + gap + fullHeight > capacity) finish();
      append({ ...paragraph, height: fullHeight, continued: false, breakAfter: 'paragraph' });
      continue;
    }

    const atoms: Atom[] = [];
    const sentences = new Intl.Segmenter('it', { granularity: 'sentence' });
    for (const { segment } of sentences.segment(paragraph.text)) {
      if (await measure(segment) <= capacity) atoms.push({ text: segment, boundary: 'sentence' });
      else {
        // A sentence taller than an entire useful page is the only word fallback.
        // Each word and its whitespace remain intact, with no omitted characters.
        const words = Array.from(segment.matchAll(/\S+\s*|\s+/gu), match => match[0]);
        for (const [index, text] of words.entries()) atoms.push({ text, boundary: index === words.length - 1 ? 'sentence' : 'word' });
      }
    }
    let start = 0;
    let part = 0;
    while (start < atoms.length) {
      const available = capacity - height - bibleBlockGap(current.at(-1), { text: atoms[start].text, paragraph: paragraph.paragraph });
      const end = await fittingPrefix(atoms, start, available, measure);
      if (end === start) {
        if (current.length) { finish(); continue; }
        throw new ShareLayoutError('Una singola parola supera una pagina alla dimensione leggibile prevista. Nessun testo è stato troncato.');
      }
      const text = atoms.slice(start, end).map(atom => atom.text).join('');
      const isLast = end === atoms.length;
      append({
        id: `${paragraph.id}-part-${part}`, paragraph: paragraph.paragraph,
        text, raw: text + (isLast ? paragraph.ending : ''), height: await measure(text),
        continued: part > 0, breakAfter: isLast ? 'paragraph' : atoms[end - 1].boundary,
      });
      start = end;
      part += 1;
      if (!isLast) finish();
    }
  }
  finish();
  for (const page of pages) page.total = pages.length;
  return pages;
}
