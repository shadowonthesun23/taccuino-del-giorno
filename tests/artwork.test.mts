import assert from 'node:assert/strict';
import test from 'node:test';
import { searchArtic } from '../lib/artwork.ts';

test('Art Institute preserves API relevance for a specific artwork search', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({
    config: { iiif_url: 'https://www.artic.edu/iiif/2' },
    data: [
      {
        id: 111,
        title: 'Shepherd Playing the Flute',
        artist_display: 'Richard Earlom',
        date_display: '1774',
        image_id: 'earlom-image',
        medium_display: 'Etching',
        department_title: 'Prints and Drawings',
        is_public_domain: true,
      },
      {
        id: 222,
        title: 'Satyr Pressing Grapes Beside a Tiger',
        artist_display: 'Jean-Honoré Fragonard',
        date_display: '1763',
        image_id: 'fragonard-image',
        medium_display: 'Etching',
        department_title: 'Prints and Drawings',
        is_public_domain: true,
      },
    ],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;

  try {
    const results = await searchArtic('Shepherd Playing the Flute Richard Earlom 1774', '2026-09-21');
    assert.equal(results[0]?.titolo, 'Shepherd Playing the Flute');
    assert.equal(results[0]?.artista, 'Richard Earlom');
    assert.equal(results[0]?.anno, '1774');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
