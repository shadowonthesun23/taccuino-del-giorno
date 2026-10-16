import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { filterArchiveItems, getArchiveGuidingTheme, getArchiveSelectionRestorePlan } from '../lib/archive-utils.ts';
import { formatDataItaliana, normalizeArchiveText } from '../lib/date-utils.ts';
import type { ArchivioItem } from '../lib/types.ts';

const longTheme = `${'Custodire la memoria e coltivare la speranza, ogni giorno. '.repeat(5)}Una comunità inclusiva per tutti`;
const items: ArchivioItem[] = [
  { data: '2025-02-14', autore_giorno: 'Émile Zola', tema_guida: '“Una città invisibile, aperta a tutti.”' },
  { data: '2025-02-15', autore_giorno: 'Ada Lovelace', tema_guida: longTheme },
  { data: '2025-02-16', autore_giorno: 'Figura storica senza tema' },
];

test('guiding themes are displayed unchanged, including long sentences; missing and blank themes stay absent', () => {
  const original = ' “Una frase curatoriale, con la sua punteggiatura.” ';
  assert.equal(getArchiveGuidingTheme(original), original);
  assert.equal(getArchiveGuidingTheme(longTheme), longTheme);
  assert.equal(getArchiveGuidingTheme(undefined), null);
  assert.equal(getArchiveGuidingTheme(null), null);
  assert.equal(getArchiveGuidingTheme('   '), null);

  const source = readFileSync(new URL('../app/components/ArchiveEntries.tsx', import.meta.url), 'utf8');
  assert.match(source, /guidingTheme && <span className="archive-entry-theme">\{guidingTheme\}<\/span>/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const themeRule = css.match(/\.archive-entry-theme\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(themeRule, /font-style:\s*italic/);
  assert.match(themeRule, /overflow-wrap:\s*anywhere/);
  assert.match(themeRule, /white-space:\s*normal/);
  assert.doesNotMatch(themeRule, /text-overflow|line-clamp/);
});

test('archive search matches theme words with case and accent normalization, names, and localized or ISO dates', () => {
  assert.deepEqual(filterArchiveItems(items, normalizeArchiveText('CITTA'), formatDataItaliana).map(item => item.data), ['2025-02-14']);
  assert.deepEqual(filterArchiveItems(items, normalizeArchiveText('inclusiva'), formatDataItaliana).map(item => item.data), ['2025-02-15']);
  assert.deepEqual(filterArchiveItems(items, normalizeArchiveText('EMILE'), formatDataItaliana).map(item => item.data), ['2025-02-14']);
  assert.deepEqual(filterArchiveItems(items, normalizeArchiveText('15 FEB 2025'), formatDataItaliana).map(item => item.data), ['2025-02-15']);
  assert.deepEqual(filterArchiveItems(items, normalizeArchiveText('2025-02-16'), formatDataItaliana).map(item => item.data), ['2025-02-16']);
  assert.deepEqual(filterArchiveItems(items, normalizeArchiveText('tema inesistente'), formatDataItaliana), []);
});

test('search filtered by theme still restores the selected historical date', () => {
  const filtered = filterArchiveItems(items, normalizeArchiveText('inclusiva'), formatDataItaliana);
  assert.deepEqual(getArchiveSelectionRestorePlan(filtered, '2025-02-15', 0, 45), { index: 0, visibleCount: 1 });
  assert.equal(getArchiveSelectionRestorePlan(filtered, '2025-02-16', 0, 45), null);
});

test('archive search hint is updated for all supported languages', () => {
  const source = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  for (const copy of [
    'Cerca figura, data o tema',
    'Search figure, date, or theme',
    'Chercher figure, date ou thème',
    'Figur, Datum oder Thema suchen',
    'Buscar figura, fecha o tema',
    'Buscar figura, data ou tema',
  ]) assert.ok(source.includes(copy), `missing localized placeholder: ${copy}`);
});
