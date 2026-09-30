import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeEditorialQuoteText } from '../lib/editorial-quote-text.ts';

test('removes only balanced outer quote marks and trims surrounding whitespace', () => {
  assert.equal(normalizeEditorialQuoteText('«testo»'), 'testo');
  assert.equal(normalizeEditorialQuoteText('“testo”'), 'testo');
  assert.equal(normalizeEditorialQuoteText('"testo"'), 'testo');
  assert.equal(normalizeEditorialQuoteText('  « testo »  '), 'testo');
  assert.equal(normalizeEditorialQuoteText('  testo senza virgolette  '), 'testo senza virgolette');
});

test('preserves internal quotation marks, punctuation and accents', () => {
  assert.equal(normalizeEditorialQuoteText('«Disse: “Non avere paura”.»'), 'Disse: “Non avere paura”.');
  assert.equal(normalizeEditorialQuoteText('«L’amore, “forse”, salva.»'), 'L’amore, “forse”, salva.');
  assert.equal(normalizeEditorialQuoteText('Una «frase» senza virgolette esterne.'), 'Una «frase» senza virgolette esterne.');
});

test('normalization is idempotent and the home drop cap uses normalized text', () => {
  const quote = '«Non puoi immaginare, figlia mia.»';
  const once = normalizeEditorialQuoteText(quote);
  assert.equal(normalizeEditorialQuoteText(once), once);

  const typography = readFileSync(new URL('../components/ui/Typography.tsx', import.meta.url), 'utf8');
  assert.match(typography, /const normalizedText = normalizeEditorialQuoteText\(text\)/);
  assert.match(typography, /<DecorativeInitialText\s+text=\{normalizedText\}/);
});
