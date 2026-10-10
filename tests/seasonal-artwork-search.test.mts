import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { filterSeasonalArtworkSearch, normalizeSeasonalArtworkSearchText } from '../lib/seasonal-artwork-search.ts';

const artwork = (id: string, title: string, artist: string, year: string) => ({ id, title, artist, year });

test('seasonal artwork search matches title, artist and year without case or accent sensitivity', () => {
  const artworks = [
    artwork('monet', 'Le bassin aux nymphéas', 'Claude Monet', '1919'),
    artwork('long-title', 'A long, carefully catalogued landscape at the edge of the garden', 'Émile Bernard', '1892–93'),
  ];

  assert.deepEqual(filterSeasonalArtworkSearch(artworks, 'NYMPHEAS').map((item) => item.id), ['monet']);
  assert.deepEqual(filterSeasonalArtworkSearch(artworks, 'emile bernard').map((item) => item.id), ['long-title']);
  assert.deepEqual(filterSeasonalArtworkSearch(artworks, '1892').map((item) => item.id), ['long-title']);
  assert.deepEqual(filterSeasonalArtworkSearch(artworks, 'edge of the garden').map((item) => item.id), ['long-title']);
  assert.equal(normalizeSeasonalArtworkSearchText('  ÉTÉ   à  '), 'ete a');
});

test('search preserves the source order and leaves artwork and rotation configuration untouched', () => {
  const artworks = [
    artwork('first', 'Blue study', 'First artist', '1900'),
    artwork('unassigned', 'Blue horizon', 'Second artist', '1901'),
    artwork('last', 'Red study', 'Third artist', '1902'),
  ];
  const sourceOrder = artworks.map((item) => item.id);
  const periods = { autumn: [{ id: 'early-autumn', artworkIds: ['first', 'last'] }] };
  const sourcePeriods = structuredClone(periods);

  assert.deepEqual(filterSeasonalArtworkSearch(artworks, 'blue').map((item) => item.id), ['first', 'unassigned']);
  assert.deepEqual(artworks.map((item) => item.id), sourceOrder);
  assert.deepEqual(periods, sourcePeriods);
  assert.deepEqual(filterSeasonalArtworkSearch(artworks, '   '), artworks);
});

test('editor filters assigned and unassigned displays, keeps period groups, and removes reorder controls while searching', () => {
  const source = readFileSync(new URL('../app/editor/components/SeasonalArtworkEditor.tsx', import.meta.url), 'utf8');
  assert.match(source, /filterSeasonalArtworkSearch\(collection\.artworks, artworkSearchQuery\)/u);
  assert.match(source, /period\.artworks\.filter\(\(artwork\) => filteredArtworkIds\.has\(artwork\.id\)\)/u);
  assert.match(source, /unassignedArtworks\.filter\(\(artwork\) => filteredArtworkIds\.has\(artwork\.id\)\)/u);
  assert.match(source, /position=\{!hasArtworkSearch \? artworkIndex \+ 1 : undefined\}/u);
  assert.match(source, /onReorder=\{!hasArtworkSearch \?/u);
  assert.match(source, /onOpenCuratorialArchive=\{\(\) => navigateToCuratorialArchive\(artwork\.id\)\}/u);
  assert.match(source, /setArtworkSearchQuery\(''\)/u);
  assert.match(source, /Nessuna opera corrisponde alla ricerca/u);
});
