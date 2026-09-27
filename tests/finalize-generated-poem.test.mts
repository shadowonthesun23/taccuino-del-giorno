import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { finalizeGeneratedPoem } from '../lib/finalize-generated-poem.ts';
import { retrievePoemFromWikisource } from '../lib/content-verifier/wikisource.ts';
import { isEligiblePoemIdentity } from '../lib/poem-eligibility.ts';

const route = readFileSync(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
const baseData = {
  tema_guida: 'mare',
  parola_giorno: { parola: 'soglia' },
  poesia: { testo: '', autore: 'Poeta', fonte: 'Opera', nota: 'Nota editoriale.' },
};

function response(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
}

function poemHtml(author = 'Poeta', lines = ['Prima linea poetica.', 'Seconda linea poetica.', 'Terza linea poetica.', 'Quarta linea poetica.', 'Quinta linea poetica.']) {
  return `<div class="author"><a href="/wiki/Autore:${author.replace(/ /gu, '_')}">${author}</a></div><div class="poem">${lines.join('<br>')}</div>`;
}

function fetchForPages(pages: Array<{ pageid: number; title: string; html: string }>) {
  return async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.searchParams.get('action') === 'query') {
      return response({ query: { pages: pages.map(({ pageid, title }) => ({ pageid, title })) } });
    }
    const pageid = Number(url.searchParams.get('pageid'));
    const page = pages.find((candidate) => candidate.pageid === pageid);
    return response({ parse: { pageid, title: page?.title ?? '', text: page?.html ?? '' } });
  };
}

test('Gemini poetry with empty testo is the accepted generation contract', () => {
  assert.match(route, /poem\.testo === ''/u);
  assert.match(route, /"poesia": \{ "testo": "",/u);
  assert.match(route, /NON proporre motti, epigrafi, citazioni poetiche o frammenti nel frontespizio/u);
});

test('Anonimo / Padre Nostro cannot be retrieved or persisted, while a named poet remains eligible', async () => {
  assert.equal(isEligiblePoemIdentity('Anonimo', 'Padre Nostro'), false);
  assert.equal(isEligiblePoemIdentity('Grazia Deledda', 'Una poesia spirituale'), true);
  const pages = [
    { pageid: 1, title: 'Padre Nostro', html: poemHtml('Anonimo') },
    { pageid: 2, title: 'Poesia autentica', html: poemHtml('Poeta reale') },
  ];
  const rejected = await retrievePoemFromWikisource({ author: 'Anonimo', source: 'Padre Nostro', theme: 'preghiera', word: '', note: '' }, { fetch: fetchForPages([pages[0]]) });
  assert.equal(rejected.status, 'unverified');
  const finalized = await finalizeGeneratedPoem({ ...baseData, poesia: { testo: '', autore: 'Anonimo', fonte: 'Padre Nostro', nota: '' } }, {
    retrievePoem: async () => ({ status: 'verified', text: 'Padre nostro...', author: 'Anonimo', source: 'Padre Nostro', sourceUrl: 'https://it.wikisource.org/wiki/Padre_Nostro', reason: 'test' }),
  });
  assert.deepEqual(finalized.poesia, { testo: '', autore: '', fonte: '', nota: '' });
  const fallback = await retrievePoemFromWikisource({ author: 'Anonimo', source: 'Padre Nostro', theme: 'memoria', word: '', note: '' }, { fetch: fetchForPages(pages) });
  assert.equal(fallback.status, 'verified');
  assert.equal(fallback.author, 'Poeta reale');
  assert.equal(fallback.source, 'Poesia autentica');
});

test('liturgical titles are excluded without excluding spiritual poetry', () => {
  for (const title of ['Padre Nostro', 'Pater Noster', 'Ave Maria', 'Credo', 'Gloria', 'Salve Regina']) {
    assert.equal(isEligiblePoemIdentity('Poeta reale', title), false);
  }
  for (const author of ['anonymous', 'autore sconosciuto', 'tradizionale', 'tradizione popolare', 'tradizione orale', 'vari', 'autori vari']) {
    assert.equal(isEligiblePoemIdentity(author, 'Poesia'), false);
  }
  assert.equal(isEligiblePoemIdentity('Poeta reale', 'Preghiera alla luna'), true);
});

test('thematic retrieval skips a liturgical title even with a named author', async () => {
  const result = await retrievePoemFromWikisource(
    { author: '', source: '', theme: 'memoria', word: '', note: '' },
    { fetch: fetchForPages([
      { pageid: 1, title: 'Ave Maria', html: poemHtml('Poeta reale') },
      { pageid: 2, title: 'Preghiera alla luna', html: poemHtml('Poeta reale') },
    ]) },
  );
  assert.equal(result.status, 'verified');
  assert.equal(result.source, 'Preghiera alla luna');
});

test('a structured Wikisource page yields an authentic excerpt and metadata', async () => {
  const lines = ['incipit lontano.', 'seconda linea.', 'terza linea.', 'onda e confine.', 'quinta linea poetica.', 'sesta linea poetica.', 'settima linea poetica.', 'ottava linea poetica.', 'nona linea poetica.', 'decima linea poetica.', 'mare profondo.', 'dodicesima linea poetica.'];
  const result = await retrievePoemFromWikisource(
    { author: 'Poeta', source: 'Opera', theme: 'mare', word: 'soglia', note: '' },
    { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html: poemHtml('Poeta', lines) }]) },
  );
  assert.equal(result.status, 'verified');
  assert.equal(result.author, 'Poeta');
  assert.equal(result.source, 'Opera');
  assert.match(result.text, /mare profondo/u);
  assert.ok(result.text.split('\n').length >= 5 && result.text.split('\n').length <= 10);
});

test('a two-line epigraph on a prose book page is not verified or persisted', async () => {
  const fetcher = fetchForPages([{ pageid: 9, title: 'Viaggio sentimentale di Yorick (1813)', html: poemHtml('Laurence Sterne', [
    'Orecchio ama pacato',
    'La Musa, e mente arguta, e cor gentile.',
  ]) }]);
  const input = { ...baseData, poesia: { testo: '', autore: 'Laurence Sterne', fonte: 'Viaggio sentimentale di Yorick (1813)', nota: 'Nota sul tema.' } };
  const candidate = await retrievePoemFromWikisource({ author: input.poesia.autore, source: input.poesia.fonte, theme: '', word: '', note: '' }, { fetch: fetcher });
  assert.equal(candidate.status, 'unverified');
  const finalized = await finalizeGeneratedPoem(input, { fetch: fetcher });
  assert.deepEqual(finalized.poesia, { testo: '', autore: '', fonte: '', nota: '' });
});

test('structured poems with two to four lines are rejected', async () => {
  for (const lineCount of [2, 3, 4]) {
    const lines = Array.from({ length: lineCount }, (_, index) => `Verso poetico numero ${index + 1}.`);
    const result = await retrievePoemFromWikisource(
      { author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' },
      { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html: poemHtml('Poeta', lines) }]) },
    );
    assert.equal(result.status, 'unverified');
  }
});

test('a five-line epigraph embedded in long prose is rejected', async () => {
  const prose = 'Questa è la narrazione in prosa di un romanzo storico. '.repeat(45);
  const html = `<div class="author"><a href="/wiki/Autore:Poeta">Poeta</a></div><p>${prose}</p><div class="epigrafe"><div class="poem">Uno.<br>Due.<br>Tre.<br>Quattro.<br>Cinque.</div></div><p>${prose}</p>`;
  const result = await retrievePoemFromWikisource({ author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' }, { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html }]) });
  assert.equal(result.status, 'unverified');
});

test('an authentic five-line poem is accepted whole', async () => {
  const result = await retrievePoemFromWikisource({ author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' }, { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html: poemHtml() }]) });
  assert.equal(result.status, 'verified');
  assert.equal(result.text.split('\n').length, 5);
});

test('a long poem chooses a complete natural stanza', async () => {
  const first = ['Primo uno.', 'Primo due.', 'Primo tre.', 'Primo quattro.', 'Primo cinque.', 'Primo sei.'];
  const second = ['Mare uno.', 'Mare due.', 'Mare tre.', 'Mare quattro.', 'Mare cinque.', 'Mare sei.'];
  const html = `<div class="author"><a href="/wiki/Autore:Poeta">Poeta</a></div><div class="poem"><p>${first.join('<br>')}</p><p>${second.join('<br>')}</p></div>`;
  const result = await retrievePoemFromWikisource({ author: 'Poeta', source: 'Opera', theme: 'mare', word: '', note: '' }, { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html }]) });
  assert.equal(result.status, 'verified');
  assert.equal(result.text, second.join('\n'));
});

test('separate poem blocks are ranked instead of selecting the first', async () => {
  const short = ['Uno.', 'Due.', 'Tre.', 'Quattro.', 'Cinque.'];
  const long = Array.from({ length: 12 }, (_, index) => `Verso autentico numero ${index + 1}.`);
  const html = `<div class="author"><a href="/wiki/Autore:Poeta">Poeta</a></div><div class="poem">${short.join('<br>')}</div><div class="poem">${long.join('<br>')}</div>`;
  const result = await retrievePoemFromWikisource({ author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' }, { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html }]) });
  assert.equal(result.status, 'verified');
  assert.match(result.text, /Verso autentico numero/u);
});

test('strict title and author must both match real Wikisource evidence', async () => {
  const wrongTitle = await retrievePoemFromWikisource({ author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' }, { fetch: fetchForPages([{ pageid: 1, title: 'Altra opera', html: poemHtml() }]) });
  assert.equal(wrongTitle.status, 'verified');
  assert.equal(wrongTitle.source, 'Altra opera');
  const wrongAuthor = await retrievePoemFromWikisource({ author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' }, { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html: poemHtml('Altro poeta') }]) });
  assert.equal(wrongAuthor.status, 'unverified');
});

test('Wikisource cleanup removes embedded CSS and visible line numbers from poem text', async () => {
  const html = '<div class="author"><a href="/wiki/Autore:Poeta">Poeta</a></div><div class="poem"><style>.mw-parser-output .numeroriga{float:right}</style><span class="pagenum">12</span>Prima linea.<br><span class="numeroriga">5</span>Seconda linea.<br><span class="noprint">numero</span>Terza linea.<br>Quarta linea.<br>Quinta linea.</div>';
  const result = await retrievePoemFromWikisource(
    { author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' },
    { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html }]) },
  );
  assert.equal(result.status, 'verified');
  assert.equal(result.text, 'Prima linea.\nSeconda linea.\nTerza linea.\nQuarta linea.\nQuinta linea.');
  assert.doesNotMatch(result.text, /mw-parser-output|numeroriga|^5/imu);
});

test('a failed title search falls back once to the author search', async () => {
  let searches = 0;
  const fetcher = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.searchParams.get('action') === 'query') {
      searches += 1;
      return searches === 1
        ? response({ query: { pages: [{ pageid: 2, title: 'Pagina non poetica' }] } })
        : response({ query: { pages: [{ pageid: 1, title: 'Opera autore' }] } });
    }
    const pageid = Number(url.searchParams.get('pageid'));
    return pageid === 2
      ? response({ parse: { pageid: 2, title: 'Pagina non poetica', text: '<div>Nessun verso qui.</div>' } })
      : response({ parse: { pageid: 1, title: 'Opera autore', text: poemHtml() } });
  };
  const result = await retrievePoemFromWikisource({ ...baseData, author: 'Poeta', source: 'Titolo assente', theme: '', word: '', note: '' }, { fetch: fetcher });
  assert.equal(result.status, 'verified');
  assert.equal(searches, 2);
});

test('strict poem retrieval still requires the proposed author', async () => {
  const result = await retrievePoemFromWikisource(
    { author: 'Poeta richiesto', source: 'Opera', theme: '', word: '', note: '' },
    { fetch: fetchForPages([{ pageid: 1, title: 'Opera', html: poemHtml('Altro poeta') }]) },
  );
  assert.equal(result.status, 'unverified');
});

test('thematic Wikisource fallback accepts the authentic linked author', async () => {
  const result = await retrievePoemFromWikisource(
    { author: 'Poeta assente', source: 'Titolo assente', theme: 'memoria', word: 'soglia', note: 'legame editoriale' },
    {
      discoverWorks: async () => [],
      fetch: async (input) => {
        const url = new URL(String(input));
        if (url.searchParams.get('action') === 'query') {
          return response({ query: { pages: [{ pageid: 4, title: 'Poesia tematica' }] } });
        }
        return response({ parse: { pageid: 4, title: 'Poesia tematica', text: poemHtml('Autore autentico', ['Memoria prima.', 'Soglia seconda.', 'Terzo verso.', 'Quarto verso.', 'Quinto verso.']) } });
      },
    },
  );
  assert.equal(result.status, 'verified');
  assert.equal(result.author, 'Autore autentico');
});

test('thematic fallback retries a single strong term after the two-term query misses', async () => {
  const queries: string[] = [];
  const result = await retrievePoemFromWikisource(
    { author: '', source: '', theme: 'memoria', word: 'soglia', note: '' },
    {
      fetch: async (input) => {
        const url = new URL(String(input));
        if (url.searchParams.get('action') === 'query') {
          const query = url.searchParams.get('gsrsearch') ?? '';
          queries.push(query);
          return query === '"memoria"' ? response({ query: { pages: [{ pageid: 6, title: 'Poesia autentica' }] } }) : response({ query: { pages: [] } });
        }
        return response({ parse: { pageid: 6, title: 'Poesia autentica', text: poemHtml('Autore autentico', ['Memoria prima.', 'Soglia seconda.', 'Terzo verso.', 'Quarto verso.', 'Quinto verso.']) } });
      },
    },
  );
  assert.deepEqual(queries, ['"memoria" OR "soglia"', '"memoria"']);
  assert.equal(result.status, 'verified');
  assert.equal(result.source, 'Poesia autentica');
  assert.equal(result.text, 'Memoria prima.\nSoglia seconda.\nTerzo verso.\nQuarto verso.\nQuinto verso.');
});

test('thematic fallback keeps recent-work exclusion and stays bounded to three queries', async () => {
  let queries = 0;
  const result = await retrievePoemFromWikisource(
    { author: '', source: '', theme: 'memoria', word: 'soglia', note: '' },
    {
      recentRecords: [{ poesia: { autore: 'Autore autentico', fonte: 'Poesia recente', testo: 'Versi già usati.' } }],
      fetch: async (input) => {
        const url = new URL(String(input));
        if (url.searchParams.get('action') === 'query') {
          queries += 1;
          return response({ query: { pages: [{ pageid: 7, title: 'Poesia recente' }] } });
        }
        return response({ parse: { pageid: 7, title: 'Poesia recente', text: poemHtml('Autore autentico') } });
      },
    },
  );
  assert.equal(queries, 3);
  assert.equal(result.status, 'unverified');
});

test('thematic Wikisource fallback rejects a page without an Autore link', async () => {
  const result = await retrievePoemFromWikisource(
    { author: '', source: '', theme: 'memoria', word: '', note: '' },
    { fetch: fetchForPages([{ pageid: 5, title: 'Indice', html: '<div class="poem">Testo poetico ma nessun autore.</div>' }]) },
  );
  assert.equal(result.status, 'unverified');
});

test('le-citazioni discovery supplies only a work hint that Wikisource resolves', async () => {
  const result = await retrievePoemFromWikisource(
    { author: 'Poeta', source: 'Titolo assente', theme: '', word: '', note: '' },
    {
      discoverWorks: async () => ['Opera scoperta'],
      fetch: async (input) => {
        const url = new URL(String(input));
        if (url.searchParams.get('action') === 'query') {
          const query = url.searchParams.get('gsrsearch') ?? '';
          return query.includes('Opera scoperta')
            ? response({ query: { pages: [{ pageid: 3, title: 'Opera scoperta' }] } })
            : response({ query: { pages: [] } });
        }
        return response({ parse: { pageid: 3, title: 'Opera scoperta', text: poemHtml('Poeta', ['Verso autentico uno.', 'Verso autentico due.', 'Verso autentico tre.', 'Verso autentico quattro.', 'Verso autentico cinque.']) } });
      },
    },
  );
  assert.equal(result.status, 'verified');
  assert.equal(result.source, 'Opera scoperta');
  assert.doesNotMatch(result.text, /testo di le-citazioni/u);
});

test('le-citazioni text is never persisted as poetry', async () => {
  const result = await finalizeGeneratedPoem(baseData, {
    discoverWorks: async () => ['Opera reale'],
    retrievePoem: async () => ({ status: 'verified', text: 'Verso Wikisource.', author: 'Poeta', source: 'Opera reale', sourceUrl: 'https://it.wikisource.org/wiki/Opera_reale', reason: 'test' }),
  });
  assert.equal(result.poesia.testo, 'Verso Wikisource.');
  assert.notEqual(result.poesia.testo, 'Testo di le-citazioni non autenticato.');
});

test('the editorial note remains when Wikisource confirms the proposed poem', async () => {
  const result = await finalizeGeneratedPoem(baseData, {
    retrievePoem: async () => ({ status: 'verified', text: 'Cinque versi da Wikisource.', author: 'Poeta', source: 'Opera', sourceUrl: 'https://it.wikisource.org/wiki/Opera', reason: 'test' }),
  });
  assert.equal(result.poesia.nota, 'Nota editoriale.');
});

test('a thematic fallback clears a note written for a different poem', async () => {
  const result = await finalizeGeneratedPoem(baseData, {
    retrievePoem: async () => ({
      status: 'verified',
      text: 'Verso autentico.',
      author: 'Altro autore',
      source: 'Altra opera',
      sourceUrl: 'https://it.wikisource.org/wiki/Altra_opera',
      reason: 'test',
    }),
  });
  assert.equal(result.poesia.autore, 'Altro autore');
  assert.equal(result.poesia.fonte, 'Altra opera');
  assert.equal(result.poesia.nota, '');
});

test('a different authentic work by the proposed author also clears the note', async () => {
  const result = await finalizeGeneratedPoem(baseData, {
    retrievePoem: async () => ({ status: 'verified', text: 'Versi autentici.', author: 'Poeta', source: 'Opera diversa', sourceUrl: 'https://it.wikisource.org/wiki/Opera_diversa', reason: 'test' }),
  });
  assert.equal(result.poesia.fonte, 'Opera diversa');
  assert.equal(result.poesia.nota, '');
});

test('zero results fail soft to an empty poem', async () => {
  const result = await finalizeGeneratedPoem(baseData, {
    retrievePoem: async () => ({ status: 'unverified', text: '', author: '', source: '', sourceUrl: null, reason: 'not_found' }),
  });
  assert.deepEqual(result.poesia, { testo: '', autore: '', fonte: '', nota: '' });
});

test('finalization still requires a named author and a nonempty source', async () => {
  const result = await finalizeGeneratedPoem(baseData, {
    retrievePoem: async () => ({ status: 'verified', text: 'Versi verificati.', author: 'Poeta reale', source: '', sourceUrl: null, reason: 'test' }),
  });
  assert.deepEqual(result.poesia, { testo: '', autore: '', fonte: '', nota: '' });
});

test('Wikisource failure leaves poetry empty without inventing verses', async () => {
  const result = await finalizeGeneratedPoem(baseData, { fetch: async () => new Response('unavailable', { status: 503 }) });
  assert.deepEqual(result.poesia, { testo: '', autore: '', fonte: '', nota: '' });
});

test('recent author and source exclude the same Wikisource work', async () => {
  const result = await retrievePoemFromWikisource(
    { author: 'Poeta', source: 'Opera', theme: '', word: '', note: '' },
    {
      recentRecords: [{ poesia: { autore: 'Poeta', fonte: 'Opera', testo: 'Estratto precedente.' } }],
      fetch: fetchForPages([{ pageid: 1, title: 'Opera', html: poemHtml() }]),
    },
  );
  assert.equal(result.status, 'unverified');
});

test('the old Gemini poetry repair is no longer called', () => {
  assert.doesNotMatch(route, /repairPoem|Repair unico poesia|parsePoemRepairPayload/u);
  assert.match(route, /discoverWorks: async \(author\)/u);
});
