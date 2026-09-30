import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { completeAuthorWorkFromCatalogs } from '../lib/server/author-work-catalog-completion.ts';
import { canCompleteAuthorWork, mergeAuthorWorkCatalogCompletion } from '../lib/author-work-catalog-completion.ts';
import { sanitizeAuthorWork, type AuthorWork } from '../lib/author-works.ts';

const work: AuthorWork = { id: 'manual-test', title: 'Il potere e la gloria', originalTitle: 'The Power and the Glory', source: 'manual' };
const volume = { id: 'greene-volume', volumeInfo: { title: work.title, authors: ['Graham Greene'], language: 'it', description: 'Descrizione del catalogo', publishedDate: '1940', categories: ['Fiction'], industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780142437308' }], imageLinks: { thumbnail: 'https://example.org/cover.jpg' }, previewLink: 'https://books.google.com/books?id=greene-volume' }, accessInfo: { viewability: 'PARTIAL' } };

test('one canonical work with Italian and English editions keeps Italian edition identifiers/media/resources', async () => {
  for (const language of ['it', 'ita', undefined]) {
    const italian = { ...volume, id: 'MXUeBwAAQBAJ', volumeInfo: { ...volume.volumeInfo, language, publishedDate: '2015', industryIdentifiers: [{ type: 'ISBN_10', identifier: '8852063048' }, { type: 'ISBN_13', identifier: '9788852063046' }], previewLink: 'https://books.google.com/books?id=MXUeBwAAQBAJ' } };
    const english = { ...volume, id: 'b6OMEAAAQBAJ', volumeInfo: { ...volume.volumeInfo, title: work.originalTitle, language: 'en', publishedDate: '2015', imageLinks: { thumbnail: 'https://example.org/english.jpg' }, industryIdentifiers: [{ type: 'ISBN_10', identifier: '0143107550' }, { type: 'ISBN_13', identifier: '9780143107552' }] } };
    const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, async url => {
      if (url.includes('googleapis')) return { items: [english, italian] };
      if (url.includes('search.json')) return { docs: [{ key: '/works/OL106084W', title: work.originalTitle, author_name: ['Graham Greene'], first_publish_year: 1940 }] };
      if (url.includes('/works/')) return { title: work.originalTitle, description: 'Canonical English description' };
      return {};
    });
    assert.equal(result.work.googleBooksId, 'MXUeBwAAQBAJ');
    assert.equal(result.work.isbn10, '8852063048');
    assert.equal(result.work.isbn13, '9788852063046');
    assert.equal(result.work.cover, volume.volumeInfo.imageLinks.thumbnail);
    assert.equal(result.work.openLibraryWorkId, 'OL106084W');
    assert.equal(result.work.year, '1940');
    assert.equal(result.work.source, 'manual');
    assert.equal(result.work.sourceDescription, volume.volumeInfo.description);
    assert.equal(result.work.resources?.[0].url, italian.volumeInfo.previewLink);
  }
});
function mock(items = [volume], urls: string[] = []) {
  return async (url: string) => { urls.push(url); return url.includes('googleapis') ? { items } : {}; };
}

test('ISBN exact match works even with empty public title and searches ISBN first', async () => {
  const urls: string[] = [];
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', { ...work, title: '', isbn13: '9780142437308' }, mock([volume], urls));
  assert.equal(new URL(urls[0]).searchParams.get('q'), 'isbn:9780142437308');
  assert.equal(result.work.googleBooksId, 'greene-volume');
  assert.equal(result.work.title, work.title);
  assert.equal(result.work.isbn13, '9780142437308');
  assert.ok(urls.some(url => url.includes('/isbn/9780142437308.json')));
});
test('without ISBN searches title plus author, including original title', async () => {
  const urls: string[] = [];
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, mock([volume], urls));
  assert.equal(result.matchedProvider, 'Google Books');
  const queries = urls.filter(url => url.includes('googleapis')).map(url => new URL(url).searchParams.get('q'));
  assert.ok(queries.some(q => q === 'intitle:"Il potere e la gloria" inauthor:"Graham Greene"'));
  assert.ok(queries.some(q => q === 'intitle:"The Power and the Glory" inauthor:"Graham Greene"'));
});
test('wrong author and unrelated title are rejected without mutation', async () => {
  for (const info of [{ ...volume.volumeInfo, authors: ['Mario Rossi'] }, { ...volume.volumeInfo, title: 'Un libro diverso' }]) {
    const before = structuredClone(work);
    const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, mock([{ ...volume, volumeInfo: info }]));
    assert.equal(result.matchedProvider, null);
    assert.deepEqual(result.work, sanitizeAuthorWork(work));
    assert.deepEqual(work, before);
  }
});
test('curated fields and manual cover stay unchanged; source remains manual', async () => {
  const curated = { ...work, year: 'Anno curato', type: 'Tipo curato', description: 'Descrizione manuale', note: 'Nota manuale', cover: 'https://example.org/manual.jpg' };
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', curated, mock());
  for (const key of ['title', 'originalTitle', 'year', 'type', 'description', 'note', 'cover'] as const) assert.equal(result.work[key], curated[key]);
  assert.equal(result.work.source, 'manual');
  assert.equal(result.work.googleBooksId, volume.id);
});
test('source description enables existing description preparation without generating editorial text', async () => {
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, mock());
  assert.equal(result.work.sourceDescription, volume.volumeInfo.description);
  assert.ok(!result.work.description?.trim() && (result.work.sourceDescription?.trim() || result.work.openLibraryWorkId));
  assert.equal(result.work.description, undefined);
});
test('valid resources are added without duplicates and existing resources take precedence', () => {
  const resource = { kind: 'preview', provider: 'googlebooks', url: 'https://books.google.com/books?id=greene-volume', label: 'Curated label' } as const;
  const merged = mergeAuthorWorkCatalogCompletion({ ...work, resources: [resource] }, { resources: [resource, { kind: 'library', provider: 'sbn', url: 'https://opac.sbn.it/search' }] });
  assert.equal(merged.resources?.length, 2);
  assert.equal(merged.resources?.[0].label, resource.label);
});
test('no result leaves sanitized work unchanged', async () => {
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, mock([]));
  assert.deepEqual(result.work, sanitizeAuthorWork(work));
  assert.equal(result.matchedProvider, null);
  assert.ok(result.warnings.includes('Nessuna corrispondenza affidabile trovata.'));
});
test('Open Library title/author match fetches description using verified work ID', async () => {
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, async url => {
    if (url.includes('search.json')) return { docs: [{ title: work.originalTitle, author_name: ['Graham Greene'], key: '/works/OL123W', first_publish_year: 1940, isbn: ['9780142437308'] }] };
    if (url.includes('/works/OL123W')) return { description: { value: 'Open Library source' } };
    return {};
  });
  assert.equal(result.work.openLibraryWorkId, 'OL123W');
  assert.equal(result.work.sourceDescription, 'Open Library source');
  assert.equal(result.matchedProvider, 'Open Library');
  assert.equal(result.work.isbn13, undefined, 'work search ISBNs are not a verified edition');
});
test('Italian preference falls back to useful foreign edition', async () => {
  const english = { ...volume, volumeInfo: { ...volume.volumeInfo, title: work.originalTitle, language: 'en' } };
  const result = await completeAuthorWorkFromCatalogs('Graham Greene', work, async url => url.includes('googleapis') && !url.includes('langRestrict') ? { items: [english] } : {});
  assert.equal(result.work.googleBooksId, volume.id);
  assert.equal(result.work.title, work.title);
});
test('eligibility rejects invalid ISBN without title; API authenticates and does not persist', () => {
  assert.equal(canCompleteAuthorWork({ ...work, title: '', isbn13: '123' }), false);
  const source = readFileSync(new URL('../app/api/editor/author-works/complete/route.ts', import.meta.url), 'utf8');
  assert.ok(source.indexOf('getEditorAuthorization(request)') < source.indexOf('request.json()'));
  assert.doesNotMatch(source, /createAdminClient|\.upsert\(|\.update\(|\.insert\(/);
});
