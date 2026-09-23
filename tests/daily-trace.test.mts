import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../lib/server/daily-trace.ts', import.meta.url), 'utf8');

test('Gallica author queries include dc.creator without dropping the other fields', () => {
  assert.match(source, /if \(intent\.kind === 'author'\) fields\.push\('dc\.creator'\)/u);
  for (const field of ['dc.title', 'dc.subject', 'dc.description']) assert.match(source, new RegExp(`'${field}'`));
});

test('Gallica event queries keep the existing fields and do not use dc.creator', () => {
  assert.match(source, /const fields = \['dc\.title', 'dc\.subject', 'dc\.description'\]/u);
  assert.match(source, /if \(intent\.kind === 'author'\)/u);
});

test('event and author intents are both queried before the ten-candidate stop', async () => {
  assert.match(source, /attemptedMainIntents\.add\(intent\.kind\)/u);
  assert.match(source, /attemptedMainIntents\.has\('event'\).*attemptedMainIntents\.has\('author'\)/u);
  assert.match(source, /slice\(0, MAX_CANDIDATES\)/u);
  assert.match(source, /MAX_CANDIDATES = 10/u);
});

test('author fallback keeps full name, surname, surname plus event year, and bounded candidate deduplication', () => {
  assert.match(source, /buildAuthorFallbackPhrases/u);
  assert.match(source, /fullName: normalizeSearchPhrase\(author\)/u);
  assert.match(source, /surnameYear: surname \? `\$\{surname\} \$\{year \?\?/u);
  assert.match(source, /slice\(0, 3\)/u);
  assert.match(source, /Daily Trace author fallback: full-name=/u);
  assert.match(source, /function deduplicateCandidates/u);
  assert.match(source, /slice\(0, MAX_CANDIDATES\)/u);
});

test('Gallica errors remain fail-soft and Europeana remains not-configured', () => {
  assert.match(source, /gallica\.status === 'fulfilled'/u);
  assert.match(source, /providers\.gallica = 'failed'/u);
  assert.match(source, /'not-configured'/u);
});
