import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import sharp from 'sharp';
import { resolveLocalAuthorArtwork, type LocalArtworkBridgePayload, type LocalArtworkExpectation } from '../lib/local-author-artwork.ts';

const expected: LocalArtworkExpectation = {
  dataIso: '2026-09-14',
  authorName: 'Andrea Camilleri',
  sourceUrl: 'https://example.com/andrea-camilleri.jpg',
};
const dataUrl = 'data:image/webp;base64,UklGRg==';
const bridgeSource = readFileSync(new URL('../scripts/local-author-artwork-bridge.mjs', import.meta.url), 'utf8');
const workerSource = readFileSync(new URL('../scripts/local-author-artwork-worker.mjs', import.meta.url), 'utf8');

function jsonResponse(status: number, payload: LocalArtworkBridgePayload) {
  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
    status,
  });
}

function queuedFetch(responses: Response[]) {
  const requests: Array<{ method: string; url: string; body?: string }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    requests.push({
      body: typeof init?.body === 'string' ? init.body : undefined,
      method: init?.method ?? 'GET',
      url: String(input),
    });
    const response = responses.shift();
    if (!response) throw new Error('Risposta mock esaurita.');
    return response;
  };
  return { fetchImpl, requests };
}

function validPayload(overrides: Partial<LocalArtworkBridgePayload> = {}): LocalArtworkBridgePayload {
  return {
    authorName: expected.authorName,
    data: expected.dataIso,
    dataUrl,
    sourceUrl: expected.sourceUrl,
    ...overrides,
  };
}

test('usa immediatamente il WebP parcheggiato senza chiamare generate', async () => {
  const { fetchImpl, requests } = queuedFetch([jsonResponse(200, validPayload())]);

  const result = await resolveLocalAuthorArtwork(expected, { fetchImpl });

  assert.equal(result, dataUrl);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'GET');
  assert.match(requests[0].url, /\/preview\?data=2026-09-14$/);
});

test('su preview 404 genera il ritratto e restituisce il WebP della generazione', async () => {
  const messages: string[] = [];
  const { fetchImpl, requests } = queuedFetch([
    jsonResponse(404, { error: 'Disegno non disponibile.' }),
    jsonResponse(200, validPayload()),
  ]);

  const result = await resolveLocalAuthorArtwork(expected, {
    fetchImpl,
    onGenerationStarted: () => messages.push('started'),
    onPreviewMissing: () => messages.push('missing'),
  });

  assert.equal(result, dataUrl);
  assert.deepEqual(messages, ['missing', 'started']);
  assert.equal(requests[1].method, 'POST');
  assert.deepEqual(JSON.parse(requests[1].body ?? '{}'), {
    data: expected.dataIso,
    authorName: expected.authorName,
    sourceUrl: expected.sourceUrl,
  });
});

test('su 409 attende con polling e attiva il WebP quando compare', async () => {
  const messages: string[] = [];
  const { fetchImpl, requests } = queuedFetch([
    jsonResponse(404, {}),
    jsonResponse(409, { error: 'È già in corso una generazione locale.' }),
    jsonResponse(404, {}),
    jsonResponse(200, validPayload()),
  ]);

  const result = await resolveLocalAuthorArtwork(expected, {
    fetchImpl,
    onGenerationInProgress: () => messages.push('in-progress'),
    onGenerationStarted: () => messages.push('started'),
    onPreviewMissing: () => messages.push('missing'),
    wait: async () => undefined,
  });

  assert.equal(result, dataUrl);
  assert.deepEqual(messages, ['missing', 'started', 'in-progress']);
  assert.deepEqual(requests.map(({ method }) => method), ['GET', 'POST', 'GET', 'GET']);
});

test('propaga il bridge spento come errore di rete per la UX dell’Editor', async () => {
  const fetchImpl: typeof fetch = async () => {
    throw new TypeError('fetch failed');
  };

  await assert.rejects(
    resolveLocalAuthorArtwork(expected, { fetchImpl }),
    (error: unknown) => error instanceof TypeError && error.message === 'fetch failed',
  );
});

test('propaga l’errore utile restituito da una generazione fallita', async () => {
  const { fetchImpl } = queuedFetch([
    jsonResponse(404, {}),
    jsonResponse(502, { error: 'Image Playground/Shortcuts non ha completato la generazione.' }),
  ]);

  await assert.rejects(
    resolveLocalAuthorArtwork(expected, { fetchImpl }),
    /Image Playground\/Shortcuts non ha completato la generazione/,
  );
});

for (const mismatch of [
  { sourceUrl: 'https://example.com/previous.jpg' },
  { authorName: 'Italo Calvino' },
]) {
  test(`rigenera un preview obsoleto per ${Object.keys(mismatch)[0]}`, async () => {
    const statuses: string[] = [];
    const { fetchImpl, requests } = queuedFetch([
      jsonResponse(200, validPayload(mismatch)),
      jsonResponse(200, validPayload()),
    ]);
    assert.equal(await resolveLocalAuthorArtwork(expected, {
      fetchImpl,
      onPreviewMissing: () => statuses.push('missing'),
      onGenerationStarted: (status) => statuses.push(status),
    }), dataUrl);
    assert.deepEqual(statuses, ['stale']);
    assert.deepEqual(requests.map(({ method }) => method), ['GET', 'POST']);
    assert.match(requests[1].url, /\/generate$/);
    assert.deepEqual(JSON.parse(requests[1].body ?? '{}'), {
      data: expected.dataIso, authorName: expected.authorName, sourceUrl: expected.sourceUrl,
    });
  });
}

test('rifiuta preview corrotti o con data errata senza chiamare generate', async () => {
  const mismatches: Array<Partial<LocalArtworkBridgePayload>> = [
    { data: '2026-09-13' },
    { dataUrl: 'data:image/png;base64,AAAA' },
    { dataUrl: 'data:image/webp;base64,%%%corrotto' },
    { dataUrl: 'data:image/webp;base64,%%%corrotto', sourceUrl: 'https://example.com/previous.jpg' },
    { authorName: null },
    { sourceUrl: null },
    { sourceUrl: 'not-a-url' },
  ];

  for (const mismatch of mismatches) {
    const { fetchImpl, requests } = queuedFetch([jsonResponse(200, validPayload(mismatch))]);
    await assert.rejects(
      resolveLocalAuthorArtwork(expected, { fetchImpl }),
      /non corrisponde|WebP valido|payload senza autore/,
    );
    assert.equal(requests.length, 1);
  }
});

test('un risultato generate con identità obsoleta resta un errore', async () => {
  const { fetchImpl } = queuedFetch([
    jsonResponse(200, validPayload({ sourceUrl: 'https://example.com/previous.jpg' })),
    jsonResponse(200, validPayload({ authorName: 'Italo Calvino' })),
  ]);
  await assert.rejects(resolveLocalAuthorArtwork(expected, { fetchImpl }), /non corrisponde/);
});

test('il polling dopo 409 ignora il vecchio preview finché arriva quello corrispondente', async () => {
  const { fetchImpl, requests } = queuedFetch([
    jsonResponse(200, validPayload({ authorName: 'Italo Calvino' })),
    jsonResponse(409, {}),
    jsonResponse(200, validPayload({ sourceUrl: 'https://example.com/previous.jpg' })),
    jsonResponse(200, validPayload()),
  ]);
  assert.equal(await resolveLocalAuthorArtwork(expected, { fetchImpl, wait: async () => undefined }), dataUrl);
  assert.deepEqual(requests.map(({ method }) => method), ['GET', 'POST', 'GET', 'GET']);
});

test('un preview HTTP non 404 resta un errore senza generate', async () => {
  const { fetchImpl, requests } = queuedFetch([jsonResponse(502, { error: 'WebP locale corrotto.' })]);
  await assert.rejects(resolveLocalAuthorArtwork(expected, { fetchImpl }), /WebP locale corrotto/);
  assert.equal(requests.length, 1);
});

test('un payload JSON corrotto resta un errore senza generate', async () => {
  for (const body of ['null', '[]', '{invalid-json']) {
    const { fetchImpl, requests } = queuedFetch([new Response(body, { status: 200 })]);
    await assert.rejects(resolveLocalAuthorArtwork(expected, { fetchImpl }), /payload non valido|WebP valido/);
    assert.equal(requests.length, 1);
  }
});

test('un timeout di preview resta un errore senza generate', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async (_input, init) => {
    calls++;
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    });
  };
  await assert.rejects(resolveLocalAuthorArtwork(expected, { fetchImpl, previewTimeoutMs: 5 }), /ricerca.*tempo massimo/);
  assert.equal(calls, 1);
});

test('non accetta la foto sorgente come risultato del disegno', async () => {
  const sourceDataUrl = 'data:image/webp;base64,UklGRk==';
  const sourceExpected = { ...expected, sourceUrl: sourceDataUrl };
  const { fetchImpl } = queuedFetch([jsonResponse(200, {
    ...validPayload(),
    dataUrl: sourceDataUrl,
    sourceUrl: sourceDataUrl,
  })]);

  await assert.rejects(
    resolveLocalAuthorArtwork(sourceExpected, { fetchImpl }),
    /foto sorgente invece del WebP generato/,
  );
});

test('bridge e worker trasportano la sorgente corrente e accettano gli upload incorporati', () => {
  assert.match(bridgeSource, /TACCUINO_ARTWORK_REQUEST_PATH/);
  assert.match(bridgeSource, /JSON\.stringify\(\{ data: date, authorName, sourceUrl \}\)/);
  assert.match(workerSource, /payload\.editorial_media\.autore_source/);
  assert.match(workerSource, /sourceUrl\.startsWith\('data:image\/'\)/);
  assert.match(workerSource, /previousState\.sourceSha256 === sourceInfo\.sha256/);
});

test('il bridge distingue un disegno assente da JSON o WebP realmente corrotti', async () => {
  // Execute the bridge's actual preview handler without binding its port or starting a worker.
  const reader = bridgeSource.slice(bridgeSource.indexOf('class ArtworkNotAvailableError'), bridgeSource.indexOf('async function handleGenerate'));
  const preview = bridgeSource.slice(bridgeSource.indexOf('async function handlePreview'), bridgeSource.indexOf('const server = createServer'));
  const workDir = '/tmp/artwork-bridge-test';
  const outputPath = `${workDir}/${expected.dataIso}/output/author.webp`;
  const state = { status: 'success', outputPath, authorName: expected.authorName, sourceUrl: expected.sourceUrl };
  const realWebp = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffffff' } }).webp().toBuffer();
  const cases = [
    { state: JSON.stringify(state), output: realWebp, status: 200 },
    { state: JSON.stringify(state), output: Buffer.from('not a WebP'), status: 502 },
    { state: '{corrupt-json', output: realWebp, status: 502 },
    { state: 'null', output: realWebp, status: 502 },
    { state: JSON.stringify({ ...state, outputPath: '/outside/output.webp' }), output: realWebp, status: 502 },
    { state: JSON.stringify({ ...state, status: 'failed' }), output: realWebp, status: 404 },
    { state: undefined, output: realWebp, status: 404 },
  ];
  for (const fixture of cases) {
    let status = 0;
    const handlePreview = runInNewContext(`${reader}\n${preview}\nhandlePreview`, {
      Error, URL, path, sharp, WORK_DIR: workDir, HOST: '127.0.0.1', PORT: 43127, MAX_DATA_URL_LENGTH: 700_000,
      isValidIsoDate: (value: string) => value === expected.dataIso,
      readFile: async (file: string) => {
        if (file === outputPath) return fixture.output;
        if (fixture.state === undefined) throw Object.assign(new Error('Missing'), { code: 'ENOENT' });
        return fixture.state;
      },
      sendJson: (_response: unknown, code: number) => { status = code; },
    });
    await handlePreview({ url: `/preview?data=${expected.dataIso}` }, {}, '');
    assert.equal(status, fixture.status);
  }
});
