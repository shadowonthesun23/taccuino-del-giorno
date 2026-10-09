import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import type { SeasonalArtwork } from './seasonal-artwork.ts';
import { validateMuseumCuratorialImport, type MuseumCuratorialDetail } from './museum-curatorial-archive.ts';

export const MUSEUM_PILOT_IDS = ['poussin-automne', 'church-autumn', 'cole-catskill-early-autumn', 'monet-autumn-argenteuil', 'goya-vendimia-otono'] as const;
const USER_AGENT = 'DayAtlasCuratorialPilot';
const HOSTS = new Set(['collections.louvre.fr', 'www.museothyssen.org', 'www.metmuseum.org', 'collectionapi.metmuseum.org', 'gallerycollections.courtauld.ac.uk', 'www.museodelprado.es']);
export interface SourceResult {
  url: string; fetchedAt: number; status: number | null; body: string;
  error: string | null; cacheHit?: boolean;
  retryAfterUntil?: number;
}
export interface SourceCache {
  get(url: string): Promise<SourceResult | undefined>;
  set(url: string, result: SourceResult): Promise<void>;
}
export function createMemorySourceCache(): SourceCache {
  const values = new Map<string, SourceResult>();
  return { get: async (url) => values.get(url), set: async (url, value) => { values.set(url, value); } };
}

/** Longest path match, including wildcard/end-anchor, for the most specific UA group. */
export function robotsAllows(text: string, target: URL): boolean {
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
  let group = { agents: [] as string[], rules: [] as Array<{ allow: boolean; path: string }> };
  let hasDirectives = false;
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.split('#')[0].trim();
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === 'user-agent') {
      if (hasDirectives) { groups.push(group); group = { agents: [], rules: [] }; hasDirectives = false; }
      group.agents.push(value.toLowerCase());
    } else if (group.agents.length) {
      hasDirectives = true;
      if ((key === 'allow' || key === 'disallow') && value) group.rules.push({ allow: key === 'allow', path: value });
    }
  }
  groups.push(group);
  const agent = USER_AGENT.toLowerCase();
  const score = (g: typeof group) => Math.max(-1, ...g.agents.map((a) => a === '*' ? 0 : agent.includes(a) ? a.length : -1));
  const specificity = Math.max(...groups.map(score));
  const path = `${target.pathname}${target.search}`;
  let length = -1, allowed = true;
  for (const g of groups.filter((g) => score(g) === specificity && specificity >= 0)) {
    for (const rule of g.rules) {
      const anchored = rule.path.endsWith('$');
      const escaped = (anchored ? rule.path.slice(0, -1) : rule.path).split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('.*');
      if (!new RegExp(`^${escaped}${anchored ? '$' : ''}`, 'u').test(path)) continue;
      const matchLength = rule.path.replace(/[*$]/gu, '').length;
      if (matchLength > length || (matchLength === length && rule.allow)) { length = matchLength; allowed = rule.allow; }
    }
  }
  return allowed;
}

/** GET-only, bounded, sequential client. Denials and failures are cached; no evasion or retries. */
export function createMuseumSourceClient(options: {
  fetch?: typeof fetch; cache?: SourceCache; now?: () => number; pause?: (ms: number) => Promise<void>;
  timeoutMs?: number; maxRequests?: number; maxBytes?: number; intervalMs?: number; ttlMs?: number;
} = {}) {
  const fetcher = options.fetch ?? fetch;
  const cache = options.cache ?? createMemorySourceCache();
  const now = options.now ?? Date.now;
  const pause = options.pause ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let requests = 0, lastRequest = 0;
  let queue = Promise.resolve();
  const delays = new Map<string, number>();
  async function download(url: string): Promise<SourceResult> {
    const cached = await cache.get(url);
    if (cached && now() - cached.fetchedAt >= 0 && (now() - cached.fetchedAt < (options.ttlMs ?? 86400000) || (cached.retryAfterUntil ?? 0) > now())) return { ...cached, cacheHit: true };
    const result: SourceResult = { url, fetchedAt: now(), status: null, body: '', error: null };
    if (requests >= (options.maxRequests ?? 20)) return { ...result, error: 'request_budget_exhausted' };
    requests += 1;
    await pause(Math.max(0, Math.max(options.intervalMs ?? 1000, delays.get(new URL(url).origin) ?? 0) - (now() - lastRequest)));
    lastRequest = now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
    try {
      const response = await fetcher(url, { method: 'GET', redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': `${USER_AGENT}/1.0 (local research; no image downloads)` } });
      result.status = response.status;
      if (response.status === 429 || response.status === 503) {
        const retry = response.headers.get('retry-after');
        if (retry) {
          const until = /^\d+$/u.test(retry) ? now() + Number(retry) * 1000 : Date.parse(retry);
          if (Number.isFinite(until) && until > now()) result.retryAfterUntil = until;
        }
      }
      const maxBytes = options.maxBytes ?? 2000000;
      if (!response.ok) {
        result.error = response.status >= 300 && response.status < 400 ? 'redirect_not_followed' : `http_${response.status}`;
        await response.body?.cancel();
      } else if (Number(response.headers.get('content-length')) > maxBytes) {
        result.error = 'response_too_large'; await response.body?.cancel();
      } else if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.length;
          if (size > maxBytes) { await reader.cancel(); throw new Error('response_too_large'); }
          chunks.push(chunk.value);
        }
        result.body = Buffer.concat(chunks).toString('utf8');
      }
    } catch (error) {
      result.error = controller.signal.aborted ? 'timeout' : error instanceof Error && error.message === 'response_too_large' ? 'response_too_large' : 'network_error';
    } finally { clearTimeout(timer); }
    await cache.set(url, result);
    return result;
  }
  function request(url: string): Promise<SourceResult> {
    const work = queue.then(() => download(url));
    queue = work.then(() => {}, () => {});
    return work;
  }
  async function retrieve(url: string): Promise<SourceResult> {
    let target: URL;
    try { target = new URL(url); } catch { return { url, fetchedAt: now(), status: null, body: '', error: 'unsupported_source' }; }
    if (target.protocol !== 'https:' || target.username || target.password || target.port || !HOSTS.has(target.hostname)) return { url, fetchedAt: now(), status: null, body: '', error: 'unsupported_source' };
    const robots = await request(`${target.origin}/robots.txt`);
    // Missing robots is permitted; other unavailable policies fail closed.
    if (robots.status !== 404 && (robots.error || !robotsAllows(robots.body, target))) return { url, fetchedAt: robots.fetchedAt, status: null, body: '', cacheHit: robots.cacheHit, error: robots.error ? `robots_unavailable:${robots.error}` : 'robots_disallow' };
    const crawlDelay = Math.max(0, ...Array.from(robots.body.matchAll(/^\s*crawl-delay\s*:\s*([0-9.]+)/gimu), (match) => Number(match[1]) * 1000));
    if (!Number.isFinite(crawlDelay) || crawlDelay > 30000) return { url, fetchedAt: now(), status: null, body: '', error: 'robots_crawl_delay_exceeds_limit' };
    delays.set(target.origin, crawlDelay);
    return request(url);
  }
  return { retrieve, requestCount: () => requests };
}

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim();
const clean = (text: string) => text.replace(/\s+/gu, ' ').trim();
export interface ExtractedMuseumDocument { identityText: string; paragraphs: string[]; metadata: Record<string, string>; inventory: string | null; kind: 'api' | 'catalog_page' }

export function extractMuseumDocument(result: SourceResult): ExtractedMuseumDocument | null {
  if (result.error || result.status !== 200) return null;
  if (new URL(result.url).hostname === 'collectionapi.metmuseum.org') {
    try {
      const data = JSON.parse(result.body) as Record<string, unknown>;
      if (typeof data.objectID !== 'number' || typeof data.title !== 'string' || typeof data.artistDisplayName !== 'string') return null;
      const metadata: Record<string, string> = {};
      for (const field of ['objectID', 'objectDate', 'medium', 'accessionNumber', 'department', 'isPublicDomain']) {
        if (['string', 'number', 'boolean'].includes(typeof data[field])) metadata[field] = String(data[field]).slice(0, 200);
      }
      return { identityText: `${data.objectID} ${data.title} ${data.artistDisplayName}`, paragraphs: [], metadata, inventory: typeof data.accessionNumber === 'string' ? data.accessionNumber : null, kind: 'api' };
    } catch { return null; }
  }
  const $ = load(result.body);
  const structuredDescriptions: string[] = [];
  const structuredIdentity: string[] = [];
  const metadata: Record<string, string> = {};
  function visit(value: unknown) {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const item = value as Record<string, unknown>;
    if (item['@type'] === 'VisualArtwork' || item['@type'] === 'Painting') {
      if (typeof item.name === 'string') structuredIdentity.push(item.name);
      if (typeof item.description === 'string') structuredDescriptions.push(clean(item.description));
      for (const field of ['identifier', 'dateCreated', 'artMedium']) if (typeof item[field] === 'string') metadata[field] = item[field].slice(0, 200);
    }
    if (item['@graph']) visit(item['@graph']);
  }
  $('script[type="application/ld+json"]').each((_, node) => { try { visit(JSON.parse($(node).text())); } catch {} });
  $('script, style, nav, footer, header, form, svg').remove();
  const host = new URL(result.url).hostname;
  const scope = host === 'collections.louvre.fr' ? $('.notice__fullcartel') : host === 'www.museothyssen.org' ? $('#rs_artwork_description') : $('main').length ? $('main') : $('body');
  const paragraphs = scope.find(host === 'collections.louvre.fr' ? 'dd' : 'p').map((_, node) => clean($(node).text())).get().filter(Boolean);
  if (host === 'gallerycollections.courtauld.ac.uk') {
    $('.full_record_data_caption').each((_, node) => {
      const label = clean($(node).text()), value = clean($(node).next('.full_record_data_value').text());
      if (label === 'Label Text') paragraphs.push(value);
      if (['Object Number', 'Date of Production', 'Medium'].includes(label)) metadata[label] = value.slice(0, 200);
    });
  }
  if (host === 'collections.louvre.fr') {
    scope.find('dt').each((_, node) => {
      const label = clean($(node).text());
      if (['Inventory number', 'Date', 'Materials and techniques'].includes(label)) metadata[label] = clean($(node).next('dd').text()).slice(0, 200);
    });
  }
  // Only catalogue scope, not search help/footer text, participates in matching.
  const identityText = clean(`${$('h1').first().text()} ${scope.text()} ${structuredIdentity.join(' ')}`);
  return { identityText, paragraphs: [...new Set([...paragraphs, ...structuredDescriptions])], metadata, inventory: metadata['Object Number'] ?? metadata['Inventory number'] ?? metadata.identifier ?? null, kind: 'catalog_page' };
}

function identityMatches(artwork: SeasonalArtwork, document: ExtractedMuseumDocument) {
  const haystack = normalize(document.identityText);
  const artist = normalize(artwork.artist).split(' ').filter((token) => token.length > 2);
  const titles = artwork.title.split(/\s*\/\s*/u).map(normalize);
  return artist.every((token) => haystack.includes(token)) && titles.some((title) => haystack.includes(title));
}

const RULES = [
  { key: 'canaan-grapes', artworkId: 'poussin-automne', host: 'collections.louvre.fr', title: 'Il grappolo di Canaan',
    patterns: [/grappe de raisin géante de la terre de Canaan/iu],
    note: 'Il Louvre identifica il soggetto come il grappolo di Canaan, riportato dalla Terra promessa. Il commento al ciclo delle Quattro Stagioni lega il grappolo gigante alla rappresentazione dell’autunno.' },
  { key: 'river-framing', artworkId: 'church-autumn', host: 'www.museothyssen.org', title: 'L’albero e la riva',
    patterns: [/large tree on the left and a single rock on the right bank/iu, /reflected in the waters of the river/iu],
    note: 'Il Thyssen descrive il grande albero a sinistra e la roccia sulla riva destra come elementi che incorniciano la scena. Le tonalità della vegetazione si riflettono nelle acque del fiume.' },
  { key: 'cut-stumps', artworkId: 'cole-catskill-early-autumn', host: 'www.metmuseum.org', title: 'Le tracce della presenza umana',
    patterns: [/(?:cut|tree) stumps/iu, /human presence/iu],
    note: 'Il Metropolitan descrive i ceppi tagliati come tracce della presenza umana nel paesaggio. Il particolare permette di osservare il rapporto fra il territorio dipinto e il suo uso da parte dell’uomo.' },
  { key: 'orange-blue-river', artworkId: 'monet-autumn-argenteuil', host: 'gallerycollections.courtauld.ac.uk', title: 'Arancio e blu sulla Senna',
    patterns: [/orange leaves contrast with the blue water/iu, /thick parallel lines/iu, /scratching the paint with the handle/iu],
    note: 'La scheda Courtauld evidenzia il contrasto tra le foglie arancioni e l’acqua blu, resa con linee spesse e parallele. Segnala inoltre che Monet ha inciso la pittura con il manico del pennello per dare trama agli alberi.' },
];

export interface CuratorialProposal {
  artwork: { id: string; artist: string; title: string; museum: string; sourceUrl: string; imageUrl: string };
  sources: Array<{ url: string; status: number | null; error: string | null; cacheHit: boolean; fetchedAt: string; sha256: string | null; kind: string | null; inventory: string | null; metadata: Record<string, string> }>;
  quality: 'documented_candidate' | 'metadata_only' | 'unavailable' | 'identity_mismatch';
  candidate: { key: string; title: string; note: string; evidence: 'documented'; sourceUrl: string; excerpt: string } | null;
  state: 'needs_visual_localization' | 'incomplete';
  localization: { state: 'unavailable'; reason: string };
  missing: string[];
}

export async function prepareCuratorialProposal(artwork: SeasonalArtwork, client: ReturnType<typeof createMuseumSourceClient>): Promise<CuratorialProposal> {
  const urls: string[] = [];
  const objectId = artwork.sourceUrl.match(/^https:\/\/www\.metmuseum\.org\/art\/collection\/search\/(\d+)\/?$/u)?.[1];
  if (objectId) urls.push(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${objectId}`);
  urls.push(artwork.sourceUrl);
  const results: SourceResult[] = [];
  for (const url of urls) results.push(await client.retrieve(url));
  const documents = results.map(extractMuseumDocument);
  const matches = documents.map((document) => document ? identityMatches(artwork, document) : false);
  let candidate: CuratorialProposal['candidate'] = null;
  for (let index = 0; index < results.length; index++) {
    if (!matches[index]) continue;
    const rule = RULES.find((rule) => rule.artworkId === artwork.id && rule.host === new URL(results[index].url).hostname && documents[index]!.paragraphs.some((paragraph) => rule.patterns.every((pattern) => pattern.test(paragraph))));
    if (!rule) continue;
    const paragraph = documents[index]!.paragraphs.find((paragraph) => rule.patterns.every((pattern) => pattern.test(paragraph)))!;
    const excerpt = rule.patterns.map((pattern) => paragraph.match(pattern)?.[0] ?? '').join('; ').split(/\s+/u).slice(0, 20).join(' ');
    candidate = { key: rule.key, title: rule.title, note: rule.note, evidence: 'documented', sourceUrl: results[index].url, excerpt };
    break;
  }
  const quality = candidate ? 'documented_candidate' : matches.some(Boolean) ? 'metadata_only' : documents.some(Boolean) ? 'identity_mismatch' : 'unavailable';
  return {
    artwork: { id: artwork.id, artist: artwork.artist, title: artwork.title, museum: artwork.collection, sourceUrl: artwork.sourceUrl, imageUrl: artwork.imageUrl },
    sources: results.map((result, index) => ({ url: result.url, status: result.status, error: result.error, cacheHit: result.cacheHit ?? false, fetchedAt: new Date(result.fetchedAt).toISOString(), sha256: result.body ? createHash('sha256').update(result.body).digest('hex') : null, kind: documents[index]?.kind ?? null, inventory: documents[index]?.inventory ?? null, metadata: documents[index]?.metadata ?? {} })),
    quality, candidate, state: candidate ? 'needs_visual_localization' : 'incomplete',
    localization: { state: 'unavailable', reason: 'Nessun localizzatore visivo con verifica ripetibile è configurato; non vengono dedotte coordinate dal testo.' },
    missing: [...(candidate ? [] : [quality === 'metadata_only' ? 'Un particolare sostenuto da una descrizione accessibile e da una regola documentale riconosciuta.' : quality === 'identity_mismatch' ? 'Conferma dell’identità della scheda prima di utilizzarne il testo.' : 'Documentazione ufficiale accessibile.']), 'Localizzazione semantica verificata sull’immagine reale, con coordinate e raggi.'],
  };
}

export type VisualProof = {
  state: 'verified'; kind: 'repeatable_visual_tool'; candidateKey: string; imageSha256: string;
  locator: string; verifier: string; verificationArtifactSha256: string;
  box: [number, number, number, number];
};

/** Serialization gate for a future verified localizer, never a model's unverified box. */
export function createVerifiedCuratorialBundle(
  proposal: CuratorialProposal,
  image: MuseumCuratorialDetail['referenceImage'],
  proof: VisualProof | { state: 'proposed' | 'unavailable' },
  catalog: readonly SeasonalArtwork[],
) {
  if (!proposal.candidate || proposal.quality !== 'documented_candidate' || proof.state !== 'verified') return null;
  if (!proposal.sources.some((source) => source.url === proposal.candidate!.sourceUrl && source.status === 200 && !source.error && source.sha256 && /^[a-f0-9]{64}$/u.test(source.sha256))) return null;
  if (proof.kind !== 'repeatable_visual_tool' || !proof.locator.trim() || !proof.verifier.trim()
    || proof.candidateKey !== proposal.candidate.key || image.src !== proposal.artwork.imageUrl
    || !image.sha256 || proof.imageSha256 !== image.sha256
    || !/^[a-f0-9]{64}$/u.test(image.sha256) || !/^[a-f0-9]{64}$/u.test(proof.verificationArtifactSha256)
    || !Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width <= 0 || image.height <= 0) return null;
  if (!Array.isArray(proof.box) || proof.box.length !== 4) return null;
  const [x1, y1, x2, y2] = proof.box;
  if (!proof.box.every(Number.isFinite) || x1 < 0 || y1 < 0 || x2 > image.width || y2 > image.height || x2 <= x1 || y2 <= y1) return null;
  const bytes = createHash('sha256').update(`${proposal.artwork.id}\0${proposal.candidate.key}\0${image.sha256}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 128; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  const detail: MuseumCuratorialDetail = {
    id: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
    artworkId: proposal.artwork.id, title: proposal.candidate.title, note: proposal.candidate.note,
    evidence: 'documented', sources: [{ label: proposal.artwork.museum, url: proposal.candidate.sourceUrl }],
    focus: { focusX: (x1 + x2) / (2 * image.width), focusY: (y1 + y2) / (2 * image.height), radiusX: (x2 - x1) / (2 * image.width), radiusY: (y2 - y1) / (2 * image.height) },
    referenceImage: image, origin: 'automated', status: 'draft', isPrimary: false, contentClass: 'documented',
  };
  const bundle = { schemaVersion: 1 as const, details: [detail] };
  const validation = validateMuseumCuratorialImport(bundle, catalog, []);
  return validation.errors.length || validation.warnings.length ? null : bundle;
}
