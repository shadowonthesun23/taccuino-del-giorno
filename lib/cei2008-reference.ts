interface BibleBookRoute {
  testament: 'at' | 'nt';
  slug: string;
  name: string;
}

export interface ParsedCei2008Reference extends BibleBookRoute {
  chapter: number;
  verseStart: number;
  verseEnd: number;
}

const BOOKS = new Map<string, BibleBookRoute>();

function addBooks(testament: BibleBookRoute['testament'], entries: Array<[string, string, ...string[]]>) {
  for (const [slug, ...names] of entries) {
    const canonicalName = names[0] ?? slug;
    for (const name of [slug, ...names]) {
      BOOKS.set(normalizeBookName(name), { testament, slug, name: canonicalName });
    }
  }
}

addBooks('at', [
  ['Gen', 'Genesi'], ['Es', 'Esodo'], ['Lv', 'Levitico'], ['Nm', 'Numeri'], ['Dt', 'Deuteronomio'],
  ['Gs', 'Giosuè'], ['Gdc', 'Giudici'], ['Rt', 'Rut'], ['1Sam', '1 Samuele'], ['2Sam', '2 Samuele'],
  ['1Re', '1 Re'], ['2Re', '2 Re'], ['1Cr', '1 Cronache'], ['2Cr', '2 Cronache'], ['Esd', 'Esdra'],
  ['Ne', 'Neemia'], ['Tb', 'Tobia'], ['Gdt', 'Giuditta'], ['Est', 'Ester'], ['1Mac', '1 Maccabei'],
  ['2Mac', '2 Maccabei'], ['Gb', 'Giobbe'], ['Sal', 'Salmo', 'Salmi'], ['Pr', 'Proverbi'], ['Qo', 'Qoelet', 'Qoèlet'],
  ['Ct', 'Cantico dei Cantici'], ['Sap', 'Sapienza'], ['Sir', 'Siracide'], ['Is', 'Isaia'], ['Ger', 'Geremia'],
  ['Lam', 'Lamentazioni'], ['Bar', 'Baruc'], ['Ez', 'Ezechiele'], ['Dn', 'Daniele'], ['Os', 'Osea'],
  ['Gl', 'Gioele'], ['Am', 'Amos'], ['Abd', 'Abdia'], ['Gio', 'Giona'], ['Mi', 'Michea'],
  ['Na', 'Naum'], ['Ab', 'Abacuc'], ['Sof', 'Sofonia'], ['Ag', 'Aggeo'], ['Zc', 'Zaccaria'], ['Ml', 'Malachia'],
]);
addBooks('nt', [
  ['Mt', 'Matteo'], ['Mc', 'Marco'], ['Lc', 'Luca'], ['Gv', 'Giovanni'], ['At', 'Atti', 'Atti degli Apostoli'],
  ['Rm', 'Romani'], ['1Cor', '1 Corinzi'], ['2Cor', '2 Corinzi'], ['Gal', 'Galati'], ['Ef', 'Efesini'],
  ['Fil', 'Filippesi'], ['Col', 'Colossesi'], ['1Ts', '1 Tessalonicesi'], ['2Ts', '2 Tessalonicesi'],
  ['1Tm', '1 Timoteo'], ['2Tm', '2 Timoteo'], ['Tt', 'Tito'], ['Fm', 'Filemone'], ['Eb', 'Ebrei'],
  ['Gc', 'Giacomo'], ['1Pt', '1 Pietro'], ['2Pt', '2 Pietro'], ['1Gv', '1 Giovanni'], ['2Gv', '2 Giovanni'],
  ['3Gv', '3 Giovanni'], ['Gd', 'Giuda'], ['Ap', 'Apocalisse'],
]);

export function parseCei2008Reference(reference: string): ParsedCei2008Reference | null {
  const cleaned = reference
    .replace(/(?:\s*(?:[—–-]\s*|\s+)CEI(?:\s+2008)?|\s*\(\s*CEI(?:\s+2008)?\s*\))\s*$/iu, '')
    .trim();
  const match = cleaned.match(/^(.+?)\s+(\d+)\s*,\s*(\d+)[a-z]?(?:\s*[-–—]\s*(\d+)[a-z]?)?$/iu);
  if (!match) return null;
  const route = BOOKS.get(normalizeBookName(match[1]));
  if (!route) return null;
  const chapter = Number(match[2]);
  const verseStart = Number(match[3]);
  const verseEnd = Number(match[4] ?? match[3]);
  if (chapter < 1 || verseStart < 1 || verseEnd < verseStart) return null;
  return { ...route, chapter, verseStart, verseEnd };
}

function normalizeBookName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/[.\s]+/gu, '')
    .toLocaleLowerCase('it');
}
