import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fetchLeCitazioniCandidates, parseLeCitazioniAuthorPage } from '../lib/content-verifier/le-citazioni.ts';
import { prepareEditorialQuoteCandidates, retrieveEarlyEditorialQuotes } from '../lib/editorial-quote-candidates.ts';
import type { QuoteCandidate } from '../lib/content-verifier/types.ts';
import { sanitizeQuoteSource } from '../lib/content-verifier/quote-source.ts';

const base = new URL('./fixtures/', import.meta.url);
const fixture = async (name: string) => readFile(new URL(name, base), 'utf8');
const response = (body: string, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html' } });

test('source cleanup preserves bibliography and removes ISBN and DOM data in parsing and final injection', () => {
  const dirty = 'Origine: Da La fuga in Egitto, Ilisso, Nuoro, 2008, p. 91. ISBN 978-88-6202-041-1 { "target": "#quote-note-343295" }';
  const expected = 'Da La fuga in Egitto, Ilisso, Nuoro, 2008, p. 91.';
  assert.equal(sanitizeQuoteSource(dirty), expected);
  assert.equal(sanitizeQuoteSource(expected), expected);
  assert.equal(sanitizeQuoteSource('Origine: Opera, Editore, 2008, p. 4. { "meta": { "target": "#quote-note-1" } }'), 'Opera, Editore, 2008, p. 4.');
  const html = `<h1>Frasi di Grazia Deledda</h1><div class="quote-body"><div class="blockquote"><p class="blockquote-text"><a href="/frasi/1/" data-quote-content>Citazione autentica, integra e sufficientemente lunga.</a></p><p class="blockquote-origin"><a href="/autori/grazia-deledda/">Grazia Deledda</a></p><div class="blockquote-footnote">${dirty}</div></div></div>`;
  const parsed = parseLeCitazioniAuthorPage(html, 'Grazia Deledda', 'https://le-citazioni.it/autori/grazia-deledda/');
  assert.equal(parsed.candidates[0].source, expected);
});

test('parses Samuel Johnson, preserves quote URL/source, filters warnings and exposes limited pagination', async () => {
  const html = await fixture('le-citazioni-samuel-johnson.html');
  const parsed = parseLeCitazioniAuthorPage(html, 'Samuel Johnson', 'https://le-citazioni.it/autori/samuel-johnson/');
  assert.equal(parsed.hasNextPage, true);
  assert.equal(parsed.candidates.length, 1);
  assert.deepEqual(parsed.candidates[0], {
    author: 'Samuel Johnson',
    text: '“La verità cresce quando la cerchiamo con pazienza.”',
    source: 'The Rambler, No. 12',
    sourceUrl: 'https://le-citazioni.it/frasi/1-verita/',
    provider: 'le-citazioni',
  });
  assert.throws(() => parseLeCitazioniAuthorPage(html, 'Autore diverso', 'https://le-citazioni.it/autori/samuel-johnson/'), /autore diverso/u);
});

test('parses William Carlos Williams and excludes an unreviewed translation', async () => {
  const html = await fixture('le-citazioni-william-carlos-williams.html');
  const parsed = parseLeCitazioniAuthorPage(html, 'William Carlos Williams', 'https://le-citazioni.it/autori/william-carlos-williams/');
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.candidates[0].source, 'Spring and All (1923)');
});

test('fetches at most two le-citazioni pages and resolves the direct author slug', async () => {
  const first = await fixture('le-citazioni-samuel-johnson.html');
  const second = await fixture('le-citazioni-samuel-johnson-page-2.html');
  const urls: string[] = [];
  const result = await fetchLeCitazioniCandidates('Samuel Johnson', {
    fetch: async (input) => {
      const url = input.toString();
      urls.push(url);
      return response(url.includes('?page=2') ? second : first);
    },
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.pagesFetched, 2);
    assert.equal(result.candidates.length, 2);
  }
  assert.deepEqual(urls, [
    'https://le-citazioni.it/autori/samuel-johnson/',
    'https://le-citazioni.it/autori/samuel-johnson/?page=2',
  ]);
});

function wiki(text: string, source: string | null = null): QuoteCandidate {
  return { author: 'Samuel Johnson', text, source, sourceUrl: 'https://it.wikiquote.org/wiki/Samuel_Johnson', provider: 'wikiquote' };
}

test('merges independent providers, deduplicates conservatively and prefers documented metadata then Wikiquote', () => {
  const duplicate = 'Una citazione identica con abbastanza parole per il test';
  const prepared = prepareEditorialQuoteCandidates([
    { ...wiki(duplicate), source: null },
    { ...wiki(duplicate), source: 'Opera precisa' },
    { author: 'Samuel Johnson', text: duplicate.toUpperCase(), source: 'Fonte le-citazioni', sourceUrl: 'https://le-citazioni.it/frasi/1/', provider: 'le-citazioni' },
    { ...wiki('Un candidato indipendente con parole sufficienti per entrare nel pool'), source: 'Wikiquote opera' },
  ]);
  assert.equal(prepared.length, 2);
  assert.equal(prepared[0].source, 'Opera precisa');
  assert.equal(prepared[0].provider, 'wikiquote');
});

test('keeps the existing 48-candidate cap and length boundaries for the common pool', () => {
  const candidates = Array.from({ length: 60 }, (_, index) => wiki(`Questa è la citazione numero ${index} con parole sufficienti per il limite`));
  assert.equal(prepareEditorialQuoteCandidates(candidates).length, 48);
  assert.equal(prepareEditorialQuoteCandidates([wiki('Una due tre')]).length, 0);
  assert.equal(prepareEditorialQuoteCandidates([wiki(`${'parola '.repeat(46).trim()}`)]).length, 0);
});

test('one source may fail, both empty trigger no_candidates, and le-citazioni prevents author recovery', async () => {
  const valid = { ok: true as const, requestedAuthor: 'Samuel Johnson', resolvedAuthor: 'Samuel Johnson', pageFound: true as const, sourceUrl: 'https://le-citazioni.it/autori/samuel-johnson/', sourceName: 'le-citazioni.it', pagesFetched: 1, candidates: [wiki('Una citazione valida e abbastanza lunga arriva dall altra fonte')] .map((candidate) => ({ ...candidate, provider: 'le-citazioni' as const })) };
  let recoveries = 0;
  const output = await retrieveEarlyEditorialQuotes({ autore_giorno: 'Samuel Johnson', breve_descrizione: 'Descrizione' }, {
    fetchCandidates: async () => [{ ok: false, requestedAuthor: 'Samuel Johnson', resolvedAuthor: null, pageFound: false, sourceUrl: 'https://it.wikiquote.org/wiki/Samuel_Johnson', sourceName: 'Wikiquote', candidates: [], error: { code: 'http_error' as const, message: 'offline' } }, valid],
    recoverAuthor: async () => { recoveries += 1; return { autore_giorno: 'Altro', breve_descrizione: 'Altro' }; },
  });
  assert.equal(output.quotes.length, 1);
  assert.equal(recoveries, 0);

  await assert.rejects(() => retrieveEarlyEditorialQuotes({ autore_giorno: 'Vuoto', breve_descrizione: '' }, {
    fetchCandidates: async () => [
      { ...valid, requestedAuthor: 'Vuoto', candidates: [] },
      { ...valid, requestedAuthor: 'Vuoto', candidates: [] },
    ],
    recoverAuthor: async () => ({ autore_giorno: 'Secondo', breve_descrizione: '' }),
  }), /Nessuna citazione/u);
});
