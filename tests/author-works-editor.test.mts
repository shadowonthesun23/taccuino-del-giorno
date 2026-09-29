import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mergeLocalizedAuthorWorkSuggestions, sanitizeAuthorWorksCollection } from '../lib/author-works.ts';

const persistenceRoute = readFileSync(
  new URL('../app/api/editor/author-works/route.ts', import.meta.url),
  'utf8',
);
const searchRoute = readFileSync(
  new URL('../app/api/editor/author-works/search/route.ts', import.meta.url),
  'utf8',
);
const descriptionsRoute = readFileSync(
  new URL('../app/api/editor/author-works/descriptions/route.ts', import.meta.url),
  'utf8',
);
const publicDayRoute = readFileSync(new URL('../app/api/oggi/route.ts', import.meta.url), 'utf8');
const editor = readFileSync(
  new URL('../app/editor/components/AuthorWorksEditor.tsx', import.meta.url),
  'utf8',
);
const editorPanel = readFileSync(
  new URL('../app/editor/components/EditorContentPanel.tsx', import.meta.url),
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
  assert.match(editor, /openLibraryWorkId/);
});

test('description preparation enriches missing source text server-side and keeps public text separate', () => {
  assert.match(descriptionsRoute, /fetchOpenLibraryWorkDescriptions/);
  assert.match(descriptionsRoute, /sourceDescription/);
  assert.match(descriptionsRoute, /description/);
  assert.match(editor, /requestDescriptions\(targets\)/);
  assert.match(editor, /!work\.description\?\.trim\(\)/);
});

test('generated descriptions start with editorial content instead of title and author repetition', () => {
  assert.match(descriptionsRoute, /inizia direttamente dalla situazione narrativa/iu);
  assert.match(descriptionsRoute, /non devono essere ripetuti/iu);
  assert.match(descriptionsRoute, /un romanzo di/iu);
  assert.match(descriptionsRoute, /replace\(\/\^\(\?:\[\^,\.:\]/u);
});

test('saved author works are loaded before deciding whether to preload suggestions', () => {
  const collectionRead = editor.indexOf('requestSavedCollection(targetAuthor)');
  const conditionalPreload = editor.indexOf('if (!savedCollection) await loadSuggestions(targetAuthor)');

  assert.ok(collectionRead >= 0);
  assert.ok(conditionalPreload > collectionRead);
  assert.match(editor, /setDraftWorks\(savedCollection\?\.works \?\? \[\]\)/);
});

test('editing a saved collection refreshes only the localized draft', () => {
  const savedCollection = sanitizeAuthorWorksCollection({
    authorName: 'Elizabeth Gaskell',
    works: [{
      id: 'north-south', title: 'North and South', originalTitle: 'North and South',
      openLibraryWorkId: 'OL41059468W', source: 'openlibrary',
    }],
  }, 'Elizabeth Gaskell');
  assert.ok(savedCollection);

  const editButton = editor.slice(
    editor.lastIndexOf('<button', editor.indexOf('Modifica selezione')),
    editor.indexOf('</button>', editor.indexOf('Modifica selezione')),
  );
  const loadStart = editor.indexOf('const loadSuggestions = useCallback');
  const loadEnd = editor.indexOf('}, []);', loadStart);
  const loadSuggestions = editor.slice(loadStart, loadEnd);

  assert.match(editButton, /onClick=\{\(\) => void loadSuggestions\(authorName\.trim\(\)\)\}/);
  assert.match(loadSuggestions, /setEditorOpen\(true\)/);
  assert.match(loadSuggestions, /requestSuggestions\(targetAuthor\)/);
  assert.match(loadSuggestions, /setDraftWorks\(\(current\) => mergeLocalizedAuthorWorkSuggestions\(current, nextSuggestions\)\)/);
  assert.doesNotMatch(loadSuggestions, /setCollection|saveCollection\(|method:\s*'PUT'/);

  const nextSuggestions = [{
    title: 'Nord e Sud', originalTitle: 'North and South', localizedTitle: 'Nord e Sud',
    openLibraryWorkId: 'OL41059468W',
  }];
  const draftWorks = mergeLocalizedAuthorWorkSuggestions(savedCollection.works, nextSuggestions);

  assert.equal(draftWorks[0].title, 'Nord e Sud');
  assert.equal(draftWorks[0].localizedTitle, 'Nord e Sud');
  assert.equal(savedCollection.works[0].title, 'North and South');
});

test('an author without a collection preloads suggestions without persisting them', () => {
  const preloadEffect = editor.slice(
    editor.indexOf('useEffect(() =>'),
    editor.indexOf('async function searchWorks()'),
  );

  assert.match(preloadEffect, /if \(!savedCollection\) await loadSuggestions\(targetAuthor\)/);
  assert.match(editor, /const nextSuggestions = Array\.isArray\(result\.works\) \? result\.works : \[\]/);
  assert.match(editor, /setSuggestions\(nextSuggestions\)/);
  assert.match(editor, /setDraftWorks\(\(current\) => mergeLocalizedAuthorWorkSuggestions\(current, nextSuggestions\)\)/);
  assert.match(editor, /Cerco le opere di \{authorName\}…/);
  assert.doesNotMatch(preloadEffect, /method: 'PUT'|saveCollection\(/);
});

test('preload errors leave the manual search command available', () => {
  assert.match(editor, /text: error instanceof Error \? error\.message : 'Ricerca non riuscita\.'/);
  assert.match(editor, /'Aggiorna suggerimenti' : 'Cerca opere'/);
  assert.match(editor, /disabled=\{loading \|\| searching \|\| saving\}/);
});

test('changing author remounts clean state and ignores stale responses', () => {
  assert.match(editorPanel, /<AuthorWorksEditor\s+key=\{value\.autore_giorno\}/);
  assert.match(editor, /activeAuthorRef\.current !== targetAuthor/);
  assert.match(editor, /window\.clearTimeout\(preloadTimer\)/);
});

test('strict mode and concurrent actions share in-flight requests per author', () => {
  assert.match(editor, /pendingCollectionRequests = new Map/);
  assert.match(editor, /pendingSuggestionRequests = new Map/);
  assert.match(editor, /const pending = requests\.get\(key\);\s+if \(pending\) return pending/);
  assert.match(editor, /if \(requests\.get\(key\) === next\) requests\.delete\(key\)/);
});
