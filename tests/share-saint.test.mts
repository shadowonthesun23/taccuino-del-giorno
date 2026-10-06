import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Children, isValidElement, type ReactNode } from 'react';
import sharp from 'sharp';
import { SaintShareDocument } from '../components/share/SaintShareDocument.ts';
import type { DatiTaccuino } from '../lib/types.ts';
import { prepareShareImages, shareImageFiles } from '../lib/share/browser.ts';
import { getShareText, getShareTitle, createHomeSharePayload, getShareImageOptions } from '../lib/share/home.ts';
import { createSaintSharePayload } from '../lib/share/saint.ts';
import { paintSaintArtwork, prepareSaintArtwork, saintPaperAlpha } from '../lib/share/saint-image.server.ts';
import { renderSaintShare } from '../lib/share/saint-render.server.ts';
import { handleShareImageRequest } from '../lib/share/service.server.ts';
import { parseShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import type { SaintShareArtwork, SaintShareLayout, SaintSharePayload } from '../lib/share/types.ts';

// Exact saved public record from /api/oggi?data=2026-08-06 (6 October 2026).
const day = { santi: [{ nome: 'Trasfigurazione del Signore', ruolo: 'Festa del Signore', anni: 'evento evangelico',
  biografia: "Il 6 agosto la Chiesa celebra la Trasfigurazione di Gesù. Sul monte, davanti a Pietro, Giacomo e Giovanni, il volto di Cristo cambia d'aspetto e le sue vesti diventano sfolgoranti; accanto a lui appaiono Mosè ed Elia e dalla nube viene l'invito ad ascoltare il Figlio. La festa contempla una trasformazione che non cancella l'identità, ma ne manifesta in modo nuovo la verità e la gloria.",
}] };
const base = createSaintSharePayload(day, { date: '2026-08-06' });
const credit = 'Raffaello Sanzio — Trasfigurazione · Pinacoteca Vaticana';
const crop = { x: 50, y: 0, zoom: 1.4 };

// Generated pixels only exercise alpha, crop and dimensions: no synthetic artwork is published.
async function raster(width = 240, height = 360) {
  const image = await sharp({ create: { width, height, channels: 3, background: '#40352d' } }).png().toBuffer();
  return `data:image/png;base64,${image.toString('base64')}`;
}
async function illustrated(width = 240, height = 360): Promise<SaintSharePayload> {
  return { ...base, artwork: { imageUrl: await raster(width, height), credit, crop } };
}
function reconstruct(layout: SaintShareLayout, saint: number) {
  return layout.pages.flatMap(page => page.blocks.filter(block => block.saint === saint).map(block => block.raw)).join('');
}
function box(node: ReactNode, name: string): boolean {
  if (!isValidElement<{ children?: ReactNode; 'data-share-box'?: string }>(node)) return false;
  return node.props['data-share-box'] === name || Children.toArray(node.props.children).some(child => box(child, name));
}

test('Saint Home uses the shared trigger/modal and removes only the old saint export entry point', () => {
  const home = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  const section = home.slice(home.indexOf('id="santi"'), home.indexOf('id="avvenimenti"'));
  assert.match(section, /shareAction=\{<ShareButton type="saint"/u);
  assert.match(section, /overrides: editorialMedia, crop: editorialMediaCrops\.tavola_santi/u);
  assert.doesNotMatch(section, /onExport|SaintExportCard|saint-export-render-source/u);
  assert.match(section, /className="saint-card-artwork saint-card-mounted-slide"/u, 'Public Home artwork stays unchanged.');
  assert.match(section, /onToggleSaved=\{\(\) => saveCard\('santi'/u);
  const trigger = readFileSync(new URL('../components/share/ShareButton.tsx', import.meta.url), 'utf8');
  assert.match(trigger, /createHomeSharePayload\(type, data, \{ date, url, saintMedia \}\)/u);
  assert.match(trigger, /<ShareDialog/u);
  assert.deepEqual(getShareImageOptions('saint', { format: 'story', theme: 'dark', composition: 'signature' }), { format: 'story', theme: 'dark' });
});

test('Manual/automatic metadata, crop and complete biographies reuse the existing saint credit model', async () => {
  const imageUrl = await raster();
  const overrides = { santi: imageUrl, santi_artwork_author: 'Raffaello Sanzio',
    santi_artwork_title: 'Trasfigurazione', santi_artwork_source: 'Pinacoteca Vaticana' };
  const payload = createHomeSharePayload('saint', day as DatiTaccuino, { date: '2026-08-06', saintMedia: { overrides, crop } });
  assert.equal(payload.type, 'saint');
  if (payload.type !== 'saint') return;
  assert.deepEqual(payload.artwork, { imageUrl, credit, crop });
  assert.equal(payload.saints[0].biography, day.santi[0].biografia);
  assert.equal(getShareTitle(payload), day.santi[0].nome);
  assert.equal(payload.url, 'https://dayatlas.vercel.app/6-agosto-2026/santo');
  assert.ok(getShareText(payload).includes(day.santi[0].biografia));
  assert.ok(getShareText(payload).includes(credit));
  assert.equal(getShareText(payload).split('#dayatlas #ilgiornodacustodire').length, 2);
  assert.ok(getShareText(payload).endsWith(payload.url));
  for (const source of ['wikimedia', 'met'] as const) {
    const automatic = createSaintSharePayload(day, { date: base.date, saintMedia: { artwork: {
      imageUrl: 'https://upload.wikimedia.org/work.jpg', sourceUrl: 'https://commons.wikimedia.org/work',
      title: 'Trasfigurazione', author: 'Raffaello', license: 'Public Domain', licenseUrl: '', source,
    } } });
    assert.equal(automatic.artwork?.credit, `Raffaello — Trasfigurazione · ${source === 'met' ? 'The Met' : 'Wikimedia Commons'} · Public Domain`);
  }
  const partial = createSaintSharePayload(day, { date: base.date, saintMedia: {
    overrides: { santi: imageUrl, santi_artwork_author: 'Inserita manualmente', santi_artwork_title: 'Trasfigurazione' },
  } });
  assert.equal(partial.artwork?.credit, 'Trasfigurazione');
  assert.doesNotMatch(getShareText(partial), /Inserita manualmente|—\s*$|·\s*·/iu);
});

test('Saint request accepts existing large manual rasters, whitelists fields, preserves bytes and canonicalizes its public link', async () => {
  const imageUrl = 'data:image/png;base64,' + 'AAAA'.repeat(30_000);
  const payload = { ...base, artwork: { imageUrl, credit, crop } };
  const parsed = parseShareImageRequest({ payload: { ...payload, note: 'not exported' }, options: { format: 'post', theme: 'light' } });
  assert.deepEqual(parsed.payload, payload);
  for (const invalid of [
    { ...payload, saints: [] }, { ...payload, saints: [{ ...base.saints[0], name: '' }] },
    { ...payload, artwork: { imageUrl: 'http://127.0.0.1/private', credit, crop } },
    { ...payload, artwork: { imageUrl, credit, crop: {} } },
  ]) assert.throws(() => parseShareImageRequest({ payload: invalid, options: { format: 'post', theme: 'light' } }), ShareRequestError);
});

test('Painted alpha is deterministic, transparent at all edges, irregular through the fade and intact at its center', async () => {
  assert.equal(saintPaperAlpha(0, 100, 400, 500), 0);
  assert.equal(saintPaperAlpha(399, 100, 400, 500), 0);
  assert.equal(saintPaperAlpha(200, 0, 400, 500), 0);
  assert.equal(saintPaperAlpha(200, 499, 400, 500), 0);
  assert.equal(saintPaperAlpha(200, 250, 400, 500), 255);
  const band = [50, 80, 120, 200, 270, 320].map(y => saintPaperAlpha(28, y, 400, 500));
  assert.ok(new Set(band).size > 3, 'Edges are organic rather than a uniform opacity rectangle.');
  const payload = await illustrated();
  const art = payload.artwork!;
  const bytes = Buffer.from(art.imageUrl.split(',')[1], 'base64');
  const first = await paintSaintArtwork(bytes, art, 400, 500, 'light');
  assert.equal(first, await paintSaintArtwork(bytes, art, 400, 500, 'light'));
  assert.notEqual(first, await paintSaintArtwork(bytes, art, 400, 500, 'dark'));
  const { data } = await sharp(Buffer.from(first.split(',')[1], 'base64')).raw().toBuffer({ resolveWithObject: true });
  const center = (250 * 400 + 200) * 4;
  assert.equal(data[center + 3], 255);
  assert.equal(data[3], 0);
  assert.ok(data[center] > 64 && data[center] < 100, 'A restrained paper veil softens dark art without erasing it.');
});

test('Saved focal crop and zoom affect the image, without altering its source or producing a rigid frame', async () => {
  const pixels = Buffer.alloc(200 * 400 * 3);
  for (let y = 0; y < 400; y++) for (let x = 0; x < 200; x++) pixels.fill(y < 200 ? 30 : 180, (y * 200 + x) * 3, (y * 200 + x) * 3 + 3);
  const bytes = await sharp(pixels, { raw: { width: 200, height: 400, channels: 3 } }).png().toBuffer();
  const artwork: SaintShareArtwork = { imageUrl: '', credit: '', crop: { x: 50, y: 0, zoom: 2 } };
  const top = await paintSaintArtwork(bytes, artwork, 200, 250, 'light');
  const bottom = await paintSaintArtwork(bytes, { ...artwork, crop: { ...artwork.crop, y: 100 } }, 200, 250, 'light');
  assert.notEqual(top, bottom);
  assert.equal(artwork.crop.y, 0);
});

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Saint portrait / typography: complete, safe and independently themed (${format} ${theme})`, async () => {
    const payload = await illustrated();
    for (const input of [payload, base]) {
      const result = await renderSaintShare(input, { format, theme });
      assert.equal(reconstruct(result.layout, 0), day.santi[0].biografia);
      assert.ok(result.pages.every(({ page }) => page.contentHeight <= result.layout.bodyCapacity));
      assert.equal(!!result.layout.artwork, !!input.artwork);
      const tree = SaintShareDocument(input, result.layout, result.layout.pages[0], '');
      assert.equal(box(tree, 'saint-iconography'), !!input.artwork);
      assert.equal(box(tree, 'saint-artwork-credit'), !!input.artwork);
      assert.equal(box(tree, 'saint-page-number'), result.pages.length > 1);
      assert.ok(box(tree, 'saint-name') && box(tree, 'footer') && box(tree, 'seal'));
      if (!input.artwork) assert.equal(result.layout.pages[0].textWidth, result.layout.contentWidth);
      for (const { boxes, png } of result.pages) {
        const info = await sharp(png).metadata();
        assert.equal(info.width, 1080); assert.equal(info.height, format === 'post' ? 1350 : 1920);
        if (format === 'story') for (const node of boxes.filter(node => node.name !== 'page')) {
          assert.ok(node.top >= 250 && node.top + node.height <= 1670, node.name);
          assert.ok(node.left >= 72 && node.left + node.width <= 1008, node.name);
        }
      }
    }
  });
}

test('Horizontal iconography uses a lower painted field and measures its caption before pagination', async () => {
  const payload = await illustrated(480, 240);
  for (const format of ['post', 'story'] as const) {
    const result = await renderSaintShare(payload, { format, theme: 'light' });
    assert.equal(result.layout.artwork?.portrait, false);
    assert.equal(result.layout.pages[0].textWidth, result.layout.contentWidth);
    assert.ok(result.layout.pages[0].textCapacity < result.layout.bodyCapacity);
    assert.equal(reconstruct(result.layout, 0), day.santi[0].biografia);
  }
});

test('An unusually long name adapts the painting field, without shrinking or dropping the biography', async () => {
  const payload = { ...await illustrated(), saints: [{ ...base.saints[0], name: Array(2).fill(base.saints[0].name).join(' ') }] };
  const result = await renderSaintShare(payload, { format: 'post', theme: 'light' });
  assert.ok(result.layout.artwork && result.layout.artwork.height < 520);
  assert.equal(reconstruct(result.layout, 0), base.saints[0].biography);
  assert.ok(result.pages.every(({ page }) => page.contentHeight <= result.layout.bodyCapacity));
});

test('Multiple saints and long CRLF biographies remain complete across pages; secondary identities are never dropped', async () => {
  const biography = `  ${Array(5).fill(day.santi[0].biografia).join('\r\n\r\n')}\n`;
  const payload: SaintSharePayload = { ...await illustrated(), saints: [
    { ...base.saints[0], biography },
    { name: 'San Francesco d’Assisi', role: 'Religioso', years: '1182–1226', biography: '  Testo tecnico di controllo.\r\n\r\nSecondo paragrafo.\n' },
    { name: 'Santa Chiara', role: '', years: '', biography: '' },
  ] };
  const { layout, pages } = await renderSaintShare(payload, { format: 'story', theme: 'dark' });
  assert.ok(pages.length > 1);
  for (const [index, saint] of payload.saints.entries()) assert.equal(reconstruct(layout, index), saint.biography);
  assert.ok(layout.pages.flatMap(page => page.blocks).some(block => block.saint === 1 && block.showHeading));
  assert.ok(layout.pages.flatMap(page => page.blocks).some(block => block.saint === 2 && block.showHeading));
  assert.equal(layout.pages.filter(page => page.showArtwork).length, 1);
  for (const { page } of pages) assert.ok(box(SaintShareDocument(payload, layout, page, ''), 'saint-page-number'));
  assert.doesNotMatch(layout.pages.flatMap(page => page.blocks.map(block => block.text)).join(''), /…|\.\.\./u);
});

test('Unsupported/unavailable artwork safely yields the typography layout; trusted sources and redirects stay bounded', async () => {
  assert.equal(await prepareSaintArtwork({ imageUrl: 'https://127.0.0.1/private', credit, crop }, { format: 'post', theme: 'light' }, 912), undefined);
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = async input => { calls.push(String(input)); return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/private' } }); };
    const artwork = { imageUrl: 'https://upload.wikimedia.org/work.jpg', credit, crop };
    const result = await renderSaintShare({ ...base, artwork }, { format: 'post', theme: 'light' });
    assert.equal(result.layout.artwork, undefined);
    assert.equal(calls.length, 1, 'No fetch follows an untrusted redirect.');
    assert.equal(reconstruct(result.layout, 0), day.santi[0].biografia);
  } finally { globalThis.fetch = originalFetch; }
});

test('An oversized single sentence splits only between whole words, retaining leading/trailing whitespace and its final punctuation', async () => {
  const biography = `  ${Array(150).fill('parola').join(' ')}.\r\n`;
  const payload = { ...base, saints: [{ ...base.saints[0], biography }] };
  const result = await renderSaintShare(payload, { format: 'post', theme: 'light' });
  assert.ok(result.pages.length > 1);
  assert.equal(reconstruct(result.layout, 0), biography);
  assert.ok(result.layout.pages.flatMap(page => page.blocks).every(block => !/[a-z]$/iu.test(block.raw.trimEnd()) || block.raw.endsWith(' ')));
});

test('Saint API prepares the shared modal preview/files/ZIP, with complete Text/Link and native all-file sharing', async () => {
  const input = { payload: await illustrated(), options: { format: 'post', theme: 'dark' } } as const;
  const response = await handleShareImageRequest(new Request('http://localhost:3000/api/share', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  }));
  assert.equal(response.status, 200);
  const result = await prepareShareImages(response, input);
  try {
    assert.equal(result.manifest.type, 'saint');
    assert.equal(result.manifest.text, getShareText(input.payload));
    assert.equal(result.manifest.url, base.url);
    assert.ok(result.files.every(file => file.type === 'image/png'));
    assert.equal(result.download.type, result.files.length > 1 ? 'application/zip' : 'image/png');
    assert.equal(await shareImageFiles({ canShare: data => data?.files === result.files,
      share: async data => assert.deepEqual(data, { files: result.files }) }, result.files, () => assert.fail()), 'shared');
    let saved = false;
    assert.equal(await shareImageFiles({ canShare: () => false }, result.files, () => { saved = true; }), 'saved');
    assert.ok(saved);
  } finally { result.dispose(); }
});
