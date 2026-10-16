import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { getPublicArchiveItems, groupByMonth } from '../lib/archive-utils.ts';
import { getRomeDateIso } from '../lib/date-utils.ts';

const items = ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02']
  .map((data) => ({ data, autore_giorno: `Autore ${data}` }));

for (const [today, expected] of [
  ['2026-09-30', ['2026-09-29', '2026-09-30']],
  ['2026-10-01', ['2026-09-29', '2026-09-30', '2026-10-01']],
  ['2026-10-02', items.map((item) => item.data)],
] as const) {
  test(`public archive and month groups on ${today}`, () => {
    const visible = getPublicArchiveItems(items, today);
    assert.deepEqual(visible.map((item) => item.data), expected);
    const groups = groupByMonth(visible, 'IT');
    assert.ok(Object.values(groups).every((group) => group.length > 0));
    assert.equal(Object.keys(groups).some((key) => key.startsWith('Ottobre')), today >= '2026-10-01');
    assert.deepEqual(Object.values(groups).flat(), visible);
    assert.deepEqual(visible.filter((item) => item.data === today).map((item) => item.data), [today]);
    assert.deepEqual(items.map((item) => item.data), ['2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02']);
  });
}

test('future-only archive creates no month groups; historical dates remain visible', () => {
  assert.deepEqual(groupByMonth(getPublicArchiveItems(items.slice(2), '2026-09-30'), 'IT'), {});
  const historical = { data: '2020-01-01', autore_giorno: 'Storico' };
  assert.deepEqual(getPublicArchiveItems([historical, ...items], '2026-09-30'), [historical, ...items.slice(0, 2)]);
});

test('Rome day changes at local midnight, including winter offset', () => {
  assert.equal(getRomeDateIso(new Date('2026-09-30T21:59:59Z')), '2026-09-30');
  assert.equal(getRomeDateIso(new Date('2026-09-30T22:00:00Z')), '2026-10-01');
  assert.equal(getRomeDateIso(new Date('2026-10-01T22:00:00Z')), '2026-10-02');
  assert.equal(getRomeDateIso(new Date('2026-12-31T22:59:59Z')), '2026-12-31');
  assert.equal(getRomeDateIso(new Date('2026-12-31T23:00:00Z')), '2027-01-01');
});

test('archive API applies date bound in the data query and prevents stale caching', async () => {
  const source = readFileSync(new URL('../app/api/archivio/route.ts', import.meta.url), 'utf8');
  assert.match(source, /import \{ getRomeDateIso \} from '@\/lib\/date-utils'/);
  assert.match(source, /\.select\('data, autore_giorno, tema_guida'\)\s*\.lte\('data', getRomeDateIso\(\)\)/);
  const portraitBranch = source.slice(source.indexOf('if (portraitDate)'), source.indexOf('const { data, error }'));
  assert.match(portraitBranch, /\.select\('autore_giorno'\)/);
  assert.doesNotMatch(portraitBranch, /tema_guida/);
  assert.match(source, /'Cache-Control': 'no-store'/);
  let requestedUrl: URL | undefined;
  const client = createClient('https://example.supabase.co', 'test-anon-key', {
    global: { fetch: async (input) => {
      requestedUrl = new URL(String(input));
      return new Response(JSON.stringify(items.slice(0, 2)), { headers: { 'Content-Type': 'application/json' } });
    } },
  });
  const { data, error } = await client.from('contenuti_giornalieri')
    .select('data, autore_giorno, tema_guida').lte('data', '2026-09-30').order('data', { ascending: false });
  assert.equal(error, null);
  assert.equal(requestedUrl?.searchParams.get('data'), 'lte.2026-09-30');
  assert.deepEqual(data, items.slice(0, 2));
  assert.equal(Object.hasOwn(data[0], 'tema_guida'), false);
});

test('rendering filters before search/grouping and today uses exact canonical date', () => {
  const source = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  assert.match(source, /const oggi = getRomeDateIso\(\)/);
  assert.match(source, /getPublicArchiveItems\(archivio, oggi\)/);
  assert.match(source, /filterArchiveItems\(\s*archivioPubblico, archivioQueryPulita, formatDataItaliana/);
  assert.match(source, /groupByMonth\(archivioFiltrato, lingua\)/);
  assert.match(source, /<ArchiveEntries[^>]*today=\{oggi\}/);
  const entries = readFileSync(new URL('../app/components/ArchiveEntries.tsx', import.meta.url), 'utf8');
  assert.match(entries, /const isOggi = item\.data === today;/);
});
