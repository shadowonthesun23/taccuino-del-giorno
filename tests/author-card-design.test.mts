import assert from 'node:assert/strict';
import test from 'node:test';
import { clampText, formatAuthorCardDate, getAuthorInitials, getAuthorSocialCardLayout, splitAuthorNameForSocialCard } from '../app/lib/authorCardDesign.ts';
import { getAuthorShortPresentation } from '../lib/author-presentation.ts';
import { diderotAuthor } from './fixtures/diderot-author.ts';

test('keeps short author cards airy and gives short quotes generous type', () => {
  const layout = getAuthorSocialCardLayout(
    'La libertà comincia quando smettiamo di avere paura.',
    'Scrittore e giornalista.',
    'Joseph Roth',
    true,
    '2 · IX · 2026',
  );

  assert.equal(layout.variant, 'airy');
  assert.equal(layout.nameMaxLines, 2);
  assert.equal(layout.quoteFontSize, 78);
  assert.equal(layout.quoteMaxLines, 4);
  assert.equal(layout.photoWidth, 520);
  assert.ok(layout.nameFontSize >= 150);
});

test('keeps a short author name prominent when the description is dense', () => {
  const layout = getAuthorSocialCardLayout(
    'La libertà comincia quando smettiamo di avere paura.',
    'Nato in questo giorno nel 1894, Joseph Roth fu un prolifico scrittore e giornalista austriaco, tra le voci più acute e malinconiche della letteratura mitteleuropea del Novecento. La sua opera, profondamente segnata dalla caduta dell’Impero austro-ungarico e dall’esilio, è una commovente elegia per un mondo perduto, intrisa di nostalgia e di una lucidità disincantata nell’osservare la dissoluzione di un’epoca.',
    'Joseph Roth',
    true,
    '2 · IX · 2026',
  );

  assert.equal(layout.variant, 'compact');
  assert.ok(layout.nameFontSize >= 150);
  assert.ok(layout.nameFontSize <= 160);
});

test('reduces density progressively for long names and long quotes', () => {
  const layout = getAuthorSocialCardLayout(
    'Una citazione molto lunga che deve rimanere leggibile anche quando il contenuto del giorno occupa molte righe e richiede una composizione più compatta, senza diventare un testo microscopico o uscire dai margini della card, mantenendo però il respiro della pagina e un’attribuzione sempre separata.',
    'Una descrizione editoriale più articolata che supera la soglia prevista e deve restare un’informazione secondaria, limitata e controllata.',
    'Gabriel García Márquez de la Serna y del mondo contemporaneo',
    true,
    '27 · XII · 2026',
  );

  assert.equal(layout.variant, 'compact');
  assert.equal(layout.nameMaxLines, 2);
  assert.ok(layout.nameFontSize < 128);
  assert.ok(layout.quoteFontSize <= 50);
  assert.equal(layout.quoteMaxLines, 10);
  assert.equal(layout.photoWidth, 474);
  assert.ok(layout.descriptionFontSize >= 30);
  assert.ok(layout.quoteTop > layout.descriptionTop);
});

test('splits social author names into two deliberate levels', () => {
  assert.deepEqual(splitAuthorNameForSocialCard('Joseph Roth'), ['Joseph', 'Roth']);
  assert.deepEqual(splitAuthorNameForSocialCard('Eduardo Galeano'), ['Eduardo', 'Galeano']);
  assert.deepEqual(splitAuthorNameForSocialCard('Gabriel García Márquez'), ['Gabriel', 'García Márquez']);
  assert.deepEqual(splitAuthorNameForSocialCard('Mononym'), ['Mononym']);
});

test('keeps missing-photo geometry deterministic while switching to initials', () => {
  const withPhoto = getAuthorSocialCardLayout('Una frase breve.', 'Poeta.', 'Ada Lovelace', true);
  const withoutPhoto = getAuthorSocialCardLayout('Una frase breve.', 'Poeta.', 'Ada Lovelace', false);

  assert.equal(withoutPhoto.photoWidth, withPhoto.photoWidth);
  assert.equal(withoutPhoto.photoHeight, withPhoto.photoHeight);
  assert.notEqual(withoutPhoto.photoAngle, withPhoto.photoAngle);
});

test('a long biography no longer forces compact when its presentation is brief', () => {
  const { description, name, date, metadata, citation } = diderotAuthor;
  const presentation = getAuthorShortPresentation(description, { authorName: name, date, metadata });
  assert.equal(getAuthorSocialCardLayout(citation.testo, description, name).variant, 'compact');
  const layout = getAuthorSocialCardLayout(citation.testo, presentation, name);
  assert.equal(layout.variant, 'balanced');
  assert.equal(layout.quoteTop, 978);
  assert.equal(layout.quoteFontSize, 64);
  const shortQuote = getAuthorSocialCardLayout('Una frase breve.', presentation, name);
  assert.equal(shortQuote.variant, 'airy');
  assert.equal(shortQuote.quoteFontSize, 78);
});

test('long quotations remain contained with space for attribution above the footer', () => {
  const presentation = getAuthorShortPresentation(diderotAuthor.description, { authorName: diderotAuthor.name, date: diderotAuthor.date, metadata: diderotAuthor.metadata });
  const layout = getAuthorSocialCardLayout('Una citazione lunga e articolata da mantenere leggibile. '.repeat(7), presentation, diderotAuthor.name);
  assert.equal(layout.variant, 'compact');
  assert.equal(layout.quoteTop, 948);
  assert.equal(layout.quoteMaxChars, 420);
  const quoteBottom = layout.quoteTop + 48 + layout.quoteMaxLines * layout.quoteFontSize * layout.quoteLineHeight
    + layout.attributionGap + 2 * layout.attributionFontSize * 1.08 + 4;
  const footerTop = 1920 - layout.footerBottom - layout.footerSignatureFontSize * 0.9 - 80;
  assert.ok(quoteBottom < footerTop - 40);
});

test('a long name retains the same calculated lockup with a brief presentation', () => {
  const author = 'Gabriel García Márquez de la Serna y del mondo contemporaneo';
  const baseline = getAuthorSocialCardLayout('Una frase breve.', 'Scrittore.', author);
  const presentation = getAuthorShortPresentation('Scrittore e giornalista colombiano. Altri dettagli.', { date: '2026-10-05', metadata: diderotAuthor.metadata });
  const layout = getAuthorSocialCardLayout('Una frase breve.', presentation, author);
  for (const key of ['nameTop', 'nameWidth', 'nameFontSize', 'nameLineHeight', 'nameMaxLines', 'photoWidth', 'photoHeight'] as const) {
    assert.equal(layout[key], baseline[key]);
  }
  assert.ok(layout.nameTop + layout.nameFontSize * layout.nameLineHeight * layout.nameMaxLines < layout.descriptionTop);
});

test('layout accounts for the whole complete description even when it occupies more than four lines', () => {
  const description = 'Scrittore e giornalista italiano, autore di un corpus articolato di romanzi, racconti e saggi dedicati alla memoria del Novecento. Nato in questo giorno nel 1900.';
  const layout = getAuthorSocialCardLayout('Una frase breve.', description, 'Joseph Roth');
  const charsPerLine = Math.floor(layout.descriptionWidth / (layout.descriptionFontSize * 0.43));
  const lines = Math.ceil(description.length / charsPerLine);
  assert.ok(lines > 4);
  const descriptionBottom = layout.descriptionTop + lines * layout.descriptionFontSize * layout.descriptionLineHeight;
  assert.ok(layout.quoteTop >= descriptionBottom + 63);
  assert.equal('descriptionMaxLines' in layout, false);
});

test('pure export text, date and initials helpers retain their existing behavior', () => {
  assert.equal(formatAuthorCardDate('2026-10-05'), '5 · X · 2026');
  assert.equal(formatAuthorCardDate('invalid', 'Data salvata'), 'Data salvata');
  assert.equal(getAuthorInitials('Denis Diderot (1713–1784)'), 'DD');
  assert.equal(clampText(diderotAuthor.citation.testo, 320), diderotAuthor.citation.testo);
});
