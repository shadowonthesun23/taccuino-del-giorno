import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { performance } from 'node:perf_hooks';
import { SHARE_BACKGROUNDS, type SharePaletteId } from '../lib/share/background.ts';
import { renderShareImageRequest } from '../lib/share/service.server.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { DEV_BIBLE } from '../lib/share/dev-bible-fixture.ts';
import { DEV_WORD } from '../lib/share/dev-word-fixture.ts';
import { normalizeShareReveal } from '../lib/share/reveal.ts';
import type { ShareCardStyle, ShareImageFormat, SharePayload } from '../lib/share/types.ts';

const directory = path.resolve(process.argv[2] ?? '/private/tmp/day-atlas-share-backgrounds');
const matrixOnly = process.argv.includes('--matrix-only');
await mkdir(directory, { recursive: true });
const report: { name: string; pages: number; bytes: number[]; milliseconds: number }[] = [];
const thumbs: sharp.OverlayOptions[] = [];
let html = '<!doctype html><meta charset="utf-8"><title>Day Atlas · Fondi Share</title><style>body{margin:32px;background:#eee8de;color:#2a2522;font:16px Georgia}h1{font-weight:400}.row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:24px;margin-bottom:30px}img{width:100%;height:auto}figure{margin:0}figcaption{padding:10px 0}a{color:inherit}</style><h1>Condividi · sette tinte × quattro texture</h1><p>Nessuna · 1 · 2 · 3 · 4</p>';
async function save(name: string, payload: SharePayload, options: Parameters<typeof renderShareImageRequest>[0]['options']) {
  const start = performance.now();
  const result = await renderShareImageRequest({ payload, options });
  const extension = options.imageFormat === 'png' ? 'png' : 'jpg';
  for (const { page, image } of result.pages) await writeFile(path.join(directory, `${name}-${page.index}.${extension}`), image);
  report.push({ name, pages: result.pages.length, bytes: result.pages.map(page => page.image.length), milliseconds: Math.round(performance.now() - start) });
  console.log(name, report.at(-1));
  return result;
}
for (const [row, [id, preset]] of Object.entries(SHARE_BACKGROUNDS).entries()) {
  html += `<h2>${preset.name} · ${preset.paper}</h2><div class="row">`;
  for (const [column, texture] of (['none', 'texture-01', 'texture-02', 'texture-03', 'texture-04'] as const).entries()) {
    const name = `${id}-${texture}`;
    const result = await save(name, DEV_QUOTE, { format: 'post', theme: preset.theme, palette: id as SharePaletteId, texture, composition: 'editorial', imageFormat: 'jpeg' });
    html += `<figure><a href="${name}-1.jpg"><img src="${name}-1.jpg"></a><figcaption>${preset.name} · ${texture}</figcaption></figure>`;
    thumbs.push({ input: await sharp(result.pages[0].image).resize(270,338).png().toBuffer(), left: column * 294 + 24, top: row * 390 + 42 });
    const caption = `<svg width="270" height="30"><text x="0" y="20" font-family="sans-serif" font-size="14" fill="#2a2522">${preset.name} · ${texture}</text></svg>`;
    thumbs.push({ input: Buffer.from(caption), left: column * 294 + 24, top: row * 390 + 12 });
  }
  html += '</div>';
}
await sharp({ create: { width: 1494, height: 2740, channels: 3, background: '#eee8de' } }).composite(thumbs).png().toFile(path.join(directory, 'comparison.png'));
await writeFile(path.join(directory, 'index.html'), html);

// Real existing artwork, used only in local QA fixtures; no editorial data is written.
if (!matrixOnly) {
const photograph = await sharp(await readFile('public/images/seasonal/cassatt-autumn-portrait-lydia.webp')).resize(700,900,{fit:'inside'}).webp({quality:80}).toBuffer();
const artwork = { imageUrl: `data:image/webp;base64,${photograph.toString('base64')}`, credit: 'Mary Cassatt · Ritratto di Lydia (fixture QA)', crop: { x: 50, y: 0, zoom: 1 } };
const saint: SharePayload = { type: 'saint', date: '2026-10-17', url: 'https://dayatlas.vercel.app/17-ottobre-2026/santo', seal: 'editorial',
  saints: [{ name: 'Sant’Ignazio di Antiochia', role: 'Vescovo e martire', years: 'I–II secolo', biography: 'Vescovo di Antiochia, lasciò sette lettere alle comunità cristiane durante il viaggio verso Roma.' }],
  artwork, shareReveal: normalizeShareReveal({ mode: 'manual', variant: 'vertical-full' }) };
const poem = { ...DEV_POEM, artwork, shareReveal: saint.shareReveal };
for (const [name, payload] of [['quote', DEV_QUOTE], ['poem', poem], ['bible', DEV_BIBLE], ['saint', saint], ['word', DEV_WORD]] as const) {
  for (const format of ['post', 'story'] as const) for (const imageFormat of ['jpeg', 'png'] as ShareImageFormat[]) {
    const dark = imageFormat === 'png';
    for (const cardStyle of (name === 'poem' || name === 'saint' ? ['base', 'classic', 'material'] : [undefined]) as (ShareCardStyle | undefined)[]) {
      await save(`${name}-${format}-${imageFormat}-${cardStyle ?? 'editorial'}`, payload, { format, theme: dark ? 'dark' : 'light', palette: dark ? 'neon-navy' : 'sage', texture: dark ? 'texture-02' : 'texture-01',
        imageFormat, ...(name === 'quote' ? { composition: 'editorial' } : {}), ...(cardStyle ? { cardStyle } : {}) });
    }
  }
}
for (const theme of ['light', 'dark'] as const) for (const format of ['post', 'story'] as const) {
  await save(`portrait-${theme}-${format}`, { ...DEV_QUOTE, portraitImageUrl: artwork.imageUrl }, {
    format, theme, composition: 'signature', quoteVariant: 'portrait', palette: theme === 'light' ? 'sea-spray' : 'oxblood', texture: 'texture-01', imageFormat: 'png' });
}
}

// Same output-pixel crop at 100%, before and after WebP compression.
const preparation = JSON.parse(await readFile('public/images/share-textures/preparation.json', 'utf8'));
for (const item of preparation) {
  if (item.width === 96) continue;
  const source = path.join(process.env.HOME!, 'Downloads/day-atlas-texture-overlays', item.source);
  const reference = await sharp(source).rotate().resize(item.width, item.height, { fit: 'cover', position: 'centre', kernel: 'lanczos3', withoutEnlargement: true }).raw().toBuffer();
  const derived = await sharp(path.join('public/images/share-textures', item.filename)).raw().toBuffer();
  let squared = 0;
  for (let i = 0; i < reference.length; i++) squared += (reference[i] - derived[i]) ** 2;
  item.psnr = Math.round(10 * Math.log10(255 ** 2 / (squared / reference.length)) * 100) / 100;
  const region = { left: 340, top: 500, width: 400, height: 400 };
  const left = await sharp(reference, { raw: { width: item.width, height: item.height, channels: 3 } }).extract(region).png().toBuffer();
  const right = await sharp(derived, { raw: { width: item.width, height: item.height, channels: 3 } }).extract(region).png().toBuffer();
  await sharp({ create: { width: 800, height: 400, channels: 3, background: '#ffffff' } }).composite([{ input: left, left: 0, top: 0 }, { input: right, left: 400, top: 0 }]).png().toFile(path.join(directory, `${item.filename}-100percent.png`));
  item.bytes = (await stat(path.join('public/images/share-textures', item.filename))).size;
}
await writeFile(path.join(directory, 'report.json'), JSON.stringify({ exports: report, assets: preparation }, null, 2));
console.log('Report:', path.join(directory, 'report.json'));
