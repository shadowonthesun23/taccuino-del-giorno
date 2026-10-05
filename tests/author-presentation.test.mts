import assert from 'node:assert/strict';
import test from 'node:test';
import { getAuthorAnniversaryContext, getAuthorAnniversarySentence, getAuthorShortPresentation } from '../lib/author-presentation.ts';
import type { AuthorBiographicalMetadata } from '../lib/author-metadata.ts';
import { diderotAuthor } from './fixtures/diderot-author.ts';

const unknown: AuthorBiographicalMetadata = { birthDate: null, deathDate: null, gender: 'unknown' };
const description = 'Scrittore e giornalista cileno. Una biografia estesa segue qui.';

test('Jennifer Egan presents her complete qualification before the saved anniversary', () => {
  const biography = 'Nata in questo giorno nel 1962, Jennifer Egan è una scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale.';
  assert.equal(getAuthorShortPresentation(biography, { authorName: 'Jennifer Egan', date: '2026-10-05' }),
    'Scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale. Nata in questo giorno nel 1962.');
  assert.equal(getAuthorShortPresentation(biography, { authorName: 'Jennifer Egan' }),
    'Scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale.');
});

test('a masculine present identification keeps qualification and anniversary as separate sentences', () => {
  const biography = 'Nato in questo giorno nel 1900, Nome Cognome è uno scrittore italiano noto per i suoi racconti.';
  assert.equal(getAuthorShortPresentation(biography, { authorName: 'Nome Cognome', date: '2026-10-05' }),
    'Scrittore italiano noto per i suoi racconti. Nato in questo giorno nel 1900.');
});

for (const [gender, kind, word] of [
  ['male', 'birth', 'Nato'], ['female', 'birth', 'Nata'],
  ['male', 'death', 'Scomparso'], ['female', 'death', 'Scomparsa'],
] as const) test(`presentation uses ${word} only for the selected anniversary`, () => {
  const metadata = { ...unknown, gender, [kind === 'birth' ? 'birthDate' : 'deathDate']: '1900-10-05' };
  assert.equal(getAuthorShortPresentation(description, { date: '2026-10-05', metadata }),
    `Scrittore e giornalista cileno. ${word} in questo giorno nel 1900.`);
  assert.equal(getAuthorShortPresentation(description, { date: '2026-10-06', metadata }), 'Scrittore e giornalista cileno.');
});

test('unknown gender uses the existing neutral anniversary wording, never the name', () => {
  const metadata = { ...unknown, birthDate: '1900-10-05' };
  for (const authorName of ['Maria', 'Mario']) {
    const result = getAuthorShortPresentation(description, { authorName, date: '2026-10-05', metadata });
    assert.equal(result, 'Scrittore e giornalista cileno. Nell’anniversario della nascita (1900).');
    assert.doesNotMatch(result, /\bNat[oa]\b/u);
  }
  assert.equal(getAuthorAnniversarySentence(getAuthorAnniversaryContext('2026-10-05', { ...unknown, deathDate: '1900-10-05' }, description)),
    'Nell’anniversario della scomparsa (1900).');
});

test('unknown gender reuses only matching saved anniversary wording', () => {
  const saved = 'Nata in questo giorno nel 1900, è stata una scrittrice italiana.';
  const metadata = { ...unknown, birthDate: '1900-10-05' };
  assert.equal(getAuthorShortPresentation(saved, { date: '2026-10-05', metadata }),
    'Scrittrice italiana. Nata in questo giorno nel 1900.');
  assert.equal(getAuthorAnniversaryContext('2026-10-05', { ...metadata, birthDate: '1901-10-05' }, saved)?.word, null);
  assert.equal(getAuthorAnniversaryContext('2026-10-05', { ...unknown, deathDate: '1900-10-05' }, saved)?.word, null);
});

test('explicit saved deictic wording is a safe fallback when metadata is absent', () => {
  assert.deepEqual(getAuthorAnniversaryContext('2026-10-05', undefined, 'Scelta editoriale: Nata in questo giorno nel 1900, autrice.'),
    { kind: 'birth', year: '1900', word: 'nata' });
  for (const phrase of ['questa data', 'questo giorno']) {
    assert.deepEqual(getAuthorAnniversaryContext('2026-10-05', unknown, `Scomparsa in ${phrase} nel 1936, autrice.`),
      { kind: 'death', year: '1936', word: 'scomparsa' });
  }
});

test('saved wording cannot override conflicting complete life dates', () => {
  const saved = 'Nata in questo giorno nel 1900, autrice.';
  assert.equal(getAuthorAnniversaryContext('2026-10-05', { ...unknown, birthDate: '1900-10-06' }, saved), null);
  assert.equal(getAuthorAnniversaryContext('2026-10-05', { ...unknown, birthDate: '1901' }, saved), null);
});

test('insufficient metadata leaves only the saved qualification', () => {
  assert.equal(getAuthorShortPresentation(description), 'Scrittore e giornalista cileno.');
  assert.equal(getAuthorShortPresentation(description, { date: '2026-10-05', metadata: { ...unknown, birthDate: '1900' } }),
    'Scrittore e giornalista cileno.');
  assert.equal(getAuthorAnniversaryContext('2026-10-05', unknown, 'Nacque il 5 ottobre 1900.'), null);
});

test('invalid or absent selected dates cannot fabricate an anniversary', () => {
  for (const date of [undefined, '', '2026-02-31', '2026-13-05', '2026-1-5']) {
    assert.equal(getAuthorAnniversaryContext(date, diderotAuthor.metadata, diderotAuthor.description), null);
  }
});

test('Diderot uses the exact saved qualification and verified 5 October 1713 anniversary', () => {
  const { description, name: authorName, date, metadata } = diderotAuthor;
  assert.equal(getAuthorShortPresentation(description, { authorName, date, metadata }),
    'Filosofo, scrittore, enciclopedista e critico d’arte francese. Nato in questo giorno nel 1713.');
  assert.equal(getAuthorAnniversarySentence(getAuthorAnniversaryContext(date, metadata, description)), 'Nato in questo giorno nel 1713.');
  assert.equal(getAuthorShortPresentation(description, { authorName, date }), 'Filosofo, scrittore, enciclopedista e critico d’arte francese.');
});

test('unrecognized long prose leaves the complete anniversary alone', () => {
  const biography = `${'Un percorso personale ampio e documentato attraverso molti luoghi e incontri '.repeat(8)}.`;
  const result = getAuthorShortPresentation(biography, { date: '2026-10-05', metadata: diderotAuthor.metadata });
  assert.equal(result, 'Nato in questo giorno nel 1713.');
});

test('the Finnish writer presentation contains two separate complete sentences', () => {
  const biography = 'Uno scrittore finlandese, insignito del Premio Nobel per la letteratura nel 1939 per la sua produzione narrativa...';
  const result = getAuthorShortPresentation(biography, { date: '2026-10-05', metadata: { ...unknown, birthDate: '1888-10-05', gender: 'male' } });
  assert.equal(result, 'Scrittore finlandese. Nato in questo giorno nel 1888.');
});

test('all generated presentation sentences close without ellipses or suspended functional words', () => {
  const biographies = [
    diderotAuthor.description,
    'Nata in questo giorno nel 1962, Jennifer Egan è una scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale.',
    'Nato in questo giorno nel 1900, Nome Cognome è uno scrittore italiano noto per i suoi racconti.',
    ...['per', 'di', 'che', 'con', 'nel', 'della', 'e'].map(word => `Nome Cognome è uno scrittore italiano ${word}…`),
    'Uno scrittore finlandese, insignito del Premio Nobel per la letteratura nel 1939 per la sua…',
    'Filosofo e scrittore francese, tra i maggiori esponenti…',
    'Nome Cognome fu un poeta e narratore italiano. Altri dettagli.',
    'Poetessa e scrittrice italiana',
    'Una vicenda personale iniziata con…',
    ...['per', 'di', 'che', 'con', 'nel', 'della', 'e'].map(word => `Uno scrittore finlandese ${word}…`),
    '',
  ];
  for (const biography of biographies) for (const metadata of [undefined, unknown, diderotAuthor.metadata]) {
    const result = getAuthorShortPresentation(biography, { authorName: 'Nome Cognome', date: '2026-10-05', metadata });
    assert.doesNotMatch(result, /…|\.{2}/u);
    for (const sentence of result.match(/[^.!?]+[.!?]/gu) || []) {
      assert.doesNotMatch(sentence, /\b(?:per|di|che|con|nel|della|e)[.!?]*$/iu);
    }
    assert.ok(!result || /[.!?]$/u.test(result));
  }
});

test('description and anniversary helpers are pure and never access the network', () => {
  const before = JSON.stringify(diderotAuthor);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('Presentation must not fetch'); };
  try {
    getAuthorShortPresentation(diderotAuthor.description, { authorName: diderotAuthor.name, date: diderotAuthor.date, metadata: diderotAuthor.metadata });
    assert.equal(JSON.stringify(diderotAuthor), before);
  } finally { globalThis.fetch = originalFetch; }
});

test('anniversary copy follows the six existing UI languages without translating saved prose', () => {
  const context = { kind: 'birth' as const, year: '1713', word: 'nato' as const };
  for (const [language, expected] of [
    ['IT', 'Nato in questo giorno nel 1713.'], ['EN', 'Born on this day in 1713.'],
    ['FR', 'Né en ce jour en 1713.'], ['DE', 'An diesem Tag im Jahr 1713 geboren.'],
    ['ES', 'Nacido en este día en 1713.'], ['PT', 'Nascido neste dia em 1713.'],
  ] as const) assert.equal(getAuthorAnniversarySentence(context, language), expected);
  assert.equal(getAuthorAnniversarySentence(null), '');
});
