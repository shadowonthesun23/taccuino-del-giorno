import assert from 'node:assert/strict';
import test from 'node:test';
import type { SaintArtwork } from '../lib/saint-artwork.ts';
import {
  EDITORIAL_MEDIA_ATTRIBUTION_IDS,
  EDITORIAL_MEDIA_SECTION_IDS,
  EDITORIAL_MEDIA_STORAGE_KEY,
  getEditorialMediaDocument,
  sanitizeEditorialMediaOverrides,
  saveEditorialMediaDocument,
  type EditorialMediaOverrides,
} from '../lib/editorial-media.ts';
import {
  buildSaintArtworkCredit,
  formatSaintArtworkCredit,
  getSaintArtworkCreditAccessibleText,
} from '../lib/saint-artwork-credit.ts';

const manualImage = 'data:image/webp;base64,UklGRg==';

function manualArtwork(overrides: Partial<SaintArtwork> = {}): SaintArtwork {
  return {
    imageUrl: manualImage,
    sourceUrl: manualImage,
    title: 'Immagine di Santa Maria',
    author: '',
    license: 'Inserita manualmente',
    licenseUrl: manualImage,
    source: 'manual',
    ...overrides,
  };
}

function withLocalStorage(run: (store: Map<string, string>) => void) {
  const store = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    },
  });

  try {
    run(store);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('attribution metadata is sanitized separately from image URLs and round-trips with crops', () => {
  const overrides = sanitizeEditorialMediaOverrides({
    santi: manualImage,
    opera: 'https://example.com/existing-artwork.jpg',
    santi_artwork_author: '  Raffaello\n Sanzio  ',
    santi_artwork_title: 'Trasfigurazione',
    santi_artwork_source: 'Pinacoteca Vaticana',
    ignored: 'https://example.com/not-an-editorial-field.jpg',
  });

  assert.equal(overrides.santi, manualImage);
  assert.equal(overrides.santi_artwork_author, 'Raffaello Sanzio');
  assert.equal(overrides.santi_artwork_title, 'Trasfigurazione');
  assert.equal(overrides.santi_artwork_source, 'Pinacoteca Vaticana');
  assert.equal('ignored' in overrides, false);
  assert.equal(EDITORIAL_MEDIA_SECTION_IDS.includes('santi_artwork_author' as never), false);
  assert.deepEqual(EDITORIAL_MEDIA_ATTRIBUTION_IDS, [
    'santi_artwork_author',
    'santi_artwork_title',
    'santi_artwork_source',
  ]);

  withLocalStorage(() => {
    const document = {
      overrides,
      crops: { tavola_santi: { x: 41, y: 63, zoom: 1.4 } },
    };
    assert.equal(saveEditorialMediaDocument('2026-08-06', document), true);
    assert.deepEqual(getEditorialMediaDocument('2026-08-06'), document);

    const metadataOnly = {
      santi_artwork_author: 'Raffaello Sanzio',
      santi_artwork_title: 'Trasfigurazione',
      santi_artwork_source: 'Pinacoteca Vaticana',
    };
    assert.equal(saveEditorialMediaDocument('2026-08-07', { overrides: metadataOnly, crops: {} }), true);
    assert.deepEqual(getEditorialMediaDocument('2026-08-07').overrides, metadataOnly);
  });
});

test('legacy media overrides still load and metadata-only documents do not create public credits', () => {
  withLocalStorage((store) => {
    store.set(EDITORIAL_MEDIA_STORAGE_KEY, JSON.stringify({
      '2026-08-05': {
        overrides: {
          santi: 'https://example.com/old-saint-image.jpg',
          opera: 'https://example.com/old-artwork.jpg',
        },
        crops: { tavola_santi: { x: 50, y: 50, zoom: 1 } },
      },
      '2026-08-06': {
        overrides: { santi_artwork_author: 'Raffaello Sanzio' },
        crops: {},
      },
    }));

    assert.deepEqual(getEditorialMediaDocument('2026-08-05').overrides, {
      santi: 'https://example.com/old-saint-image.jpg',
      opera: 'https://example.com/old-artwork.jpg',
    });
    const metadataOnly = getEditorialMediaDocument('2026-08-06').overrides;
    assert.equal(buildSaintArtworkCredit(manualArtwork(), metadataOnly), null);
    assert.equal(formatSaintArtworkCredit(null).includes('Inserita manualmente'), false);
  });
});

test('manual images without meaningful attribution keep rendering without a public credit', () => {
  const overrides = sanitizeEditorialMediaOverrides({ santi: manualImage });
  const legacyManualArtwork = manualArtwork();

  assert.equal(legacyManualArtwork.imageUrl, manualImage);
  assert.equal(buildSaintArtworkCredit(legacyManualArtwork, overrides), null);
  assert.equal(formatSaintArtworkCredit(buildSaintArtworkCredit(legacyManualArtwork, overrides)), '');
  assert.equal(
    formatSaintArtworkCredit(buildSaintArtworkCredit(legacyManualArtwork, overrides)).includes(
      'Inserita manualmente · Inserita manualmente',
    ),
    false,
  );
  assert.deepEqual(sanitizeEditorialMediaOverrides({
    santi_artwork_author: 'Inserita manualmente',
    santi_artwork_title: '   ',
    santi_artwork_source: null,
  }), {});
});

test('the August 6 Raffaello credit is composed as one clean museum caption', () => {
  const overrides: EditorialMediaOverrides = {
    santi: manualImage,
    santi_artwork_author: 'Raffaello Sanzio',
    santi_artwork_title: 'Trasfigurazione',
    santi_artwork_source: 'Pinacoteca Vaticana',
  };
  const credit = buildSaintArtworkCredit(manualArtwork(), overrides);

  assert.equal(
    formatSaintArtworkCredit(credit),
    'Iconografia: Raffaello Sanzio — Trasfigurazione · Pinacoteca Vaticana',
  );
  assert.equal(
    getSaintArtworkCreditAccessibleText(credit!),
    'Iconografia: Raffaello Sanzio — Trasfigurazione · Pinacoteca Vaticana',
  );
  assert.equal(credit?.href, '');
  assert.equal(formatSaintArtworkCredit(credit).includes('Inserita manualmente'), false);
});

test('manual partial attribution omits empty values and never leaves stray separators', () => {
  const cases = [
    [{ santi_artwork_author: 'Caravaggio' }, 'Iconografia: Caravaggio'],
    [{ santi_artwork_title: 'La vocazione di San Matteo' }, 'Iconografia: La vocazione di San Matteo'],
    [{ santi_artwork_source: 'San Luigi dei Francesi' }, 'Iconografia: San Luigi dei Francesi'],
    [
      { santi_artwork_author: 'Caravaggio', santi_artwork_title: 'La vocazione di San Matteo' },
      'Iconografia: Caravaggio — La vocazione di San Matteo',
    ],
    [
      { santi_artwork_title: 'Trasfigurazione', santi_artwork_source: 'Pinacoteca Vaticana' },
      'Iconografia: Trasfigurazione · Pinacoteca Vaticana',
    ],
  ] as const;

  for (const [fields, expected] of cases) {
    const credit = buildSaintArtworkCredit(manualArtwork(), { santi: manualImage, ...fields });
    const caption = formatSaintArtworkCredit(credit);
    assert.equal(caption, expected);
    assert.doesNotMatch(caption, /(?:·\s*·|—\s*·|·\s*$)/);
  }
});

test('manual source links only to a distinct HTTPS source page', () => {
  const imageUrl = 'https://images.example.org/transfiguration.jpg';
  const sameImage = buildSaintArtworkCredit(manualArtwork({ imageUrl }), {
    santi: imageUrl,
    santi_artwork_source: imageUrl,
  });
  const sourcePage = buildSaintArtworkCredit(manualArtwork({ imageUrl }), {
    santi: imageUrl,
    santi_artwork_source: 'https://pinacoteca.example.org/opere/trasfigurazione',
  });

  assert.equal(sameImage?.href, '');
  assert.equal(sourcePage?.href, 'https://pinacoteca.example.org/opere/trasfigurazione');
});

test('Wikimedia and The Met keep their real automatic artwork metadata and source links', () => {
  const wikimedia: SaintArtwork = {
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/artwork.jpg',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Artwork.jpg',
    title: 'Madonna col Bambino',
    author: 'Pietro Perugino',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    source: 'wikimedia',
  };
  const met: SaintArtwork = {
    ...wikimedia,
    imageUrl: 'https://images.metmuseum.org/artwork.jpg',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/123',
    title: 'Saint Jerome',
    author: 'Workshop of Andrea Mantegna',
    license: 'Public Domain',
    licenseUrl: 'https://www.metmuseum.org/policies/image-resources',
    source: 'met',
  };

  const wikimediaCredit = buildSaintArtworkCredit(wikimedia, {});
  const metCredit = buildSaintArtworkCredit(met, {});
  assert.equal(
    formatSaintArtworkCredit(wikimediaCredit),
    'Iconografia: Pietro Perugino — Madonna col Bambino · Wikimedia Commons · CC BY-SA 4.0',
  );
  assert.equal(wikimediaCredit?.href, wikimedia.sourceUrl);
  assert.equal(wikimediaCredit?.licenseUrl, wikimedia.licenseUrl);
  assert.equal(
    formatSaintArtworkCredit(metCredit),
    'Iconografia: Workshop of Andrea Mantegna — Saint Jerome · The Met · Public Domain',
  );
  assert.equal(metCredit?.href, met.sourceUrl);
  assert.equal(metCredit?.licenseUrl, met.licenseUrl);
});
