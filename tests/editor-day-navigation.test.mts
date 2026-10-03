import assert from 'node:assert/strict';
import test from 'node:test';
import {
  editorDateLabel, editorMonthDays, editorMonthLabel, isEditorNavigationDate,
  moveEditorDay, moveEditorMonth, normalizeEditorAuthor, searchEditorDays,
} from '../lib/editor-day-navigation.ts';

const days = [
  { data: '2026-10-03', autore_giorno: 'Thomas Wolfe' },
  { data: '2026-10-01', autore_giorno: 'Pierre Corneille' },
  { data: '2026-10-02', autore_giorno: 'Graham Greene' },
  { data: '2027-03-14', autore_giorno: 'Graham Greene' },
  { data: '2026-09-17', autore_giorno: 'José Saramago' },
];

test('partial author search ignores case, accents and repeated spaces', () => {
  assert.equal(normalizeEditorAuthor('  JOSÉ   Saramago  '), 'jose saramago');
  assert.deepEqual(searchEditorDays(days, 'WOLF'), [days[0]]);
  assert.deepEqual(searchEditorDays(days, ' corne '), [days[1]]);
  assert.deepEqual(searchEditorDays(days, 'jose   sara'), [days[4]]);
  assert.deepEqual(searchEditorDays(days, '  '), []);
  assert.deepEqual(searchEditorDays(days, 'nessuno'), []);
});

test('repeated authors retain all dates, including future days, in newest-first order', () => {
  const before = structuredClone(days);
  assert.deepEqual(searchEditorDays(days, 'greene'), [days[3], days[2]]);
  assert.deepEqual(days, before);
  const many = Array.from({ length: 12 }, (_, i) => ({ data: `2026-10-${String(i + 1).padStart(2, '0')}`, autore_giorno: 'Autore' }));
  assert.equal(searchEditorDays(many, 'autore').length, 8);
  assert.equal(searchEditorDays(many, 'autore')[0].data, '2026-10-12');
});

test('date entry validates the actual date, including leap years and year bounds', () => {
  for (const date of ['2026-09-17', '2028-02-29', '0001-01-01', '9999-12-31']) assert.equal(isEditorNavigationDate(date), true, date);
  for (const date of ['', '2026-02-29', '2026-02-31', '2026-13-01', '2026-1-01', '0000-01-01', '2026-10-03junk']) assert.equal(isEditorNavigationDate(date), false, date);
});

test('monthly grids start on Monday and respect month lengths', () => {
  assert.equal(editorMonthDays('2026-10').offset, 3);
  assert.equal(editorMonthDays('2026-10').days[0], '2026-10-01');
  assert.equal(editorMonthDays('2026-10').days.at(-1), '2026-10-31');
  assert.equal(editorMonthDays('2026-02').days.length, 28);
  assert.equal(editorMonthDays('2028-02').days.length, 29);
  assert.equal(editorMonthDays('2026-06').offset, 0);
  assert.equal(editorMonthDays('2026-11').offset, 6);
});

test('keyboard movement crosses month/year boundaries and clamps short months', () => {
  assert.equal(moveEditorDay('2026-10-01', -1), '2026-09-30');
  assert.equal(moveEditorDay('2026-12-31', 1), '2027-01-01');
  assert.equal(moveEditorDay('2026-10-31', 7), '2026-11-07');
  assert.equal(moveEditorMonth('2026-01-31', 1), '2026-02-28');
  assert.equal(moveEditorMonth('2028-03-31', -1), '2028-02-29');
  assert.equal(moveEditorMonth('2026-01-01', -1), '2025-12-01');
  assert.equal(moveEditorDay('0001-01-01', -1), '0001-01-01');
  assert.equal(moveEditorMonth('9999-12-31', 1), '9999-12-31');
});

test('Italian labels are stable independently of browser timezone', () => {
  assert.equal(editorDateLabel('2026-10-03'), '3 ottobre 2026');
  assert.equal(editorMonthLabel('2026-10'), 'ottobre 2026');
});
