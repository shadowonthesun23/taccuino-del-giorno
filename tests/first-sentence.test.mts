import assert from 'node:assert/strict';
import test from 'node:test';
import { getFirstSentence } from '../lib/first-sentence.ts';
import { getShortQuoteBio } from '../lib/share/quote.ts';

test('shared sentence extraction preserves spaced and compact initials verbatim', () => {
  for (const name of ['Ursula K. Le Guin', 'J. R. R. Tolkien', 'C. S. Lewis', 'W. B. Yeats', 'J.R.R. Tolkien', 'Italo Calvino']) {
    const first = `Nata oggi nel 1929 a Berkeley, in California, ${name} ha lasciato opere memorabili.`;
    for (const separator of [' ', '\n', '\r\n']) {
      const text = `  ${first}${separator}Una seconda frase da escludere.`;
      assert.equal(getFirstSentence(text), first);
      assert.equal(getShortQuoteBio(text), first);
    }
  }
});

test('ordinary punctuation, original spacing, unpunctuated text and empty input remain intact', () => {
  for (const first of ['Italo Calvino scriveva.', 'Chi scriveva?', 'Leggiamo!', '«Una frase completa.»', 'Un testo  senza terminazione']) {
    const text = first.endsWith('terminazione') ? first : `${first} Seconda frase.`;
    assert.equal(getFirstSentence(text), first);
    assert.equal(getShortQuoteBio(text), first);
  }
  assert.equal(getFirstSentence(''), '');
  assert.equal(getFirstSentence('  \n '), '');
});
