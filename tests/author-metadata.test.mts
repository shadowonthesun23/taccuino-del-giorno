import assert from 'node:assert/strict';
import test from 'node:test';
import { getAuthorAnniversary, getAuthorMetadata, validateAuthorAnniversaryDescription } from '../lib/author-metadata.ts';

test('accepts only an exact birth or death day and month', () => {
  assert.deepEqual(
    getAuthorAnniversary('2026-09-06', {
      imageUrl: null,
      birthDate: '1842-03-18',
      deathDate: '1898-09-09',
      gender: 'unknown',
    }),
    null,
  );

  assert.deepEqual(
    getAuthorAnniversary('2026-09-06', {
      imageUrl: null,
      birthDate: '1925-09-06',
      deathDate: '2019-07-17',
      gender: 'male',
    }),
    { kind: 'birth', year: '1925' },
  );

  assert.deepEqual(
    getAuthorAnniversary('2026-09-06', {
      imageUrl: null,
      birthDate: '1839-01-16',
      deathDate: '1907-09-06',
      gender: 'female',
    }),
    { kind: 'death', year: '1907' },
  );
});

test('Wikidata P21 is normalized without guessing from the author name', async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const [id, expected] of [['Q6581097', 'male'], ['Q6581072', 'female'], ['Q123', 'unknown'], [null, 'unknown']] as const) {
      globalThis.fetch = async (input) => new Response(JSON.stringify(String(input).includes('wikidata.org')
        ? { entities: { Q1: { claims: { P569: [{ mainsnak: { datavalue: { value: { time: '+1871-09-27T00:00:00Z' } } } }], ...(id ? { P21: [{ mainsnak: { datavalue: { value: { id } } } }] } : {}) } } } }
        : { wikibase_item: 'Q1' }), { status: 200 });
      const metadata = await getAuthorMetadata('Grazia Deledda');
      assert.equal(metadata.gender, expected);
      assert.equal(metadata.birthDate, '1871-09-27');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('metadata reuses the resolved QID, Wikipedia title and multilingual Wikidata aliases', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async input => Response.json(String(input).includes('wikidata.org') ? {
      entities: { Q1: { labels: { en: { value: 'Alfred Tennyson' } }, aliases: {
        it: [{ value: 'Alfred, Lord Tennyson' }], en: [{ value: 'A. Tennyson' }],
      } } },
    } : { wikibase_item: 'Q1', title: 'Alfred_Tennyson' });
    const metadata = await getAuthorMetadata('Alfred Tennyson');
    assert.equal(metadata.wikidataId, 'Q1');
    assert.deepEqual(metadata.aliases, ['Alfred Tennyson', 'Alfred, Lord Tennyson', 'A. Tennyson']);
  } finally { globalThis.fetch = originalFetch; }
});

test('anniversary description validates event, year and known grammatical gender', () => {
  const birth = { kind: 'birth' as const, year: '1871' };
  const death = { kind: 'death' as const, year: '1936' };
  assert.deepEqual(validateAuthorAnniversaryDescription('Nato in questo giorno nel 1871, scrittore.', birth, 'male'), []);
  assert.deepEqual(validateAuthorAnniversaryDescription('Nata in questo giorno nel 1871, scrittrice.', birth, 'female'), []);
  assert.deepEqual(validateAuthorAnniversaryDescription('Scomparso in questa data nel 1936, poeta.', death, 'male'), []);
  assert.deepEqual(validateAuthorAnniversaryDescription('Scomparsa in questa data nel 1936, poetessa.', death, 'female'), []);
  assert.deepEqual(validateAuthorAnniversaryDescription('Nata in questo giorno nel 1871, autrice.', birth, 'unknown'), []);
  assert.deepEqual(validateAuthorAnniversaryDescription('Nato in questo giorno nel 1871, autore.', birth, 'unknown'), []);
  assert.equal(validateAuthorAnniversaryDescription('Nato in questo giorno nel 1871, autrice.', birth, 'female').length, 1);
  assert.equal(validateAuthorAnniversaryDescription('Scomparsa in questa data nel 1936, poeta.', death, 'male').length, 1);
  assert.equal(validateAuthorAnniversaryDescription('Nata in questo giorno nel 1872, autrice.', birth, 'unknown').length, 1);
  assert.equal(validateAuthorAnniversaryDescription('Scomparsa in questa data nel 1871, autrice.', birth, 'unknown').length, 1);
});
