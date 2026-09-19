import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const persistenceRoute = readFileSync(
  new URL('../app/api/editor/author-works/route.ts', import.meta.url),
  'utf8',
);
const searchRoute = readFileSync(
  new URL('../app/api/editor/author-works/search/route.ts', import.meta.url),
  'utf8',
);
const publicDayRoute = readFileSync(new URL('../app/api/oggi/route.ts', import.meta.url), 'utf8');
const editor = readFileSync(
  new URL('../app/editor/components/AuthorWorksEditor.tsx', import.meta.url),
  'utf8',
);
const migration = readFileSync(
  new URL('../supabase/migrations/20260919145756_add_author_works_collections.sql', import.meta.url),
  'utf8',
);

test('author works endpoints require editor authorization and keep bibliography server-side', () => {
  assert.match(persistenceRoute, /getEditorAuthorization/);
  assert.match(searchRoute, /getEditorAuthorization/);
  assert.match(searchRoute, /suggestAuthorWorks/);
  assert.doesNotMatch(editor, /openlibrary\.org|googleapis\.com|Google Books API/);
});

test('public day reads only the persisted collection and never calls bibliography providers', () => {
  assert.match(publicDayRoute, /from\('author_works_collections'\)/);
  assert.match(publicDayRoute, /author_works_collection/);
  assert.doesNotMatch(publicDayRoute, /suggestAuthorWorks|openlibrary\.org|googleapis\.com/);
});

test('migration enables RLS, narrows public columns and seeds the Pavese collection', () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /grant select \(author_key, author_name, collection, updated_at\)/i);
  assert.match(migration, /to anon, authenticated/i);
  assert.match(migration, /"authorName": "Cesare Pavese"/);
});

test('editor supports selection, ordering, manual cover fallback and persisted save', () => {
  assert.match(editor, /type="checkbox"/);
  assert.match(editor, /moveWork\(index, -1\)/);
  assert.match(editor, /Nessuna copertina \/ fallback Day Atlas/);
  assert.match(editor, /method: 'PUT'/);
});
