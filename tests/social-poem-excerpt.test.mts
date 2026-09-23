import assert from 'node:assert/strict';
import test from 'node:test';
import { getSocialPoemExcerpt } from '../app/lib/socialPoemExcerpt.ts';

test('preserves every verse in the poem text, including an unpunctuated first verse', () => {
  const poem = 'È l’amor mio che in ogni sentimento\nVive e ti cerca in ogni bella cosa\nE ti cinge d’eterno abbracciamento.';

  assert.equal(getSocialPoemExcerpt(poem), poem);
});
