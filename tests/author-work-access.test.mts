import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  acceptAuthorWorkResource,
  discoverAuthorWorkAccess,
  makeSbnResource,
  normalizeGoogleBooksReaderLink,
  selectGoogleBooksResource,
  selectOpenLibraryResource,
} from '../lib/author-work-access.ts';
import { sanitizeAuthorWorkResources } from '../lib/author-works.ts';

const authorName = 'Herman Melville';
const work = { title: 'Moby Dick', isbn13: '9780142437247', openLibraryWorkId: 'OL102749W' };
const openLibraryPublic = {
  key: '/works/OL102749W', title: 'Moby Dick', author_name: [authorName],
  isbn: ['9780142437247'], ebook_access: 'public',
  readItems: [{
    match: 'exact', status: 'full access',
    itemURL: 'https://archive.org/stream/mobydick', 'ol-work-id': 'OL102749W',
  }],
};
const googlePreview = {
  id: 'moby-volume',
  volumeInfo: {
    title: 'Moby Dick', authors: [authorName], language: 'it',
    industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780142437247' }],
    previewLink: 'https://books.google.com/books?id=moby-volume&printsec=frontcover',
  },
  accessInfo: {
    viewability: 'PARTIAL', webReaderLink: 'https://books.google.com/books/reader?id=moby-volume',
  },
};

test('an exact ISBN outranks a similar title and mismatched author is rejected', () => {
  const selected = selectOpenLibraryResource(authorName, work, [
    { key: '/works/OL999W', title: 'Moby Dick: una guida', author_name: [authorName], ebook_access: 'public' },
    openLibraryPublic,
  ]);
  assert.equal(selected?.url, 'https://archive.org/stream/mobydick');
  assert.equal(selectOpenLibraryResource(authorName, { title: 'Moby Dick' }, [
    { key: '/works/OL999W', title: 'Moby Dick: una guida', author_name: ['Mario Rossi'], ebook_access: 'public' },
  ]), null);
  assert.equal(selectGoogleBooksResource(authorName, { title: 'Moby Dick' }, [
    { ...googlePreview, volumeInfo: { ...googlePreview.volumeInfo, title: 'Billy Budd' } },
  ]), null);
});

test('Open Library needs a specific Read API itemURL for reading or borrowing', () => {
  assert.equal(selectOpenLibraryResource(authorName, work, [
    { ...openLibraryPublic, readItems: undefined },
  ]), null, 'a generic work URL is not an access link');
  assert.equal(selectOpenLibraryResource(authorName, work, [openLibraryPublic])?.kind, 'read');
  assert.equal(selectOpenLibraryResource(authorName, work, [
    {
      ...openLibraryPublic,
      ebook_access: 'borrowable',
      readItems: [{
        match: 'exact', status: 'checked out',
        itemURL: 'https://openlibrary.org/books/OL123M/moby-dick', 'ol-work-id': 'OL102749W',
      }],
    },
  ])?.kind, 'borrow', 'borrow classification comes from stable ebook_access, even if currently checked out');
  assert.equal(selectOpenLibraryResource(authorName, work, [
    { ...openLibraryPublic, readItems: [{ match: 'exact', status: 'full access', itemURL: 'https://openlibrary.org/works/OL102749W' }] },
  ]), null, 'the returned URL must point to an access resource');
  assert.equal(selectOpenLibraryResource(authorName, work, [
    { ...openLibraryPublic, ebook_access: 'no_ebook' },
  ]), null);
});

test('Google Books preview needs a previewLink, viewable pages, and reliable identity', () => {
  assert.equal(selectGoogleBooksResource(authorName, work, [googlePreview])?.kind, 'preview');
  assert.equal(selectGoogleBooksResource(authorName, work, [googlePreview])?.url,
    'https://books.google.com/books?id=moby-volume&printsec=frontcover');
  assert.equal(selectGoogleBooksResource(authorName, work, [{
    ...googlePreview,
    accessInfo: { ...googlePreview.accessInfo, viewability: 'ALL_PAGES' },
  }])?.kind, 'preview');
  assert.equal(selectGoogleBooksResource(authorName, work, [
    { ...googlePreview, volumeInfo: { ...googlePreview.volumeInfo, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780000000000' }] } },
  ])?.kind, 'preview');
  assert.equal(selectGoogleBooksResource(authorName, work, [
    { ...googlePreview, accessInfo: { ...googlePreview.accessInfo, viewability: 'NO_PAGES' } },
  ]), null);
  assert.equal(selectGoogleBooksResource(authorName, work, [{
    ...googlePreview,
    volumeInfo: { ...googlePreview.volumeInfo, previewLink: undefined },
  }]), null);
  assert.equal(selectGoogleBooksResource(authorName, work, [{
    ...googlePreview,
    accessInfo: { ...googlePreview.accessInfo, viewability: 'NO_PAGES' },
  }]), null);
  assert.equal(selectGoogleBooksResource(authorName, work, [
    { ...googlePreview, volumeInfo: { ...googlePreview.volumeInfo, previewLink: 'https://example.com/books?id=x' } },
  ]), null);
  assert.equal(selectGoogleBooksResource(authorName, work, [{
    ...googlePreview,
    volumeInfo: { ...googlePreview.volumeInfo, previewLink: undefined },
    accessInfo: { ...googlePreview.accessInfo, webReaderLink: 'https://books.google.com/books/reader?id=usable' },
  }]), null);
});

test('Google Books reader URLs normalize HTTP only for official Books and Play hosts', () => {
  const httpsUrl = 'https://books.google.com/books/reader?id=volume&printsec=frontcover';
  assert.equal(normalizeGoogleBooksReaderLink(httpsUrl), httpsUrl);
  assert.equal(normalizeGoogleBooksReaderLink('http://books.google.com/books/reader?id=volume&printsec=frontcover'),
    httpsUrl);
  assert.equal(normalizeGoogleBooksReaderLink('http://books.google.co.uk/books/reader?id=volume'),
    'https://books.google.co.uk/books/reader?id=volume');
  assert.equal(normalizeGoogleBooksReaderLink('http://play.google.com/books/reader?id=volume'),
    'https://play.google.com/books/reader?id=volume');
  assert.equal(normalizeGoogleBooksReaderLink('http://example.com/books/reader?id=volume'), undefined);
  assert.equal(normalizeGoogleBooksReaderLink('http://books.google.com.evil.example/books/reader?id=volume'), undefined);

  const resource = selectGoogleBooksResource(authorName, work, [{
    id: 'http-reader-volume',
    volumeInfo: { title: 'Moby Dick', authors: [authorName], language: 'it', previewLink: 'http://books.google.com/books?id=http-reader-volume&printsec=frontcover' },
    accessInfo: {
      viewability: 'PARTIAL',
      webReaderLink: 'http://books.google.com/books/reader?id=http-reader-volume',
    },
  }]);
  assert.deepEqual(resource, {
    kind: 'preview',
    provider: 'googlebooks',
    label: 'Sfoglia un’anteprima',
    url: 'https://books.google.com/books?id=http-reader-volume&printsec=frontcover',
  });
});

test('Google Books falls back from an Italian edition without previewLink to another Italian edition', () => {
  const isbnWithoutPreview = {
    ...googlePreview,
    volumeInfo: { ...googlePreview.volumeInfo, previewLink: undefined },
  };
  const fallbackPartial = {
    id: 'moby-fallback-partial',
    volumeInfo: { title: 'Moby-Dick: or, The Whale', authors: [authorName], language: 'it', previewLink: 'https://books.google.com/books?id=partial' },
    accessInfo: { viewability: 'PARTIAL' },
  };
  const fallbackAllPages = {
    ...fallbackPartial,
    id: 'moby-fallback-full',
    volumeInfo: { ...fallbackPartial.volumeInfo, previewLink: 'https://books.google.com/books?id=full' },
    accessInfo: { viewability: 'ALL_PAGES' },
  };
  assert.equal(selectGoogleBooksResource(authorName, work, [isbnWithoutPreview, fallbackPartial])?.url,
    'https://books.google.com/books?id=partial');
  assert.equal(selectGoogleBooksResource(authorName, work, [fallbackAllPages])?.kind, 'preview');

  const italianWork = { ...work, localizedTitle: 'Moby Dick' };
  const italianEdition = {
    ...fallbackPartial,
    id: 'moby-italian',
    volumeInfo: { title: 'Moby Dick', authors: [authorName], language: 'it', previewLink: 'https://books.google.com/books?id=italian' },
    accessInfo: { viewability: 'PARTIAL' },
  };
  assert.equal(selectGoogleBooksResource(authorName, italianWork, [fallbackPartial, italianEdition])?.url,
    'https://books.google.com/books?id=italian');
});

test('Google Books fallback rejects wrong authors, guides, summaries, adaptations, and missing reader links', () => {
  const candidate = {
    id: 'candidate',
    accessInfo: { viewability: 'PARTIAL' },
    volumeInfo: { title: 'Moby Dick', authors: [authorName], previewLink: 'https://books.google.com/books?id=candidate' },
  };
  assert.equal(selectGoogleBooksResource(authorName, work, [
    { ...candidate, volumeInfo: { ...candidate.volumeInfo, authors: ['Herman Melville Studies'] } },
  ]), null);
  for (const title of [
    'Moby Dick Study Guide',
    'Moby Dick Summary',
    'Moby Dick: The Movie',
  ]) {
    assert.equal(selectGoogleBooksResource(authorName, work, [
      { ...candidate, volumeInfo: { ...candidate.volumeInfo, title } },
    ]), null, `${title} is not the work itself`);
  }
  assert.equal(selectGoogleBooksResource(authorName, work, [
    { ...candidate, volumeInfo: { ...candidate.volumeInfo, previewLink: undefined } },
  ]), null);
});

test('SBN links to a title-only advanced search with encoded title and official HTTPS host', () => {
  const resource = makeSbnResource(authorName, work);
  const url = new URL(resource.url);
  assert.equal(url.protocol, 'https:');
  assert.equal(url.hostname, 'opac.sbn.it');
  assert.equal(url.pathname, '/it/risultati-ricerca-avanzata');
  assert.equal(url.searchParams.get('fieldstruct[1]'), 'ricerca.parole_tutte:4=6');
  assert.equal(url.searchParams.get('struct:1001'), 'ricerca.parole_almeno_una:@or@');
  assert.equal(url.searchParams.get('fieldvalue[1]'), 'Moby Dick');
  assert.equal(url.searchParams.get('fieldaccess[1]'), 'Titolo:4:nocheck');
  assert.match(url.search, /fieldvalue%5B1%5D=Moby\+Dick/);
  assert.equal(resource.label, 'Cerca nel catalogo SBN');

  const italianTitle = "L’ombra d'Italia: perché l’acqua è blu?";
  const italianUrl = new URL(makeSbnResource(authorName, { title: italianTitle }).url);
  assert.equal(italianUrl.searchParams.get('fieldvalue[1]'), italianTitle);
  assert.match(italianUrl.search, /fieldvalue%5B1%5D=/);
  assert.equal(sanitizeAuthorWorkResources([resource])[0].label, 'Cerca nel catalogo SBN');
});

test('SBN falls back to its generic search when the work title is blank', () => {
  assert.equal(makeSbnResource(authorName, { title: '   ' }).url, 'https://opac.sbn.it/search');
  assert.equal(makeSbnResource('', { title: '' }).url, 'https://opac.sbn.it/search');
});

test('accepting a specific SBN title search replaces the old generic SBN resource', () => {
  const genericSbn = {
    kind: 'library' as const,
    provider: 'sbn' as const,
    label: 'Cerca nel catalogo SBN',
    url: 'https://opac.sbn.it/search',
  };
  const suggested = makeSbnResource(authorName, work);
  const accepted = acceptAuthorWorkResource([genericSbn], suggested, '2026-09-28T12:00:00.000Z');
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].url, suggested.url);
  assert.equal(new URL(accepted[0].url).searchParams.get('fieldvalue[1]'), 'Moby Dick');
  assert.equal(accepted[0].verifiedAt, '2026-09-28T12:00:00.000Z');
});

test('one provider failure preserves the others and resources are ordered', async () => {
  const result = await discoverAuthorWorkAccess(authorName, work, {
    openLibrary: async () => { throw new Error('timeout'); },
    googleBooks: async () => [googlePreview],
  });
  assert.deepEqual(result.resources.map((resource) => resource.kind), ['preview', 'library']);
  assert.match(result.warnings.join(' '), /Open Library non disponibile/);

  const complete = await discoverAuthorWorkAccess(authorName, work, {
    openLibrary: async () => [openLibraryPublic, openLibraryPublic],
    googleBooks: async () => [googlePreview, googlePreview],
  });
  assert.deepEqual(complete.resources.map((resource) => resource.kind), ['read', 'preview', 'library']);
});

test('accepted suggestions get one timestamp and cannot duplicate an existing draft resource', () => {
  const suggested = selectGoogleBooksResource(authorName, work, [googlePreview]);
  assert.ok(suggested);
  const first = acceptAuthorWorkResource([], suggested, '2026-09-28T12:00:00.000Z');
  assert.equal(first[0].verifiedAt, '2026-09-28T12:00:00.000Z');
  const second = acceptAuthorWorkResource(first, suggested, '2026-09-28T12:01:00.000Z');
  assert.deepEqual(second, first);
});

test('access lookup stays authorized and the public dialog reads persisted resources', () => {
  const route = readFileSync(new URL('../app/api/editor/author-works/access/route.ts', import.meta.url), 'utf8');
  const dialog = readFileSync(new URL('../app/components/AuthorWorksDialog.tsx', import.meta.url), 'utf8');
  assert.match(route, /getEditorAuthorization/);
  assert.match(route, /suggestAuthorWorkResources/);
  assert.match(dialog, /Continua la lettura/);
  assert.doesNotMatch(dialog, /author-works\/access|openlibrary\.org|googleapis\.com/);
});
