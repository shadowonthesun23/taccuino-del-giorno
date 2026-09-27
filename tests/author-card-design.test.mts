import assert from 'node:assert/strict';
import test from 'node:test';
import { getAuthorSocialCardLayout } from '../app/lib/authorCardDesign.ts';

test('keeps short author cards airy and gives short quotes generous type', () => {
  const layout = getAuthorSocialCardLayout(
    'La libertà comincia quando smettiamo di avere paura.',
    'Scrittore e giornalista.',
    'Joseph Roth',
    true,
    '2 · IX · 2026',
  );

  assert.equal(layout.variant, 'airy');
  assert.equal(layout.nameMaxLines, 1);
  assert.equal(layout.quoteFontSize, 78);
  assert.equal(layout.quoteMaxLines, 4);
  assert.equal(layout.photoWidth, 520);
  assert.ok(layout.nameFontSize >= 200);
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
  assert.ok(layout.nameFontSize >= 180);
  assert.equal(layout.nameLines.length, layout.nameMaxLines);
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
  assert.ok(layout.nameMaxLines >= 3);
  assert.ok(layout.nameFontSize < 160);
  assert.ok(layout.quoteFontSize <= 50);
  assert.equal(layout.quoteMaxLines, 10);
  assert.equal(layout.photoWidth, 474);
  assert.ok(layout.descriptionFontSize >= 30);
  assert.ok(layout.quoteTop > layout.descriptionTop);
});

test('chooses a deliberate one-to-four-line composition instead of forcing every name onto two lines', () => {
  const linesFor = (name: string) => getAuthorSocialCardLayout('Una frase breve.', 'Descrizione breve.', name).nameLines;

  assert.deepEqual(linesFor('Joseph Roth'), ['Joseph Roth']);
  assert.deepEqual(linesFor('Eduardo Galeano'), ['Eduardo', 'Galeano']);
  assert.deepEqual(linesFor('Gabriel García Márquez'), ['Gabriel', 'García Márquez']);
  assert.deepEqual(linesFor('Mononym'), ['Mononym']);
});

test('gives short and medium authors title scale while adapting long names to the safe area', () => {
  const citation = 'Una citazione editoriale di media lunghezza, abbastanza ampia da usare la composizione bilanciata senza comprimere il resto della card.';
  const description = 'Scrittrice e voce importante della letteratura italiana.';
  const names = [
    'Grazia Deledda',
    'Joseph Roth',
    'Cesare Pavese',
    'Italo Calvino',
    'Alessandro Manzoni',
    'Gabriel García Márquez',
    'Gabriel García Márquez de la Serna y del mondo contemporáneo',
  ];
  const layouts = names.map((name) => getAuthorSocialCardLayout(citation, description, name, true, '27 · IX · 2026'));
  const [grazia, joseph, cesare, italo, medium, gabriel, veryLong] = layouts;

  assert.equal(grazia.nameFontSize, 209);
  assert.ok(joseph.nameFontSize >= 180);
  assert.ok(cesare.nameFontSize >= 180);
  assert.ok(italo.nameFontSize >= 180);
  assert.ok(medium.nameFontSize >= 180);
  assert.ok(gabriel.nameFontSize < Math.min(grazia.nameFontSize, joseph.nameFontSize, cesare.nameFontSize, italo.nameFontSize));
  assert.ok(veryLong.nameFontSize < gabriel.nameFontSize);
  assert.ok(gabriel.nameLines.length >= 2 && gabriel.nameLines.length <= 3);
  assert.ok(veryLong.nameLines.length >= 3 && veryLong.nameLines.length <= 4);
  assert.equal(grazia.nameTop, 410);
  assert.equal(grazia.nameWidth, 610);

  for (const layout of layouts) {
    const photoLeft = 1080 - layout.photoRight - layout.photoWidth;
    const estimatedLineWidth = Math.max(...layout.nameLines.map((line) => line.length))
      * layout.nameFontSize * 0.17;
    const nameBottom = layout.nameTop + layout.nameFontSize * layout.nameLineHeight * layout.nameLines.length;

    const availableTitleWidth = photoLeft - layout.nameLeft - 24;
    assert.ok(layout.nameLeft + estimatedLineWidth + 24 <= photoLeft);
    assert.ok(estimatedLineWidth <= availableTitleWidth + 1);
    assert.ok(nameBottom <= layout.descriptionTop - 27);
    assert.equal(layout.nameMaxLines, layout.nameLines.length);
  }
});

test('keeps missing-photo geometry deterministic while switching to initials', () => {
  const withPhoto = getAuthorSocialCardLayout('Una frase breve.', 'Poeta.', 'Ada Lovelace', true);
  const withoutPhoto = getAuthorSocialCardLayout('Una frase breve.', 'Poeta.', 'Ada Lovelace', false);

  assert.equal(withoutPhoto.photoWidth, withPhoto.photoWidth);
  assert.equal(withoutPhoto.photoHeight, withPhoto.photoHeight);
  assert.notEqual(withoutPhoto.photoAngle, withPhoto.photoAngle);
});
