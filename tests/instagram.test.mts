import assert from 'node:assert/strict';
import test from 'node:test';
import { composeInstagramCaption, instagramAuthorRemembrance, instagramHashtags, deduplicateInstagramHashtags, normalizeInstagramHashtag, type InstagramDay } from '../lib/social/instagram.ts';
import { INSTAGRAM_MASTER, INSTAGRAM_SLIDE, instagramSlideCrops, instagramImageGeometry, instagramFilenames } from '../lib/social/instagram-carousel.ts';
import { parseInstagramDraft, instagramDraftKey, updateInstagramDraftThought, type InstagramDraft } from '../lib/social/instagram-draft.ts';
import { instagramThoughtPrompt, validateInstagramThought } from '../lib/social/instagram-thought.ts';
import type { DatiTaccuino } from '../lib/types.ts';

const data = {
  autore_giorno: 'Grazia Deledda', breve_descrizione: 'Nata in questo giorno nel 1871, autrice.',
  citazione: { testo: 'Una frase salvata.', autore: 'Grazia Deledda', fonte: 'Fonte verificata' },
  parola_giorno: { parola: 'Attenzione', nota: 'Un tema salvato' },
  poesia: { testo: 'Un verso salvato.' }, bibbia: { testo: 'Un passo salvato.' },
  opera_giorno: { titolo: 'Titolo salvato', artista: 'Artista verificato', anno: '1889' },
} as DatiTaccuino;
const day: InstagramDay = {
  date: '2026-09-27', data,
  authorMetadata: { imageUrl: null, birthDate: '1871-09-27', deathDate: '1936-08-15', gender: 'female' },
  seasonalArtwork: {
    id: 'renoir-test', title: 'Autumn Landscape (Paysage d’automne)', ticketTitle: 'Autumn Landscape', artist: 'Pierre-Auguste Renoir', year: 'ca. 1884',
    imageUrl: '/images/seasonal/renoir-autumn-landscape.webp', collection: 'Barnes Foundation', medium: 'Olio su tela',
    sourceUrl: 'https://example.test/renoir', linkKind: 'museum', revealPosition: 'center center', ticketAlignment: 'xMidYMid', tone: 'balanced',
  },
};
const thought = 'Rileggere lentamente lascia spazio a un dettaglio che prima era sfuggito. A volte basta fermarsi su una parola per cambiare il modo di guardare la giornata.';

test('caption assembles only saved facts and inserts the supplied thought separately', () => {
  assert.equal(composeInstagramCaption(day, 'Una nota breve.'), [
    '“Una frase salvata.” — Grazia Deledda, Fonte verificata', 'Una nota breve.',
    'Oggi ricordiamo Grazia Deledda, nata il 27 settembre 1871.',
    'Opera del giorno: Autumn Landscape (Paysage d’automne), Pierre-Auguste Renoir (ca. 1884).',
    'dayatlas.vercel.app', '#DayAtlas #IlGiornoDaCustodire #GraziaDeledda #PierreAugusteRenoir #CitazioneDelGiorno',
  ].join('\n\n'));
});

test('regeneration changes only the thought, keeping all facts and hashtags identical', () => {
  assert.equal(composeInstagramCaption(day, 'Prima nota.').replace('Prima nota.', ''), composeInstagramCaption(day, 'Seconda nota.').replace('Seconda nota.', ''));
  const caption = composeInstagramCaption(day, 'Seconda nota.');
  assert.ok(caption.includes(day.seasonalArtwork!.title));
  assert.ok(caption.includes(day.seasonalArtwork!.artist));
  assert.ok(caption.includes(`(${day.seasonalArtwork!.year})`));
  assert.doesNotMatch(caption, /Titolo salvato|Artista verificato|1889/);
  assert.ok(caption.indexOf('Oggi ricordiamo') < caption.indexOf('Opera del giorno:'));
  assert.ok(caption.indexOf('Opera del giorno:') < caption.indexOf('dayatlas.vercel.app'));
  assert.equal(instagramHashtags(day).includes('#PierreAugusteRenoir'), true);
});

for (const [gender, kind, word] of [
  ['male', 'birth', 'nato'], ['female', 'birth', 'nata'], ['male', 'death', 'scomparso'], ['female', 'death', 'scomparsa'],
] as const) test(`anniversary uses ${word} for verified event and gender`, () => {
  const current: InstagramDay = { ...day, authorMetadata: { imageUrl: null, gender, birthDate: kind === 'birth' ? '1871-09-27' : null, deathDate: kind === 'death' ? '1936-09-27' : null } };
  assert.match(instagramAuthorRemembrance(current), new RegExp(`, ${word} il 27 settembre ${kind === 'birth' ? '1871' : '1936'}\\.`));
});

test('unknown gender preserves the saved formulation instead of guessing from the name', () => {
  assert.match(instagramAuthorRemembrance({ ...day, authorMetadata: { ...day.authorMetadata, gender: 'unknown' } }), /, nata il/);
  assert.match(instagramAuthorRemembrance({ ...day, data: { ...data, breve_descrizione: 'Scomparsa in questa data nel 1936, autrice.' }, authorMetadata: { ...day.authorMetadata, birthDate: null, deathDate: null, gender: 'unknown' } }), /, scomparsa il 27 settembre 1936/);
});

test('missing or incomplete biographical dates do not fabricate an anniversary', () => {
  const incomplete = { ...day, data: { ...data, breve_descrizione: '' }, authorMetadata: { ...day.authorMetadata, gender: 'unknown' as const, birthDate: '1871', deathDate: null } };
  assert.equal(instagramAuthorRemembrance(incomplete), 'Oggi ricordiamo Grazia Deledda.');
  assert.match(instagramAuthorRemembrance({ ...incomplete, authorMetadata: { ...incomplete.authorMetadata, birthDate: '1871-09-27' } }), /anniversario della nascita \(1871\)/);
});

test('missing optional information leaves no placeholders or undefined strings', () => {
  const sparse = { ...day, seasonalArtwork: null, data: { ...data, autore_giorno: '', citazione: { testo: '', autore: '', fonte: '' }, opera_giorno: null } };
  assert.equal(composeInstagramCaption(sparse), 'dayatlas.vercel.app\n\n#DayAtlas #IlGiornoDaCustodire');
  assert.equal(composeInstagramCaption({ ...day, seasonalArtwork: { ...day.seasonalArtwork!, year: '' } }).includes('()'), false);
  assert.doesNotMatch(composeInstagramCaption({ ...day, seasonalArtwork: null }), /Opera del giorno:|Titolo salvato|Artista verificato/);
});

test('hashtags remove accents, spaces and punctuation, deduplicate without regard to case', () => {
  assert.equal(normalizeInstagramHashtag('Émile Zola'), '#EmileZola');
  assert.equal(normalizeInstagramHashtag("Pierre-Auguste Renoir!"), '#PierreAugusteRenoir');
  assert.equal(normalizeInstagramHashtag('---'), '');
  assert.equal(normalizeInstagramHashtag('123'), '');
  assert.deepEqual(deduplicateInstagramHashtags(['#DayAtlas', 'dayatlas', 'Émile Zola', 'Emile-Zola', '', 'CitazioneDelGiorno']), ['#DayAtlas', '#EmileZola', '#CitazioneDelGiorno']);
  assert.equal(deduplicateInstagramHashtags(['a', 'b', 'c', 'd', 'e', 'f', 'g']).length, 6);
});

test('master and slide dimensions define adjacent exact crops with no overlap or gap', () => {
  assert.deepEqual(INSTAGRAM_MASTER, { width: 2160, height: 1350 });
  assert.deepEqual(INSTAGRAM_SLIDE, { width: 1080, height: 1350 });
  assert.deepEqual(instagramSlideCrops(), [{ x: 0, y: 0, width: 1080, height: 1350 }, { x: 1080, y: 0, width: 1080, height: 1350 }]);
  const [left, right] = instagramSlideCrops();
  assert.equal(left.x + left.width, right.x);
  assert.equal(right.x + right.width, INSTAGRAM_MASTER.width);
  assert.deepEqual(instagramFilenames(day.date), ['instagram-2026-09-27-01.jpg', 'instagram-2026-09-27-02.jpg']);
});

test('framing deterministically covers the whole master, even at extreme positions and zoom', () => {
  for (const [width, height] of [[800, 1400], [2500, 500], [2160, 1350]]) {
    for (const x of [0, 50, 100]) for (const y of [0, 50, 100]) for (const zoom of [1, 2, 3]) {
      const rect = instagramImageGeometry(width, height, { x, y, zoom });
      assert.ok(rect.x <= 0 && rect.y <= 0);
      assert.ok(rect.x + rect.width >= 2160 - 0.00001);
      assert.ok(rect.y + rect.height >= 1350 - 0.00001);
    }
  }
  assert.throws(() => instagramImageGeometry(0, 12, { x: 50, y: 50, zoom: 1 }));
});

test('manual drafts survive regeneration, automatic drafts update only with the new thought', () => {
  const manual: InstagramDraft = { version: 1, style: 'riflessivo', thought: 'Prima.', text: 'Il mio testo manuale.', manual: true };
  assert.deepEqual(updateInstagramDraftThought(manual, 'Dopo.', 'Nuova caption.'), { ...manual, thought: 'Dopo.' });
  assert.equal(updateInstagramDraftThought({ ...manual, manual: false }, 'Dopo.', 'Nuova caption.').text, 'Nuova caption.');
  assert.deepEqual(parseInstagramDraft(JSON.stringify(manual)), manual);
  assert.equal(parseInstagramDraft('{invalid'), null);
  assert.equal(parseInstagramDraft(JSON.stringify({ ...manual, version: 2 })), null);
  assert.equal(parseInstagramDraft(JSON.stringify({ ...manual, style: 'X' })), null);
  assert.notEqual(instagramDraftKey('2026-09-27'), instagramDraftKey('2026-09-28'));
});

test('thought prompt confines generation to a note and validation rejects obvious factual additions and cliches', () => {
  assert.equal(validateInstagramThought(thought, day, 'editoriale'), thought);
  assert.equal(validateInstagramThought('Troppo breve.', day, 'editoriale'), null);
  assert.equal(validateInstagramThought(`${thought} 1871`, day, 'editoriale'), null);
  assert.equal(validateInstagramThought(thought.replace('Rileggere lentamente', 'Grazia Deledda'), day, 'editoriale'), null);
  assert.equal(validateInstagramThought(thought.replace('Rileggere lentamente', 'Questa frase ci ricorda'), day, 'editoriale'), null);
  assert.equal(validateInstagramThought(`${thought} 🌞`, day, 'editoriale'), null);
  assert.equal(validateInstagramThought(`${thought} #DayAtlas`, day, 'editoriale'), null);
  const essential = 'Un dettaglio osservato con calma può restare più a lungo di una giornata raccontata per intero.';
  assert.equal(validateInstagramThought(essential, day, 'essenziale'), essential);
  assert.equal(validateInstagramThought(`${essential} Basta fermarsi.`, day, 'essenziale'), null);
  assert.match(instagramThoughtPrompt(day, 'riflessivo'), /SOLO un micro-pensiero/);
  assert.match(instagramThoughtPrompt(day, 'editoriale'), /Una frase salvata/);
  assert.match(instagramThoughtPrompt(day, 'editoriale'), /Autumn Landscape \(Paysage d’automne\)/);
  assert.doesNotMatch(instagramThoughtPrompt(day, 'editoriale'), /Titolo salvato|Artista verificato|1889/);
  assert.equal(validateInstagramThought(thought.replace('Rileggere lentamente', 'Pierre-Auguste Renoir'), day, 'editoriale'), null);
});
