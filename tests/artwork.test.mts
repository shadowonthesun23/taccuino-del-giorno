import assert from 'node:assert/strict';
import test from 'node:test';
import { searchArtic } from '../lib/artwork.ts';

test('Art Institute ranks title and artist above incidental year matches', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    config: { iiif_url: 'https://www.artic.edu/iiif/2' },
    data: [
      {
        id: 222,
        title: 'Still Life—Strawberries, Nuts, &c.',
        artist_display: 'Raphaelle Peale (American, 1774–1825)',
        date_display: '1822',
        image_id: 'peale-image',
        medium_display: 'Oil on wood panel',
        department_title: 'Arts of the Americas',
        is_public_domain: true,
      },
      {
        id: 111,
        title: 'Shepherd Playing the Flute',
        artist_display: 'Richard Earlom (British, 1743–1822)',
        date_display: '1774',
        image_id: 'earlom-image',
        medium_display: 'Mezzotint',
        department_title: 'Prints and Drawings',
        is_public_domain: true,
      },
    ],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;

  try {
    const results = await searchArtic(
      'Richard Earlom Shepherd Playing the Flute 1774 Art Institute Chicago',
      '2026-09-20'
    );
    assert.equal(results[0]?.titolo, 'Shepherd Playing the Flute');
    assert.match(results[0]?.artista ?? '', /^Richard Earlom/);
    assert.equal(results[0]?.anno, '1774');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
