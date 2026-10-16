import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { getArchiveCenteredScrollTop, getArchiveSelectionRestorePlan, groupByMonth } from '../lib/archive-utils.ts';

const archiveItems = Array.from({ length: 90 }, (_, index) => {
  const date = new Date(Date.UTC(2026, 10, 8 - index)).toISOString().slice(0, 10);
  return { data: date, autore_giorno: `Autore ${index}` };
});

test('reopening on 23 September renders only enough additional rows and centers that date', () => {
  const targetDate = '2026-09-23';
  const plan = getArchiveSelectionRestorePlan(archiveItems, targetDate, 45, 45);
  assert.deepEqual(plan, { index: 46, visibleCount: 47 });
  assert.deepEqual(getArchiveSelectionRestorePlan(archiveItems, targetDate, 47, 45), { index: 46, visibleCount: 47 });
  assert.equal(getArchiveCenteredScrollTop({
    currentScrollTop: 0, containerTop: 100, entryTop: 500, containerHeight: 300,
    entryHeight: 40, maxScrollTop: 1200,
  }), 270);
});

test('restore uses the filtered result set and does not move to a date excluded by search', () => {
  const targetDate = '2026-09-23';
  const excluded = archiveItems.filter(item => item.data !== targetDate && item.autore_giorno.includes('Autore'));
  assert.equal(getArchiveSelectionRestorePlan(excluded, targetDate, 45, 45), null);
  const included = archiveItems.filter(item => item.data === targetDate);
  assert.deepEqual(getArchiveSelectionRestorePlan(included, targetDate, 45, 45), { index: 0, visibleCount: 45 });
});

test('date anchors retain the same row across language grouping and do not depend on viewport size', () => {
  const targetDate = '2026-09-23';
  for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as const) {
    const ordered = Object.values(groupByMonth(archiveItems, language)).flat();
    assert.equal(ordered.findIndex(item => item.data === targetDate), 46);
    assert.equal(getArchiveSelectionRestorePlan(ordered, targetDate, 45, 45)?.visibleCount, 47);
  }
});

test('NotebookHome restores by date after selection, preserves search, and does not reset the archive on reopen', () => {
  const source = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  assert.match(source, /archiveNavigationDateRef\.current = dataIso/);
  assert.match(source, /archiveRestoreDateRef\.current = archiveNavigationDateRef\.current/);
  const entries = readFileSync(new URL('../app/components/ArchiveEntries.tsx', import.meta.url), 'utf8');
  assert.match(entries, /data-archive-date=\{item\.data\}/);
  assert.match(source, /getArchiveSelectionRestorePlan\(archivioFiltrato, selectedDate/);
  assert.match(source, /getArchiveCenteredScrollTop\(/);
  assert.match(source, /archiveRestoreDateRef\.current = undefined;\s*setArchivioQuery\(event\.target\.value\)/);
  assert.match(source, /archiveSearchRef\.current\?\.focus\(\{ preventScroll: true \}\)/);

  const reopenStart = source.indexOf('const toggleArchive = (trigger: HTMLButtonElement) =>');
  const reopenEnd = source.indexOf('const toggleSavedDrawer', reopenStart);
  const reopenHandler = source.slice(reopenStart, reopenEnd);
  assert.doesNotMatch(reopenHandler, /scrollTop\s*=\s*0/);
  assert.doesNotMatch(reopenHandler, /setArchiveVisibleCount\(ARCHIVE_BATCH_SIZE\)/);
});
