import assert from 'node:assert/strict';
import test from 'node:test';
import { instagramQuoteExcerpt } from '../lib/social/instagram-carousel.ts';

test('quote excerpt preserves short saved quotes and never adds attribution or source', () => {
  assert.equal(instagramQuoteExcerpt('  Una frase reale della giornata.  '), 'Una frase reale della giornata.');
  assert.equal(instagramQuoteExcerpt(undefined), '');
  assert.equal(instagramQuoteExcerpt(''), '');
});

test('long quotes stop at a complete sentence or a complete word within the limit', () => {
  const sentence = 'Una prima frase completa che merita di restare intera.';
  const text = `${sentence} ${'Un seguito molto lungo senza punti '.repeat(12)}`;
  assert.equal(instagramQuoteExcerpt(text, 80), sentence);
  const continuous = 'Le parole della citazione originale restano quelle salvate nella giornata senza una riscrittura o una nuova frase inventata.';
  const excerpt = instagramQuoteExcerpt(continuous, 60);
  assert.ok(excerpt.length <= 60);
  assert.ok(excerpt.endsWith('…'));
  assert.ok(continuous.startsWith(excerpt.slice(0, -1)));
  assert.equal(continuous[excerpt.length - 1], ' ');
  assert.equal(instagramQuoteExcerpt('x'.repeat(300)), '…');
});
