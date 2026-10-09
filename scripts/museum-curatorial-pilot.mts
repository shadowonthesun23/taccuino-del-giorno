import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { EMPTY_SEASONAL_ARTWORK_CONFIG, getAllSeasonalArtworkCatalog } from '../lib/seasonal-artwork.ts';
import { MUSEUM_PILOT_IDS, createMuseumSourceClient, prepareCuratorialProposal, type SourceCache, type SourceResult } from '../lib/museum-curatorial-processor.ts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('node scripts/museum-curatorial-pilot.mts [--ids=id,id] [--output-dir=/absolute/path]\nGET pubblici ufficiali soltanto; nessuna AI, scrittura Supabase o pubblicazione. Cache 24h fuori dal repository.');
  process.exit(0);
}
if (args.some((arg) => !arg.startsWith('--ids=') && !arg.startsWith('--output-dir='))) throw new Error('Opzione sconosciuta. Usa --help.');
const outputDir = resolve(args.find((arg) => arg.startsWith('--output-dir='))?.slice('--output-dir='.length) ?? join(tmpdir(), 'dayatlas-curatorial-pilot'));
if (outputDir === repo || outputDir.startsWith(`${repo}${sep}`)) throw new Error('Risultati e cache devono restare fuori dal repository.');
const ids = args.find((arg) => arg.startsWith('--ids='))?.slice('--ids='.length).split(',') ?? [...MUSEUM_PILOT_IDS];
if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length) throw new Error('Seleziona da 1 a 20 identificativi distinti del catalogo.');
const catalog = getAllSeasonalArtworkCatalog(EMPTY_SEASONAL_ARTWORK_CONFIG);
const artworks = ids.map((id) => {
  const artwork = catalog.find((artwork) => artwork.id === id);
  if (!artwork) throw new Error(`Opera sconosciuta: ${id}`);
  return artwork;
});
const cacheDir = join(outputDir, 'source-cache');
await mkdir(cacheDir, { recursive: true, mode: 0o700 });
const cacheFile = (url: string) => join(cacheDir, `${createHash('sha256').update(url).digest('hex')}.json`);
const cache: SourceCache = {
  async get(url) {
    try {
      const text = await readFile(cacheFile(url), 'utf8');
      if (Buffer.byteLength(text) > 4000000) return undefined;
      const data = JSON.parse(text) as SourceResult;
      return data.url === url && typeof data.fetchedAt === 'number' && Number.isFinite(data.fetchedAt)
        && (data.retryAfterUntil === undefined || (typeof data.retryAfterUntil === 'number' && Number.isFinite(data.retryAfterUntil)))
        && typeof data.body === 'string' && Buffer.byteLength(data.body) <= 2000000
        && (data.error === null || typeof data.error === 'string')
        && (data.status === null || (typeof data.status === 'number' && data.status >= 100 && data.status <= 599)) ? data : undefined;
    } catch { return undefined; }
  },
  async set(url, result) {
    const path = cacheFile(url), temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(result), { mode: 0o600 });
    await rename(temporary, path);
  },
};
const client = createMuseumSourceClient({ cache });
const proposals = [];
for (const artwork of artworks) {
  const proposal = await prepareCuratorialProposal(artwork, client);
  let image: { src: string; width: number; height: number; sha256: string } | null = null;
  let imageError: string | null = null;
  // Inspect only the existing immutable local image, without fetching licensed imagery.
  if (artwork.imageUrl.startsWith('/images/seasonal/') && !artwork.imageUrl.includes('..')) {
    try {
      const bytes = await readFile(join(repo, 'public', artwork.imageUrl));
      const metadata = await sharp(bytes).metadata();
      if (!metadata.width || !metadata.height) throw new Error('Image dimensions unavailable');
      image = { src: artwork.imageUrl, width: metadata.width, height: metadata.height, sha256: createHash('sha256').update(bytes).digest('hex') };
    } catch { imageError = 'local_image_unavailable'; }
  } else { imageError = 'nonlocal_image_not_downloaded'; }
  proposals.push({ ...proposal, referenceImage: image, imageError, importable: false });
  console.log(`${artwork.id}: ${proposal.quality}; coordinate ${proposal.localization.state}`);
}
const report = {
  pilotReportVersion: 1, generatedAt: new Date().toISOString(), catalogSource: 'existing bundled seasonal-artwork catalog; no database access',
  mode: 'documentary_only_without_gemini', requests: client.requestCount(),
  visualExperiment: { state: 'unavailable', method: null, measuredAccuracy: null, reason: 'Nessun modello visivo/verificatore installato e configurato per questo script. Nessuna coordinata manuale o di salienza.' },
  proposals, importableRecords: 0, importableBundle: null,
};
await writeFile(join(outputDir, 'proposals.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ report: join(outputDir, 'proposals.json'), requests: client.requestCount(), documentaryCandidates: proposals.filter((proposal) => proposal.candidate).length, importableRecords: 0 }));
// An empty schemaVersion:1 bundle is invalid: no import file is emitted.
