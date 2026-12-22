import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  extractCei2008Verses,
  fetchCei2008Passage,
  parseCei2008Reference,
  type Cei2008PassageResult,
} from '../lib/cei2008.ts';
import { finalizeGeneratedBible } from '../lib/finalize-generated-bible.ts';
import { buildDailyFigureSeedPrompt, DAILY_FIGURE_EDITORIAL_RULES } from '../lib/daily-figure.ts';

const fixture = () => readFile(
  new URL('./fixtures/cei2008-proverbi-2.html', import.meta.url),
  'utf8',
);

test('a valid reference replaces generated text with ordered CEI 2008 verses', async () => {
  const html = await fixture();
  const generated = {
    bibbia: {
      testo: 'Questo testo Gemini è falso e non deve sopravvivere.',
      fonte: 'Proverbi 2,1-2',
      nota: 'Nota editoriale conservata.',
    },
  };

  const finalized = await finalizeGeneratedBible(generated, {
    fetch: async () => new Response(html, { status: 200 }),
  });

  assert.match(finalized.bibbia.testo, /Figlio mio/u);
  assert.match(finalized.bibbia.testo, /tendendo il tuo orecchio/u);
  assert.doesNotMatch(finalized.bibbia.testo, /testo Gemini|navigazione|altra traduzione/u);
  assert.equal(finalized.bibbia.fonte, 'Proverbi 2,1-2 — CEI 2008');
  assert.equal(finalized.bibbia.nota, 'Nota editoriale conservata.');
});

test('a normalizable reference with typographic dash retrieves CEI 2008', async () => {
  const html = await fixture();
  const passage = await fetchCei2008Passage('Proverbi 2, 1–2 (CEI 2008)', {
    fetch: async () => new Response(html, { status: 200 }),
  });

  assert.equal(passage.ok, true);
  if (passage.ok) {
    assert.equal(passage.reference, 'Proverbi 2,1-2');
    assert.deepEqual(passage.verses.map((verse) => verse.number), [1, 2]);
    assert.equal(passage.sourceName, 'BibbiaEdu — CEI 2008');
  }
});

test('failed retrieval keeps the generated content and warns instead of aborting', async () => {
  let attempts = 0;
  const warnings: string[] = [];
  const failedPassage: Cei2008PassageResult = {
    ok: false,
    reference: null,
    text: null,
    verses: [],
    sourceUrl: null,
    sourceName: 'BibbiaEdu — CEI 2008',
    error: { code: 'invalid_reference', message: 'Riferimento non valido.' },
  };

  const finalized = await finalizeGeneratedBible(
    { bibbia: { testo: '', fonte: 'riferimento inventato', nota: 'Nota conservata.' } },
    {
      fetchPassage: async () => { attempts += 1; return failedPassage; },
      onWarning: (warning) => warnings.push(warning),
    },
  );

  // The day still saves (persistence path stays reachable) with the
  // generated bible content untouched and no false CEI attribution.
  assert.equal(finalized.bibbia.testo, '');
  assert.equal(finalized.bibbia.fonte, 'riferimento inventato');
  assert.equal(finalized.bibbia.nota, 'Nota conservata.');
  assert.equal(attempts, 1, 'a non-transient failure is not retried');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /invalid_reference/u);
});

test('incomplete verse ranges fail structurally', async () => {
  const html = await fixture();
  const passage = await fetchCei2008Passage('Proverbi 2,1-4', {
    fetch: async () => new Response(html, { status: 200 }),
  });

  assert.equal(passage.ok, false);
  if (!passage.ok) {
    assert.equal(passage.error.code, 'source_structure_error');
    assert.equal(passage.error.message, 'missing_structured_verse_4');
  }
});

test('an unexpected DOM or different edition fails structurally', async () => {
  const wrongDom = '<html><body class="content-CEI2008 book-Pr chapter-99"><p>Testo ambiguo</p></body></html>';
  const passage = await fetchCei2008Passage('Proverbi 2,1', {
    fetch: async () => new Response(wrongDom, { status: 200 }),
  });

  assert.equal(passage.ok, false);
  if (!passage.ok) {
    assert.equal(passage.error.code, 'source_structure_error');
    assert.equal(passage.error.message, 'source_identity_or_version_mismatch');
  }
});

test('an ambiguous duplicate verse fails structurally', async () => {
  const html = (await fixture()).replace(
    '</div>\n    <section class="other-translation">',
    '<span class="verse"><span class="text-to-speech"><sup><span class="verse_number">2</span></sup>Duplicato ambiguo.</span></span></div>\n    <section class="other-translation">',
  );
  const passage = await fetchCei2008Passage('Proverbi 2,2', {
    fetch: async () => new Response(html, { status: 200 }),
  });

  assert.equal(passage.ok, false);
  if (!passage.ok) {
    assert.equal(passage.error.code, 'source_structure_error');
    assert.equal(passage.error.message, 'ambiguous_structured_verse_2');
  }
});

test('an HTTP failure is structured, retried once, then falls back softly', async () => {
  const result = await fetchCei2008Passage('Proverbi 2,1', {
    fetch: async () => new Response('upstream unavailable', { status: 503 }),
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error.code, 'http_error');

  let attempts = 0;
  const warnings: string[] = [];
  const finalized = await finalizeGeneratedBible(
    { bibbia: { testo: '', fonte: 'Proverbi 2,1', nota: 'Nota conservata.' } },
    {
      fetchPassage: async () => { attempts += 1; return result; },
      retryDelayMs: 0,
      onWarning: (warning) => warnings.push(warning),
    },
  );

  assert.equal(attempts, 2, 'a transient HTTP failure gets exactly one retry');
  assert.equal(finalized.bibbia.testo, '');
  assert.equal(finalized.bibbia.fonte, 'Proverbi 2,1');
  assert.doesNotMatch(finalized.bibbia.fonte, /CEI 2008/u);
  assert.equal(finalized.bibbia.nota, 'Nota conservata.');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /http_error/u);
});

test('a CEI timeout on the first attempt can still succeed on retry', async () => {
  const html = await fixture();
  let attempts = 0;
  const finalized = await finalizeGeneratedBible(
    { bibbia: { testo: '', fonte: 'Proverbi 2,1-2' } },
    {
      retryDelayMs: 0,
      fetch: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('The operation was aborted due to timeout');
        return new Response(html, { status: 200 });
      },
    },
  );

  assert.equal(attempts, 2);
  assert.match(finalized.bibbia.testo, /Figlio mio/u);
  assert.equal(finalized.bibbia.fonte, 'Proverbi 2,1-2 — CEI 2008');
});

test('the parser excludes headings, notes, navigation and verse numbers', async () => {
  const html = await fixture();
  const reference = parseCei2008Reference('Proverbi 2,1-2');
  assert.ok(reference);
  const extracted = extractCei2008Verses(html, reference);
  assert.equal(extracted.ok, true);
  if (extracted.ok) {
    assert.deepEqual(extracted.verses.map((verse) => verse.number), [1, 2]);
    assert.doesNotMatch(extracted.text, /2,1-10|sapienza è dono|capitolo 99|altra traduzione/u);
  }
});

test('the CEI reference parser accepts partial final verses and edition suffixes', () => {
  const validReferences = [
    '1 Corinzi 13,4-8a',
    '1 Corinzi 13,4–8a',
    '1 Corinzi 13,4-8b',
    '1 Corinzi 13,4-8a — CEI',
    '1 Corinzi 13,4-8a — CEI 2008',
    '1 Corinzi 13,4-8a (CEI 2008)',
    '1 Corinzi 13,4-8a CEI 2008',
  ];
  for (const reference of validReferences) {
    assert.deepEqual(parseCei2008Reference(reference), {
      testament: 'nt', slug: '1Cor', name: '1 Corinzi', chapter: 13, verseStart: 4, verseEnd: 8,
    }, reference);
  }
  for (const reference of [
    '1 Corinzi 13,4-8x nonsense',
    '1 Corinzi zero,4-8a',
    '1 Corinzi 13,8-4a',
    'Un libro inventato 13,4-8a — CEI',
  ]) {
    assert.equal(parseCei2008Reference(reference), null, reference);
  }
});

test('the route finalizes CEI after Gemini and before the only upsert', async () => {
  const route = await readFile(
    new URL('../app/api/generate/route.ts', import.meta.url),
    'utf8',
  );
  const geminiSdkCalls = route.match(/\.generateContent\(/gu) ?? [];
  const finalizationIndex = route.indexOf('await finalizeGeneratedBible(generatedData');
  const upsertIndex = route.indexOf(".from('contenuti_giornalieri').upsert(");

  assert.equal(geminiSdkCalls.length, 1);
  assert.ok(finalizationIndex > route.indexOf('if (!generatedData)'));
  assert.ok(upsertIndex > finalizationIndex);
  assert.equal(route.indexOf(".from('contenuti_giornalieri').upsert(", upsertIndex + 1), -1);
});

test('the route retrieves Wikiquote before editorial generation and never finalizes the quote late', async () => {
  const route = await readFile(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  const retrievalIndex = route.indexOf('await retrieveEarlyEditorialQuotes(');
  const promptIndex = route.indexOf('CITAZIONI AUTENTICHE DISPONIBILI:');
  const editorialGenerationIndex = route.indexOf("'Generazione editoriale quote-first Gemini...'");
  const quoteInjectionIndex = route.indexOf('injectSelectedEditorialQuote(');
  const bibleFinalizationIndex = route.indexOf('await finalizeGeneratedBible(generatedData');

  assert.ok(retrievalIndex >= 0);
  assert.ok(promptIndex > retrievalIndex);
  assert.ok(editorialGenerationIndex > promptIndex);
  assert.ok(quoteInjectionIndex > editorialGenerationIndex);
  assert.ok(bibleFinalizationIndex > quoteInjectionIndex);
  assert.doesNotMatch(route, /finalizeGeneratedQuote|finalizeAuthenticatedContent|finalizeWithWikiquoteRecovery/u);
});

test('the generation contract persists an optional guide theme and editorial coherence rules', async () => {
  const route = await readFile(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  assert.match(route, /tema_guida/);
  assert.match(route, /5-10 versi/);
  assert.match(route, /tema_guida[\s\S]{0,220}Bibbia/);
  assert.doesNotMatch(route, /tema_guida: _temaGuida/);
  assert.match(route, /tema_guida: normalizeGuidingTheme\(finalizedData.tema_guida\)/);
});

test('the author seed prompt compares candidates without changing deterministic validation', async () => {
  const route = await readFile(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  const prompt = buildDailyFigureSeedPrompt('2026-10-09', '9 ottobre', '',
    [{ date: '2026-10-08', name: 'Figura precedente' }],
    [{ name: 'Figura rifiutata' }]);

  assert.match(prompt, /Confronta i migliori candidati della data prima di scegliere/u);
  assert.match(prompt, /1\. Importanza culturale[\s\S]*2\. Legame certo[\s\S]*3\. Figura mai utilizzata prima[\s\S]*4\. Qualità e verificabilità delle fonti/u);
  assert.match(prompt, /5\. Citazione autentica[\s\S]*6\. Possibilità di un tema coerente/u);
  assert.match(prompt, /Nascita o morte devono cadere esattamente il 9 ottobre/u);
  assert.match(prompt, /2026-10-08: Figura precedente/u);
  assert.match(prompt, /Figura rifiutata/u);
  assert.match(prompt, /Il tema non esiste ancora: non scegliere la figura per adattarla a un tema preconcetto/u);
  assert.match(DAILY_FIGURE_EDITORIAL_RULES, /Nessuna categoria ha una preferenza automatica/u);
  const forcedPrompt = buildDailyFigureSeedPrompt('2026-10-09', '9 ottobre', 'Figura imposta');
  assert.match(forcedPrompt, /Usa ESATTAMENTE la figura imposta: Figura imposta/u);
  assert.match(route, /buildDailyFigureSeedPrompt\(dataIso, dataDiOggiStr, forcedAuthor/);
  assert.match(route, /if \(forcedAuthor\)/u);
  assert.match(route, /normalizeEditorialValue\(generatedAuthor\) !== normalizeEditorialValue\(forcedAuthor\)/);
  assert.equal((route.match(/\.generateContent\(/gu) ?? []).length, 1);
});
