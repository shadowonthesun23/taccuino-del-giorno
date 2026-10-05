import { wordBlockGap } from './word.ts';
import { ShareLayoutError, type WordShareBlock, type WordShareSection } from './types.ts';

type Fragment = Pick<WordShareBlock, 'section' | 'text' | 'showLabel'>;
type Measure = (fragment: Fragment) => Promise<number>;
type Atom = { text: string; boundary: 'sentence' | 'word' };
type Paragraph = { id: string; section: WordShareSection; paragraph: number; text: string; raw: string; ending: string };

function joinAtoms(atoms: Atom[], start: number, end: number): string {
  let text = '';
  for (let index = start; index < end; index += 1) text += atoms[index].text;
  return text;
}

async function fittingPrefix(atoms: Atom[], start: number, available: number, measure: (text: string) => Promise<number>) {
  let best = start, low = start + 1, high = atoms.length;
  while (low <= high) {
    const end = Math.floor((low + high) / 2);
    if (await measure(joinAtoms(atoms, start, end)) <= available) { best = end; low = end + 1; }
    else high = end - 1;
  }
  for (let end = best; end > start; end -= 1) if (atoms[end - 1].boundary === 'sentence') return end;
  return best;
}

/** Keep sections, then paragraphs, then sentences intact; word cuts are the last resort. */
export async function paginateWordSections(
  sections: { section: WordShareSection; text: string }[], capacity: number, measure: Measure,
): Promise<{ blocks: WordShareBlock[]; contentHeight: number }[]> {
  if (!Number.isFinite(capacity) || capacity <= 0) throw new ShareLayoutError('Spazio Parola non valido.');
  const pages: { blocks: WordShareBlock[]; contentHeight: number }[] = [];
  let current: WordShareBlock[] = [], height = 0;
  const finish = () => {
    if (current.length) pages.push({ blocks: current, contentHeight: height });
    current = []; height = 0;
  };
  const showLabel = (section: WordShareSection) => section !== 'definition' && current.at(-1)?.section !== section;
  const append = (block: WordShareBlock) => {
    height += wordBlockGap(current.at(-1), block) + block.height;
    current.push(block);
  };
  const whole = async (paragraph: Paragraph, label: boolean): Promise<WordShareBlock> => ({
    ...paragraph, showLabel: label, height: await measure({ ...paragraph, showLabel: label }),
    continued: false, breakAfter: 'paragraph',
  });
  for (const section of sections) {
    const paragraphs: Paragraph[] = Array.from(section.text.matchAll(/([^\r\n]*)(\r\n|\n|\r|$)/gu))
      .filter(match => match[0]).map((match, paragraph) => ({
        id: `word-${section.section}-${paragraph}`, section: section.section, paragraph,
        text: match[1], ending: match[2], raw: match[0],
      }));
    const full = await Promise.all(paragraphs.map((paragraph, index) => whole(paragraph, index === 0 && section.section !== 'definition')));
    const fullHeight = full.reduce((total, block, index) => total + wordBlockGap(full[index - 1], block) + block.height, 0);
    if (fullHeight <= capacity) {
      if (height + wordBlockGap(current.at(-1), section) + fullHeight > capacity) finish();
      full.forEach(append);
      continue;
    }
    for (const paragraph of paragraphs) {
      const block = await whole(paragraph, showLabel(paragraph.section));
      if (height + wordBlockGap(current.at(-1), block) + block.height <= capacity) { append(block); continue; }
      const fresh = await whole(paragraph, paragraph.section !== 'definition');
      if (fresh.height <= capacity) { finish(); append(fresh); continue; }
      const atoms: Atom[] = Array.from(new Intl.Segmenter('it', { granularity: 'sentence' }).segment(paragraph.text),
        ({ segment }) => ({ text: segment, boundary: 'sentence' }));
      let start = 0, part = 0;
      while (start < atoms.length) {
        const label = showLabel(paragraph.section);
        const available = capacity - height - wordBlockGap(current.at(-1), paragraph);
        const measureText = (text: string) => measure({ section: paragraph.section, text, showLabel: label });
        const end = await fittingPrefix(atoms, start, available, measureText);
        if (end === start) {
          if (current.length) { finish(); continue; }
          const words = Array.from(atoms[start].text.matchAll(/\S+\s*|\s+/gu), match => match[0]);
          if (atoms[start].boundary !== 'sentence' || words.length <= 1) {
            throw new ShareLayoutError('Una parola supera lo spazio leggibile del template. Nessun testo è stato troncato.');
          }
          atoms.splice(start, 1, ...words.map((text, index) => ({
            text, boundary: index === words.length - 1 ? 'sentence' as const : 'word' as const,
          })));
          continue;
        }
        const text = joinAtoms(atoms, start, end), last = end === atoms.length;
        append({
          ...paragraph, id: `${paragraph.id}-part-${part}`, text, raw: text + (last ? paragraph.ending : ''),
          showLabel: label, height: await measureText(text), continued: part > 0,
          breakAfter: last ? 'paragraph' : atoms[end - 1].boundary,
        });
        start = end; part += 1;
        if (!last) finish();
      }
    }
  }
  finish();
  return pages;
}
