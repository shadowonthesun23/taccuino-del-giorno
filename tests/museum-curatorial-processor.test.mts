import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EMPTY_SEASONAL_ARTWORK_CONFIG, getAllSeasonalArtworkCatalog } from '../lib/seasonal-artwork.ts';
import { validateMuseumCuratorialImport } from '../lib/museum-curatorial-archive.ts';
import { MUSEUM_PILOT_IDS, createMemorySourceCache, createMuseumSourceClient, createVerifiedCuratorialBundle, extractMuseumDocument, prepareCuratorialProposal, robotsAllows, type CuratorialProposal, type SourceResult, type VisualProof } from '../lib/museum-curatorial-processor.ts';

const catalog = getAllSeasonalArtworkCatalog(EMPTY_SEASONAL_ARTWORK_CONFIG);
const artwork = (id: string) => catalog.find((entry) => entry.id === id)!;
const result = (url: string, body: string): SourceResult => ({ url, body, status: 200, fetchedAt: 1000, error: null });
const fixture = {
  louvre: '<h1>L’Automne</h1><div class="notice__fullcartel"><dd>Nicolas Poussin. Grappe de raisin géante de la terre de Canaan.</dd></div>',
  thyssen: '<h1>Autumn</h1><div id="rs_artwork_description"><p>Frederic Edwin Church. A large tree on the left and a single rock on the right bank are shown. Colours are reflected in the waters of the river.</p></div>',
  courtauld: '<main><h1>Autumn Effect at Argenteuil</h1><div>Claude Monet</div><h2 class="full_record_data_caption">Label Text</h2><div class="full_record_data_value">Orange leaves contrast with the blue water. Thick parallel lines describe it. Texturing involves scratching the paint with the handle.</div></main>',
};
function fakeClient(body: string, status = 200) {
  return createMuseumSourceClient({ intervalMs: 0, pause: async () => {}, fetch: async (url) => new Response(String(url).endsWith('/robots.txt') ? 'User-agent: *\nAllow: /' : body, { status: String(url).endsWith('/robots.txt') ? 200 : status }) });
}

test('sample resolves exactly five existing ids and never includes approved prototypes', () => {
  assert.equal(MUSEUM_PILOT_IDS.length, 5);
  for (const id of MUSEUM_PILOT_IDS) assert.ok(artwork(id));
  const approved = JSON.parse(readFileSync(new URL('../docs/examples/museum-curatorial-details.v1.json', import.meta.url), 'utf8')) as { details: Array<{ artworkId: string }> };
  assert.ok(approved.details.every((record) => !MUSEUM_PILOT_IDS.some((id) => id === record.artworkId)));
});

test('the real documentary report stays separate from imports and binds the five existing images', () => {
  const report = JSON.parse(readFileSync(new URL('../docs/examples/museum-curatorial-proposals.v1.json', import.meta.url), 'utf8')) as {
    pilotReportVersion: number; requests: number; importableRecords: number; importableBundle: null;
    proposals: Array<CuratorialProposal & { importable: boolean; referenceImage: { src: string; sha256: string } }>;
  };
  assert.equal(report.pilotReportVersion, 1);
  assert.equal(report.requests, 0);
  assert.equal(report.importableRecords, 0);
  assert.equal(report.importableBundle, null);
  assert.deepEqual(report.proposals.map((proposal) => proposal.artwork.id), [...MUSEUM_PILOT_IDS]);
  assert.equal(report.proposals.filter((proposal) => proposal.candidate).length, 3);
  assert.ok(validateMuseumCuratorialImport(report, catalog, []).errors.length > 0);
  for (const proposal of report.proposals) {
    assert.equal(proposal.importable, false);
    assert.equal(proposal.localization.state, 'unavailable');
    assert.equal(proposal.referenceImage.src, artwork(proposal.artwork.id).imageUrl);
    const bytes = readFileSync(new URL(`../public${proposal.referenceImage.src}`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), proposal.referenceImage.sha256);
    if (proposal.candidate) assert.ok(proposal.sources.some((source) => source.url === proposal.candidate!.sourceUrl && source.status === 200 && !source.error && source.sha256));
  }
});

test('robots honors specific agent groups, longest match, wildcard, query and allow ties', () => {
  const url = new URL('https://collections.louvre.fr/en/ark:/123?mode=pdf');
  assert.equal(robotsAllows('User-agent: *\nDisallow: /', url), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /\nUser-agent: DayAtlasCuratorialPilot\nAllow: /en/', url), true);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /*?mode=pdf$', url), false);
  assert.equal(robotsAllows('User-agent: *\nDisallow: /en/\nAllow: /en/', url), true);
  assert.equal(robotsAllows('User-agent: unrelated\nDisallow: /', url), true);
});

test('403 and repeat processing use a negative cache without retrying or returning challenge HTML', async () => {
  const calls: string[] = [];
  const client = createMuseumSourceClient({ intervalMs: 0, fetch: async (url) => {
    calls.push(String(url)); return new Response(String(url).endsWith('/robots.txt') ? '' : 'challenge', { status: String(url).endsWith('/robots.txt') ? 200 : 403 });
  } });
  const url = artwork('goya-vendimia-otono').sourceUrl;
  const first = await client.retrieve(url), second = await client.retrieve(url);
  assert.equal(first.error, 'http_403'); assert.equal(first.body, ''); assert.equal(second.cacheHit, true);
  assert.equal(calls.length, 2); assert.equal(client.requestCount(), 2);
});

test('blocked or unavailable robots fail closed before the artwork is requested', async () => {
  for (const status of [403, 429, 503, 200]) {
    let calls = 0;
    const client = createMuseumSourceClient({ intervalMs: 0, fetch: async () => { calls++; return new Response('User-agent: *\nDisallow: /', { status }); } });
    const response = await client.retrieve(artwork('poussin-automne').sourceUrl);
    assert.equal(calls, 1);
    assert.equal(response.error, status === 200 ? 'robots_disallow' : `robots_unavailable:http_${status}`);
  }
});

test('missing robots permits a GET; redirects and unsupported destinations are never followed', async () => {
  const calls: string[] = [];
  const client = createMuseumSourceClient({ intervalMs: 0, fetch: async (url, options) => {
    assert.equal(options?.redirect, 'manual'); assert.equal(options?.method, 'GET');
    calls.push(String(url)); return String(url).endsWith('/robots.txt') ? new Response('', { status: 404 }) : new Response('', { status: 302, headers: { location: 'https://example.com/private' } });
  } });
  assert.equal((await client.retrieve(artwork('poussin-automne').sourceUrl)).error, 'redirect_not_followed');
  for (const url of ['http://127.0.0.1', 'https://example.com', 'https://user:password@collections.louvre.fr/x']) {
    assert.equal((await client.retrieve(url)).error, 'unsupported_source');
  }
  assert.equal((await client.retrieve('https://collections.louvre.fr:444/x')).error, 'unsupported_source');
  assert.equal(calls.length, 2);
});

test('timeouts and oversize streams are bounded and cached', async () => {
  const timeout = createMuseumSourceClient({ timeoutMs: 5, intervalMs: 0, fetch: async (_url, options) => new Promise((_resolve, reject) => options?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })) });
  assert.equal((await timeout.retrieve(artwork('poussin-automne').sourceUrl)).error, 'robots_unavailable:timeout');
  const size = createMuseumSourceClient({ maxBytes: 8, intervalMs: 0, fetch: async (url) => new Response(String(url).endsWith('/robots.txt') ? '' : 'more than eight bytes') });
  assert.equal((await size.retrieve(artwork('poussin-automne').sourceUrl)).error, 'response_too_large');
});

test('request budget is shared across robots, APIs and pages and cache expiry is honored', async () => {
  let now = 1000;
  const cache = createMemorySourceCache();
  const client = createMuseumSourceClient({ cache, now: () => now, intervalMs: 0, ttlMs: 100, maxRequests: 2, fetch: async () => new Response('') });
  const url = artwork('poussin-automne').sourceUrl;
  await client.retrieve(url); assert.equal(client.requestCount(), 2);
  assert.equal((await client.retrieve(url)).cacheHit, true);
  now += 101;
  assert.equal((await client.retrieve(url)).error, 'robots_unavailable:request_budget_exhausted');
  assert.equal(client.requestCount(), 2);
});

test('Retry-After survives TTL expiry; long crawl delays stop rather than being ignored', async () => {
  let now = 1000, calls = 0;
  const client = createMuseumSourceClient({ now: () => now, intervalMs: 0, ttlMs: 10, fetch: async () => { calls++; return new Response('', { status: 429, headers: { 'Retry-After': '100' } }); } });
  await client.retrieve(artwork('poussin-automne').sourceUrl); now += 20;
  await client.retrieve(artwork('poussin-automne').sourceUrl); assert.equal(calls, 1);
  const delay = createMuseumSourceClient({ intervalMs: 0, fetch: async () => new Response('User-agent: *\nCrawl-delay: 60') });
  assert.equal((await delay.retrieve(artwork('poussin-automne').sourceUrl)).error, 'robots_crawl_delay_exceeds_limit');
});

test('parallel callers still fetch sequentially and respect the configured interval', async () => {
  let active = 0, peak = 0;
  const waits: number[] = [];
  const client = createMuseumSourceClient({ intervalMs: 1000, now: () => 1000, pause: async (ms) => { waits.push(ms); }, fetch: async () => {
    active++; peak = Math.max(peak, active); await new Promise((resolve) => setTimeout(resolve, 2)); active--; return new Response('');
  } });
  await Promise.all([client.retrieve(artwork('poussin-automne').sourceUrl), client.retrieve(artwork('church-autumn').sourceUrl)]);
  assert.equal(peak, 1); assert.ok(waits.slice(1).every((ms) => ms >= 1000));
});

test('source-driven recipes produce candidates only with matching identity and all evidence clauses', async () => {
  for (const [id, html] of [['poussin-automne', fixture.louvre], ['church-autumn', fixture.thyssen], ['monet-autumn-argenteuil', fixture.courtauld]]) {
    const proposal = await prepareCuratorialProposal(artwork(id), fakeClient(html));
    assert.equal(proposal.quality, 'documented_candidate'); assert.equal(proposal.state, 'needs_visual_localization');
    assert.equal(proposal.localization.state, 'unavailable'); assert.ok(proposal.candidate); assert.ok(proposal.candidate.excerpt.split(/\s/u).length <= 20);
  }
  const missingClause = await prepareCuratorialProposal(artwork('church-autumn'), fakeClient(fixture.thyssen.replace('reflected in the waters of the river', 'not documented')));
  assert.equal(missingClause.candidate, null);
  const wrongArtist = await prepareCuratorialProposal(artwork('church-autumn'), fakeClient(fixture.thyssen.replace('Frederic Edwin Church', 'Another Artist')));
  assert.equal(wrongArtist.quality, 'identity_mismatch'); assert.equal(wrongArtist.candidate, null);
});

test('Met API metadata is useful but cannot be promoted to a descriptive note when the page is blocked', async () => {
  const client = createMuseumSourceClient({ intervalMs: 0, fetch: async (url) => {
    const address = String(url);
    if (address.endsWith('/robots.txt')) return new Response('');
    if (address.includes('collectionapi.')) return Response.json({ objectID: 10501, title: artwork('cole-catskill-early-autumn').title, artistDisplayName: 'Thomas Cole', accessionNumber: '95.13.3', objectDate: '1836–37' });
    return new Response('', { status: 429 });
  } });
  const proposal = await prepareCuratorialProposal(artwork('cole-catskill-early-autumn'), client);
  assert.equal(proposal.quality, 'metadata_only'); assert.equal(proposal.candidate, null);
  assert.equal(proposal.sources[0].inventory, '95.13.3'); assert.equal(proposal.sources[0].metadata.objectDate, '1836–37');
  assert.equal(proposal.sources[1].error, 'http_429');
});

test('malformed JSON and Website-only structured descriptions never become catalogue evidence', () => {
  const met = 'https://collectionapi.metmuseum.org/public/collection/v1/objects/10501';
  assert.equal(extractMuseumDocument(result(met, '{}')), null); assert.equal(extractMuseumDocument(result(met, 'invalid')), null);
  const document = extractMuseumDocument(result(artwork('church-autumn').sourceUrl, `<h1>Autumn</h1><script type="application/ld+json">${JSON.stringify({ '@type': 'WebSite', description: fixture.thyssen })}</script>`));
  assert.deepEqual(document?.paragraphs, []);
});

test('the export gate accepts only verified tool provenance bound to the precise image; outputs remain drafts', async () => {
  const proposal = await prepareCuratorialProposal(artwork('poussin-automne'), fakeClient(fixture.louvre));
  // Synthetic serializer fixtures, not evidence of a real visual localization.
  const image = { src: artwork('poussin-automne').imageUrl, width: 1000, height: 800, sha256: createHash('sha256').update('synthetic-image').digest('hex') };
  const proof: VisualProof = { state: 'verified', kind: 'repeatable_visual_tool', candidateKey: proposal.candidate!.key, imageSha256: image.sha256, locator: 'fixture locator', verifier: 'fixture verifier', verificationArtifactSha256: createHash('sha256').update('synthetic-verification').digest('hex'), box: [100, 200, 300, 400] };
  assert.equal(createVerifiedCuratorialBundle(proposal, image, { state: 'proposed' }, catalog), null);
  assert.equal(createVerifiedCuratorialBundle(proposal, image, { state: 'unavailable' }, catalog), null);
  const bundle = createVerifiedCuratorialBundle(proposal, image, proof, catalog);
  assert.ok(bundle); assert.deepEqual(validateMuseumCuratorialImport(bundle, catalog, []).errors, []);
  assert.deepEqual(bundle.details[0].focus, { focusX: 0.2, focusY: 0.375, radiusX: 0.1, radiusY: 0.125 });
  assert.equal(bundle.details[0].status, 'draft'); assert.equal(bundle.details[0].isPrimary, false);
  assert.deepEqual(createVerifiedCuratorialBundle(proposal, image, proof, catalog), bundle);
  assert.equal(createVerifiedCuratorialBundle(proposal, image, { ...proof, imageSha256: '0'.repeat(64) }, catalog), null);
  assert.equal(createVerifiedCuratorialBundle(proposal, image, { ...proof, verificationArtifactSha256: '' }, catalog), null);
  assert.equal(createVerifiedCuratorialBundle(proposal, { ...image, src: '/images/seasonal/wrong.webp' }, proof, catalog), null);
  for (const box of [[-1, 0, 2, 2], [0, 0, 1001, 2], [0, 0, 0, 2], [0, 0, NaN, 2]]) {
    assert.equal(createVerifiedCuratorialBundle(proposal, image, { ...proof, box: box as VisualProof['box'] }, catalog), null);
  }
  assert.equal(createVerifiedCuratorialBundle({ ...proposal, candidate: null }, image, proof, catalog), null);
});
