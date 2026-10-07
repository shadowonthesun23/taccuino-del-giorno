import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import sharp from 'sharp';
import { SaintShareDocument, SaintShareFooter } from '../components/share/SaintShareDocument.ts';
import type { DatiTaccuino } from '../lib/types.ts';
import { prepareShareImages, shareImageFiles } from '../lib/share/browser.ts';
import { getShareText, getShareTitle, createHomeSharePayload, getShareImageOptions } from '../lib/share/home.ts';
import { createSaintSharePayload, SAINT_STANDARD_TYPOGRAPHY, SAINT_MIN_BODY_SIZE, saintTypographyCandidates } from '../lib/share/saint.ts';
import { paintSaintArtwork, prepareSaintArtwork, SAINT_TORN_PAPER_VARIANTS, saintArtworkCover, saintPaperOpacity, saintTornPaperBoundary, saintTornPaperDesign, saintTornPaperLipBoundary } from '../lib/share/saint-image.server.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { SHARE_FORMATS } from '../lib/share/tokens.ts';
import { layoutSaintShare, renderSaintShare, SAINT_TITLE_PAPER_GAP } from '../lib/share/saint-render.server.ts';
import { handleShareImageRequest } from '../lib/share/service.server.ts';
import { parseShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import type { SaintShareArtwork, SaintShareLayout, SaintSharePayload } from '../lib/share/types.ts';
import { ShareLayoutError } from '../lib/share/types.ts';
import { DEFAULT_SHARE_REVEAL, normalizeShareReveal, resolveShareReveal } from '../lib/share/reveal.ts';
import { paintPaperReveal } from '../lib/share/paper-reveal.server.ts';

// Exact saved public record from /api/oggi?data=2026-08-06.
const day = { santi: [{ nome: 'Trasfigurazione del Signore', ruolo: 'Festa del Signore', anni: 'evento evangelico',
  biografia: "Il 6 agosto la Chiesa celebra la Trasfigurazione di Gesù. Sul monte, davanti a Pietro, Giacomo e Giovanni, il volto di Cristo cambia d'aspetto e le sue vesti diventano sfolgoranti; accanto a lui appaiono Mosè ed Elia e dalla nube viene l'invito ad ascoltare il Figlio. La festa contempla una trasformazione che non cancella l'identità, ma ne manifesta in modo nuovo la verità e la gloria.",
}] };
const base = createSaintSharePayload(day, { date: '2026-08-06' });
const credit = 'Raffaello Sanzio — Trasfigurazione · Pinacoteca Vaticana';
const crop = { x: 50, y: 0, zoom: 1.4 };
const tearDates = ['2026-10-03', '2026-10-02', '2026-10-05', '2026-10-01', '2026-10-07'] as const;
const bruno = { santi: [{ nome: 'San Bruno di Calabria', ruolo: 'sacerdote, fondatore dei Certosini', anni: 'ca. 1030–1101',
  biografia: 'Nato a Colonia intorno al 1030, Bruno fu maestro a Reims prima di lasciare una promettente carriera ecclesiastica per scegliere la vita eremitica. Con alcuni compagni fondò la comunità della Grande Chartreuse, dalla quale ebbe origine l’Ordine certosino. Chiamato a Roma da papa Urbano II, tornò poi alla vita di solitudine in Calabria, dove morì nel 1101.',
}] };
// Exact /api/oggi?data=2026-10-05 record and existing automatic artwork credit.
const faustina = { santi: [{ nome: 'Santa Faustina Kowalska', ruolo: 'Vergine, apostola della Divina Misericordia', anni: '1905–1938',
  biografia: 'Nata in Polonia con il nome di Elena Kowalska, entrò nella Congregazione delle Suore della Beata Vergine Maria della Misericordia. Fece della fiducia nella misericordia di Cristo il centro della propria vita spirituale e testimoniò una fede chiamata a tradursi concretamente in misericordia verso il prossimo. Morì il 5 ottobre 1938. Canonizzata da san Giovanni Paolo II nel 2000, dal 2020 la sua memoria facoltativa è iscritta nel Calendario Romano Generale il 5 ottobre.',
}] };
const faustinaCredit = 'Unknown author Unknown author — Saint Faustyna Kowalska portrait (1931) · Wikimedia Commons · Public domain';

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
function findBox(node: ReactNode, name: string): ReactElement<{ children?: ReactNode; style?: CSSProperties; 'data-share-box'?: string }> | undefined {
  if (!isValidElement<{ children?: ReactNode; style?: CSSProperties; 'data-share-box'?: string }>(node)) return undefined;
  if (node.props['data-share-box'] === name) return node;
  for (const child of Children.toArray(node.props.children)) {
    const found = findBox(child, name);
    if (found) return found;
  }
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
  assert.match(trigger, /createHomeSharePayload\(type, data, \{ date, url, saintMedia, poemMedia \}\)/u);
  assert.match(trigger, /<ShareDialog/u);
  assert.deepEqual(getShareImageOptions('saint', { format: 'story', theme: 'dark', composition: 'signature' }), { format: 'story', theme: 'dark', imageFormat: 'jpeg' });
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

test('Full-card background has no transparent image perimeter and reuses deterministic textured paper above the image', async () => {
  const payload = await illustrated();
  const art = payload.artwork!;
  const bytes = Buffer.from(art.imageUrl.split(',')[1], 'base64');
  const first = await paintSaintArtwork(bytes, art, 400, 500, 'light');
  assert.equal(first, await paintSaintArtwork(bytes, art, 400, 500, 'light'));
  assert.notEqual(first, await paintSaintArtwork(bytes, art, 400, 500, 'dark'));
  const { data } = await sharp(Buffer.from(first.split(',')[1], 'base64')).raw().toBuffer({ resolveWithObject: true });
  for (let index = 3; index < data.length; index += 4) assert.equal(data[index], 255);
  assert.ok(data[(250 * 400 + 390) * 4] < 130, 'Right-hand artwork stays recognizable.');
  assert.ok(data[(250 * 400 + 80) * 4] > 230, 'The reading side is opaque paper.');
  const texture = new Set(Array.from({ length: 30 }, (_, y) => data[(y * 400 + 80) * 4]));
  assert.ok(texture.size > 2, 'Existing paper grain sits above the image.');
});

test('Torn boundary is deterministic, protects every reading row and physically exits before the footer', () => {
  for (const format of ['post', 'story'] as const) {
    const { width, height } = SHARE_FORMATS[format];
    for (const readingRight of [647, 1012]) {
      const veil = { readingRight, top: format === 'post' ? 76 : 250, footerTop: height - 320 };
      const samples = [];
      for (let y = 0; y < height; y++) {
        const boundary = saintTornPaperBoundary(y, width, height, veil);
        assert.equal(boundary, saintTornPaperBoundary(y, width, height, { ...veil }));
        assert.ok(Number.isFinite(boundary) && boundary >= readingRight + 2);
        for (const x of [0, readingRight - 1, readingRight]) {
          assert.equal(saintPaperOpacity(x, y, width, height, veil), 1, 'The entire reading column is opaque.');
        }
        if (y >= veil.top && y < veil.footerTop - 240) samples.push(boundary);
        if (y >= veil.footerTop) assert.ok(boundary > width, 'The footer has no photograph or torn edge.');
      }
      assert.ok(Math.max(...samples) - Math.min(...samples) > 30, 'The edge has broad, unequal turns.');
      assert.ok(samples.every(x => x < readingRight + 110), 'The soft body edge keeps its gentle turns beside the reading column.');
    }
  }
});

test('Canonical card dates stably select five tear families and different detail seeds within the same family', () => {
  assert.deepEqual(SAINT_TORN_PAPER_VARIANTS, ['soft-curve', 'deep-curve', 'narrow-reveal', 'wide-reveal', 'vertical-full']);
  const expectedSeeds = [1669147735, 1652370116, 1635592497, 1702702973, 1602037259];
  tearDates.forEach((date, index) => {
    const expected = { variant: SAINT_TORN_PAPER_VARIANTS[index], seed: expectedSeeds[index] };
    assert.deepEqual(saintTornPaperDesign(date), expected, 'Pinned dates protect the hash and family order against accidental remapping.');
    assert.deepEqual(saintTornPaperDesign(`${date}`), expected);
  });
  assert.deepEqual(saintTornPaperDesign(), { variant: 'soft-curve', seed: 0 });
  const dates = Array.from({ length: 31 }, (_, index) => `2026-10-${String(index + 1).padStart(2, '0')}`);
  assert.equal(new Set(dates.map(date => saintTornPaperDesign(date).variant)).size, 5);
  assert.equal(new Set(dates.map(date => saintTornPaperDesign(date).seed)).size, 31);
  const first = saintTornPaperDesign('2026-10-03'), second = saintTornPaperDesign('2026-10-06');
  assert.equal(first.variant, second.variant);
  assert.notEqual(first.seed, second.seed, 'A repeated family still receives date-specific secondary details.');
  const veil = { readingRight: 647, top: 250, footerTop: 1600 };
  const sample = (date: string) => Array.from({ length: 30 }, (_, index) => {
    const y = 300 + index * 31, dated = { ...veil, date };
    const edge = saintTornPaperBoundary(y, 1080, 1920, dated);
    return [edge, saintTornPaperLipBoundary(y, 1080, 1920, dated) - edge];
  });
  assert.deepEqual(sample('2026-10-03'), sample('2026-10-03'));
  assert.notDeepEqual(sample('2026-10-03'), sample('2026-10-06'));
});

test('All dated families protect reading and lip scale; only vertical-full keeps the image open past the footer', () => {
  for (const format of ['post', 'story'] as const) {
    const { width, height } = SHARE_FORMATS[format];
    const bodyProfiles: number[][] = [];
    for (const date of tearDates) {
      const veil = { readingRight: 647, top: format === 'post' ? 76 : 250, footerTop: height - 320, date };
      const full = resolveShareReveal(date).variant === 'vertical-full';
      const thickness = [], profile = [];
      for (let y = 0; y < height; y++) {
        const edge = saintTornPaperBoundary(y, width, height, veil);
        assert.equal(edge, saintTornPaperBoundary(y, width, height, { ...veil }));
        assert.equal(saintPaperOpacity(veil.readingRight, y, width, height, veil), 1);
        if (y >= veil.footerTop) assert.ok(full ? edge < veil.readingRight + 45 : edge > width,
          'Only the full-height family leaves the photograph visible beside the paper-side footer.');
        if (y >= veil.top + 20 && y < veil.footerTop - 260) {
          assert.ok(edge >= veil.readingRight + 16 && edge < veil.readingRight + 260, 'Every silhouette protects text, including the deliberately narrower photo window.');
          const lip = saintTornPaperLipBoundary(y, width, height, veil) - edge;
          assert.ok(lip >= 10 - 1e-8 && lip <= 34);
          thickness.push(lip); profile.push(edge);
        }
      }
      const span = Math.max(...profile) - Math.min(...profile);
      assert.ok(full ? span > 3 && span < 35 : span > 16, 'The full-height/narrow edges remain restrained while each family retains natural turns.');
      const mean = thickness.reduce((sum, value) => sum + value, 0) / thickness.length;
      assert.ok(mean >= 18 && mean <= 28);
      assert.ok(Math.max(...thickness) > 30 && Math.min(...thickness) < 12);
      bodyProfiles.push(profile);
    }
    assert.equal(new Set(bodyProfiles.map(profile => JSON.stringify(profile))).size, 5);
  }
});

test('The measured saint layout passes its own card date to the raster and reproduces the same dated PNG', async () => {
  const payload = await illustrated();
  const options = { format: 'story', theme: 'light' } as const;
  const layout = await layoutSaintShare(payload, options);
  const art = payload.artwork!, bytes = Buffer.from(art.imageUrl.split(',')[1], 'base64');
  const veil = { readingRight: layout.inset + layout.pages[0].textWidth + 16,
    top: layout.safeArea.top, footerTop: layout.footerTop,
    ...(layout.title.overArtwork ? { title: { left: layout.inset + layout.pages[0].textWidth + 16,
      top: layout.title.top, width: layout.title.width - layout.pages[0].textWidth - 16, height: layout.title.height } } : {}) };
  const expected = await paintSaintArtwork(bytes, art, layout.width, layout.height, options.theme, { ...veil, date: payload.date });
  assert.equal(layout.artwork?.dataUrl, expected, 'The active share path uses the payload date rather than an unrelated clock or default tear.');
  assert.notEqual(expected, await paintSaintArtwork(bytes, art, layout.width, layout.height, options.theme, { ...veil, date: '2026-10-07' }));
  assert.equal(reconstruct(layout, 0), payload.saints[0].biography);
  assert.deepEqual(art.crop, crop);
});

test('Manual reveal settings survive the actual Home payload and Share request boundary without changing other share types', () => {
  const shareReveal = normalizeShareReveal({ mode: 'manual', variant: 'vertical-full', imageOffsetX: 18, imageOffsetY: -12, imageScale: 1.3 });
  const data = { ...day, editorial_share_reveals: { saint: shareReveal } } as DatiTaccuino;
  const payload = createHomeSharePayload('saint', data, { date: base.date });
  assert.equal(payload.type, 'saint');
  if (payload.type !== 'saint') return;
  assert.deepEqual(payload.shareReveal, shareReveal);
  const parsed = parseShareImageRequest({ payload, options: { format: 'post', theme: 'dark' } });
  assert.deepEqual(parsed.payload, payload);
  const missing = parseShareImageRequest({ payload: { ...payload, shareReveal: { mode: 'manual' } }, options: parsed.options });
  assert.equal(missing.payload.type, 'saint');
  if (missing.payload.type === 'saint') assert.deepEqual(missing.payload.shareReveal, DEFAULT_SHARE_REVEAL);
  const poemDay = { ...data, poesia: { testo: 'Primo verso\nSecondo verso', autore: 'Autore', fonte: 'Opera', nota: '' } };
  assert.deepEqual(createHomeSharePayload('poem', poemDay, { date: base.date }),
    createHomeSharePayload('poem', { ...poemDay, editorial_share_reveals: undefined }, { date: base.date }));
});

test('Image X/Y/scale use the existing cover crop exactly once, deterministically, without mutating the saved focal point', async () => {
  const width = 320, height = 480, pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const index = (y * width + x) * 3;
    pixels[index] = Math.round(25 + x / width * 170); pixels[index + 1] = Math.round(25 + y / height * 170); pixels[index + 2] = 80;
  }
  const bytes = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
  const artwork = { imageUrl: '', credit: '', crop: { x: 50, y: 40, zoom: 1.2 } }, original = structuredClone(artwork);
  const config = normalizeShareReveal({ mode: 'manual', variant: 'soft-curve', imageOffsetX: 20, imageOffsetY: -20, imageScale: 1.3 });
  const neutral = { ...config, imageOffsetX: 0, imageOffsetY: 0, imageScale: 1 };
  const veil = { readingRight: 220, top: 25, footerTop: 500, date: base.date };
  const actual = await paintSaintArtwork(bytes, artwork, 400, 600, 'light', { ...veil, reveal: config });
  const { scaledWidth, scaledHeight, ...region } = saintArtworkCover(width, height, 400, 600, artwork.crop, config);
  const cover = await sharp(bytes).resize(scaledWidth, scaledHeight, { fit: 'fill' }).extract(region).png().toBuffer();
  const expected = await paintPaperReveal(cover, 400, 600, 'light', { ...veil, reveal: config });
  assert.equal(actual, `data:image/png;base64,${expected.toString('base64')}`);
  assert.equal(actual, await paintSaintArtwork(bytes, artwork, 400, 600, 'light', { ...veil, reveal: config }));
  const standard = await paintSaintArtwork(bytes, artwork, 400, 600, 'light', { ...veil, reveal: neutral });
  for (const patch of [{ imageOffsetX: 15 }, { imageOffsetY: -15 }, { imageScale: 1.25 }]) {
    assert.notEqual(standard, await paintSaintArtwork(bytes, artwork, 400, 600, 'light', { ...veil, reveal: { ...neutral, ...patch } }));
  }
  assert.deepEqual(artwork, original);
});

test('Vertical-full renders through the bottom with its logo first on the paper side, URL and credit below, in both formats/themes', async () => {
  const payload = createSaintSharePayload(faustina, { date: '2026-10-05', shareReveal: normalizeShareReveal({ mode: 'manual', variant: 'vertical-full' }) });
  payload.artwork = { imageUrl: await raster(), credit: faustinaCredit, crop: { x: 50, y: 0, zoom: 1 } };
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    const result = await renderSaintShare(payload, { format, theme, imageFormat: 'png' }), { layout } = result;
    assert.deepEqual(layout.reveal, resolveShareReveal(payload.date, payload.shareReveal));
    assert.equal(reconstruct(layout, 0), faustina.santi[0].biografia);
    assert.ok(layout.title.lines <= 3 && layout.biographySize >= 28);
    const boxes = result.pages[0].boxes;
    const footer = boxes.find(box => box.name === 'footer')!, seal = boxes.find(box => box.name === 'seal')!;
    const brand = boxes.find(box => box.name === 'reveal-footer-brand')!, url = boxes.find(box => box.name === 'url')!;
    const date = boxes.find(box => box.name === 'date')!, artworkCredit = boxes.find(box => box.name === 'saint-artwork-credit')!;
    assert.equal(footer.width, layout.pages[0].textWidth);
    assert.equal(seal.left, layout.inset);
    assert.equal(layout.inset, 84);
    assert.ok(Math.abs(brand.left - seal.left - seal.width - 24) < 0.1);
    assert.ok(Math.abs(brand.height - seal.height) < 3, 'The three text lines form one compact lockup with the visible logo.');
    assert.ok(seal.width < 101 && seal.height < 99, 'The viewport excludes PNG padding while keeping its previous visible scale.');
    assert.equal(date.left, brand.left);
    assert.equal(url.left, layout.inset); assert.ok(url.top >= seal.top + seal.height);
    assert.equal(artworkCredit.left, layout.inset); assert.ok(artworkCredit.top >= url.top + url.height);
    assert.ok(artworkCredit.left + artworkCredit.width < layout.inset + layout.pages[0].textWidth + 16);
    const photo = await sharp(Buffer.from(layout.artwork!.dataUrl.split(',')[1], 'base64')).ensureAlpha().raw().toBuffer();
    assert.deepEqual([...photo.subarray(((layout.height - 1) * layout.width + layout.width - 1) * 4)], [64, 53, 45, 255]);
    const foreground = await sharp(result.pages[0].image).ensureAlpha().raw().toBuffer();
    let firstInk = layout.width;
    for (let y = Math.ceil(seal.top); y < Math.floor(seal.top + seal.height); y++) {
      for (let x = 80; x < Math.floor(seal.left + seal.width); x++) {
        const offset = (y * layout.width + x) * 4;
        if (Math.abs(foreground[offset] - photo[offset]) > 4) firstInk = Math.min(firstInk, x);
      }
    }
    assert.ok(firstInk >= layout.inset && firstInk <= layout.inset + 2,
      `Visible logo ink starts at the same X as the rule, URL, credit and body, not inside transparent PNG padding (${firstInk}).`);
    for (const variant of SAINT_TORN_PAPER_VARIANTS.filter(variant => variant !== 'vertical-full')) {
      const normal = SaintShareFooter({ ...payload, shareReveal: normalizeShareReveal({ mode: 'manual', variant }) }, layout.contentWidth, layout, '', true);
      assert.deepEqual(normal, SaintShareFooter({ ...payload, shareReveal: undefined }, layout.contentWidth, layout, '', true), 'Other families retain the exact existing footer.');
    }
  }
});

test('Paper switches from opaque to exposed photograph within a few raster pixels, without a broad fade', () => {
  for (const format of ['post', 'story'] as const) {
    const { width, height } = SHARE_FORMATS[format];
    const veil = { readingRight: 647, top: format === 'post' ? 76 : 250, footerTop: height - 320 };
    for (let y = 0; y < veil.footerTop; y += 17) {
      const boundary = saintTornPaperBoundary(y, width, height, veil);
      assert.equal(saintPaperOpacity(boundary - 2, y, width, height, veil), 1);
      assert.equal(saintPaperOpacity(boundary + 2, y, width, height, veil), 0);
      const edge = saintPaperOpacity(boundary, y, width, height, veil);
      assert.ok(edge > 0 && edge < 1, 'Only the physical edge is anti-aliased.');
    }
  }
});

test('Torn boundary has medium notches and pixel-scale damage, interspersed with quieter stretches', () => {
  for (const format of ['post', 'story'] as const) {
    const { width, height } = SHARE_FORMATS[format];
    const veil = { readingRight: 647, top: format === 'post' ? 76 : 250, footerTop: height - 320 };
    let rows = 0, rough = 0, quiet = 0, microPeak = 0, mediumPeak = 0;
    for (let y = veil.top + 20; y < veil.footerTop - 260; y++) {
      const edge = (dy: number) => saintTornPaperBoundary(y + dy, width, height, veil);
      const micro = Math.abs(edge(0) - (edge(-2) + edge(2)) / 2);
      const medium = Math.abs(edge(0) - (edge(-18) + edge(18)) / 2);
      rows++;
      if (micro > 0.3) rough++;
      // Quiet stretches retain subpixel grain instead of becoming perfect curves.
      if (micro < 0.12) quiet++;
      microPeak = Math.max(microPeak, micro); mediumPeak = Math.max(mediumPeak, medium);
    }
    assert.ok(microPeak > 1 && microPeak < 5, 'The edge has small material tears, not just smooth macro curves.');
    assert.ok(mediumPeak > 3, 'Larger irregular notches survive at the medium scale.');
    assert.ok(rough > rows * 0.1 && quiet > rows * 0.1, 'Damage is concentrated in patches, rather than evenly distributed.');
  }
});

test('The correlated outer lip stays legible at preview scale, with thin sections and occasional wider peaks', () => {
  for (const format of ['post', 'story'] as const) {
    const { width, height } = SHARE_FORMATS[format];
    const veil = { readingRight: 647, top: format === 'post' ? 76 : 250, footerTop: height - 320 };
    const thickness = [];
    for (let y = veil.top + 20; y < veil.footerTop - 260; y++) {
      const outer = saintTornPaperLipBoundary(y, width, height, veil);
      assert.equal(outer, saintTornPaperLipBoundary(y, width, height, { ...veil }));
      const value = outer - saintTornPaperBoundary(y, width, height, veil);
      assert.ok(value >= 10 - 1e-8 && value <= 34);
      thickness.push(value);
    }
    const worn = thickness.filter(value => value < 12).length;
    assert.ok(worn > 0 && worn < thickness.length * 0.3, 'Only selected stretches have a thin lip.');
    assert.ok(Math.max(...thickness) > 30 && Math.min(...thickness) < 12, 'The underside has both pronounced and thinner sections.');
    const mean = thickness.reduce((sum, value) => sum + value, 0) / thickness.length;
    assert.ok(mean >= 18 && mean <= 28, 'The average lip becomes a visible 6–9px strip at 360px wide.');
  }
});

test('Sharp layers an opaque textured lip outside the main sheet, followed by its shadow and unchanged photograph', async () => {
  const input = (await illustrated()).artwork!;
  const bytes = Buffer.from(input.imageUrl.split(',')[1], 'base64');
  // Different underlying photographs must not affect opaque paper or the lip's interior.
  const alternateBytes = await sharp({ create: { width: 240, height: 360, channels: 3, background: '#a34762' } }).png().toBuffer();
  const lightImages = new Map<string, Buffer>();
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    const { width, height } = SHARE_FORMATS[format];
    const veil = { readingRight: 647, top: format === 'post' ? 76 : 250, footerTop: height - 320, date: '2026-10-03' };
    const image = await paintSaintArtwork(bytes, input, width, height, theme, veil);
    const { data, info } = await sharp(Buffer.from(image.split(',')[1], 'base64')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (theme === 'light') lightImages.set(format, data);
    const alternate = await paintSaintArtwork(alternateBytes, input, width, height, theme, veil);
    const alternateData = await sharp(Buffer.from(alternate.split(',')[1], 'base64')).ensureAlpha().raw().toBuffer();
    assert.equal(info.width, width); assert.equal(info.height, height); assert.equal(info.channels, 4);
    const paper = createPaperPixels(width, height, theme);
    const pixel = (x: number, y: number) => data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4);
    const alternatePixel = (x: number, y: number) => alternateData.subarray((y * width + x) * 4, (y * width + x) * 4 + 4);
    const paperPixel = (x: number, y: number) => paper.subarray((y * width + x) * 3, (y * width + x) * 3 + 3);
    for (const y of [veil.top + 75, Math.round((veil.top + veil.footerTop - 240) / 2), veil.footerTop - 300]) {
      const boundary = saintTornPaperBoundary(y + 0.5, width, height, veil);
      for (const x of [veil.readingRight, Math.floor(boundary - 2)]) {
        assert.deepEqual(pixel(x, y).subarray(0, 3), paperPixel(x, y), 'The main sheet retains its exact paper pixels, right up to the edge.');
        assert.equal(pixel(x, y)[3], 255);
      }
      const outer = saintTornPaperLipBoundary(y + 0.5, width, height, veil);
      assert.deepEqual([...pixel(Math.ceil(outer + 20), y)], [64, 53, 45, 255], 'Exposed photograph has no colour treatment or paper wash.');
    }
    let rows = 0, opaqueLipRows = 0, gaps = 0, shadowRows = 0, looseFiberRows = 0;
    const lipTones = new Set<string>();
    for (let y = veil.top + 20; y < veil.footerTop - 260; y++) {
      rows++;
      const boundary = saintTornPaperBoundary(y + 0.5, width, height, veil);
      const outer = saintTornPaperLipBoundary(y + 0.5, width, height, veil);
      if (outer - boundary > 7) {
        const x = Math.ceil(boundary + 1), lip = pixel(x, y);
        assert.deepEqual(lip, alternatePixel(x, y), 'The actual underside covers the photo completely, rather than washing over it.');
        assert.ok(lip[0] > lip[1] && lip[1] > lip[2], 'The underside stays warm in both themes.');
        assert.ok(lip[0] >= 247 && lip[1] >= 240 && lip[2] >= 230 && lip[2] <= 248, 'The pulp remains bright warm ivory, including in dark mode.');
        lipTones.add(lip.subarray(0, 3).toString('hex'));
        if (theme === 'dark') {
          const reference = lightImages.get(format)!;
          const index = (y * width + x) * 4;
          assert.deepEqual(lip, reference.subarray(index, index + 4), 'Opaque pulp has exactly the same colour and grain in light and dark.');
        }
        opaqueLipRows++;
      }
      const fiberX = Math.floor(outer - 2);
      if (Math.abs(pixel(fiberX, y)[0] - alternatePixel(fiberX, y)[0]) > 20) gaps++;
      const shadow = pixel(Math.ceil(outer + 5), y);
      if (shadow[0] < 64 && shadow[0] >= 54) shadowRows++;
      let loose = false;
      for (let x = Math.ceil(outer + 2); x < outer + 13; x++) {
        // Shadow alone transmits at least 80% of the photo; fibres cover substantially more.
        if (Math.abs(pixel(x, y)[0] - alternatePixel(x, y)[0]) < (163 - 64) * 0.73) loose = true;
      }
      if (loose) looseFiberRows++;
    }
    assert.ok(opaqueLipRows > rows * 0.3, 'A small physical strip protrudes beyond the main paper in much of the edge.');
    assert.ok(lipTones.size > 6, 'The pulp has tonal grain and warm imperfections rather than a flat outline.');
    assert.ok(gaps > 0 && gaps < rows * 0.1, 'A few tiny voids interrupt the material edge.');
    assert.ok(shadowRows > rows * 0.6, 'A weak contact shadow begins outside the lip, interrupted by loose fibres.');
    assert.ok(looseFiberRows > 2 && looseFiberRows < rows * 0.15, 'Short fibres protrude into the photo only in isolated clusters.');
    assert.deepEqual(pixel(width - 1, veil.footerTop).subarray(0, 3), paperPixel(width - 1, veil.footerTop), 'The footer closes with the original paper, without a residual fibre strip.');
  }
});

test('All five dated tears preserve a warm fibre strip and contact shadow at 360×640 in both themes', async () => {
  const input = (await illustrated()).artwork!;
  const bytes = Buffer.from(input.imageUrl.split(',')[1], 'base64');
  const width = 1080, height = 1920;
  for (const date of tearDates) for (const theme of ['light', 'dark'] as const) {
    const veil = { readingRight: 647, top: 250, footerTop: 1600, date };
    const image = await paintSaintArtwork(bytes, input, width, height, theme, veil);
    // Mitchell avoids the strong dark ringing Lanczos introduces beside pale paper on a dark photo.
    const preview = await sharp(Buffer.from(image.split(',')[1], 'base64')).resize(360, 640, { kernel: 'mitchell' }).ensureAlpha().raw().toBuffer();
    const paper = await sharp(createPaperPixels(width, height, theme), { raw: { width, height, channels: 3 } }).resize(360, 640, { kernel: 'mitchell' }).raw().toBuffer();
    let rows = 0, wideRows = 0, clearlyVisibleRows = 0, visibleWidth = 0, shadowRows = 0;
    for (let y = 90; y < 445; y++) {
      const exportY = (y + 0.5) * 3;
      const main = saintTornPaperBoundary(exportY, width, height, veil) / 3;
      const outer = saintTornPaperLipBoundary(exportY, width, height, veil) / 3;
      rows++;
      if (outer - main >= 6) {
        let visible = 0;
        for (let x = Math.floor(main); x <= Math.ceil(outer); x++) {
          if (x + 0.5 <= main || x + 0.5 >= outer) continue;
          const p = (y * 360 + x) * 4, reference = (y * 360 + x) * 3;
          if (preview[p] - paper[reference] >= (theme === 'light' ? 6 : 9)
            && preview[p + 1] - paper[reference + 1] >= 5 && preview[p + 2] - paper[reference + 2] >= 6) visible++;
        }
        if (visible >= 5) clearlyVisibleRows++;
        visibleWidth += visible; wideRows++;
      }
      const shadowX = Math.ceil(outer) + 1;
      const shadow = preview[(y * 360 + shadowX) * 4];
      if (shadow <= 62 && shadow >= 54) shadowRows++;
    }
    assert.ok(wideRows > rows * 0.5 && visibleWidth / wideRows >= 6, 'A broad fibre strip survives actual downsampling.');
    assert.ok(clearlyVisibleRows > wideRows * 0.95, 'Only isolated pores briefly interrupt the clearly visible strip.');
    assert.ok(shadowRows > rows * 0.65, 'Depth remains visible on the photo side at preview scale.');
  }
});

test('Name contrast aid stays local to the measured title and leaves the body tear sharp', () => {
  const base = { readingRight: 647, top: 76, footerTop: 1100 };
  const title = { left: 647, top: 123, width: 349, height: 116 };
  for (const height of [1350, 1920]) {
    const plain = saintPaperOpacity(830, 181, 1080, height, base);
    const aided = saintPaperOpacity(830, 181, 1080, height, { ...base, title });
    assert.ok(aided > plain + 0.04);
    assert.ok(aided <= 0.28, 'The retained halo cannot become an opaque box over the photograph.');
    for (const y of [0, 350, 900]) assert.equal(saintPaperOpacity(830, y, 1080, height, base),
      saintPaperOpacity(830, y, 1080, height, { ...base, title }));
  }
});

test('Fitting candidates preserve the standard first, then reduce body, leading and secondary gaps in order', () => {
  const choices = saintTypographyCandidates();
  assert.deepEqual(choices[0], SAINT_STANDARD_TYPOGRAPHY);
  assert.deepEqual(choices.slice(0, 5).map(t => [t.biographySize, t.biographyLineHeight, t.headerInnerGap]),
    [36, 35, 34, 33, 32].map(size => [size, 1.45, 16]));
  assert.deepEqual(choices.slice(5, 8).map(t => t.biographyLineHeight), [1.4, 1.35, 1.3]);
  assert.deepEqual(choices.slice(8, 11).map(t => t.headerInnerGap), [14, 12, 10]);
  for (const t of choices) {
    assert.ok(t.biographySize >= SAINT_MIN_BODY_SIZE && t.biographySize <= 36);
    assert.ok(t.biographyLineHeight >= 1.25 && t.biographyLineHeight <= 1.45);
    assert.ok(t.roleSize >= 28 && t.secondaryRoleSize >= 24);
  }
});

test('Yesterday’s complete Faustina biography produces one PNG through the real API in both formats/themes, with or without iconography', async () => {
  const imageUrl = await raster();
  const payload = createSaintSharePayload(faustina, { date: '2026-10-05' });
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) for (const artwork of [undefined, { imageUrl, credit: faustinaCredit, crop: { x: 50, y: 0, zoom: 1 } }]) {
    const input = { payload: { ...payload, artwork }, options: { format, theme } };
    const response = await handleShareImageRequest(new Request('http://localhost:3000/api/share', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    }));
    assert.equal(response.status, 200, `${format}/${theme}/${!!artwork}`);
    const result = await prepareShareImages(response, input);
    try {
      assert.equal(result.files.length, 1);
      assert.ok(result.manifest.text.includes(faustina.santi[0].biografia));
      const info = await sharp(Buffer.from(await result.files[0].arrayBuffer())).metadata();
      assert.equal(info.width, 1080);
      assert.equal(info.height, format === 'post' ? 1350 : 1920);
    } finally { result.dispose(); }
  }
  for (const format of ['post', 'story'] as const) {
    const result = await renderSaintShare({ ...payload, artwork: { imageUrl, credit: faustinaCredit, crop: { x: 50, y: 0, zoom: 1 } } }, { format, theme: 'light' });
    assert.equal(reconstruct(result.layout, 0), faustina.santi[0].biografia);
    assert.ok(result.layout.typography.biographySize >= 32, 'Title fitting recovers room before shrinking the biography.');
    assert.ok(result.layout.title.lines <= 3);
    assert.ok(result.layout.pages[0].contentHeight <= result.layout.bodyCapacity);
    assert.doesNotMatch(result.layout.pages[0].blocks[0].text, /…|\.\.\./u);
  }
});

test('Guide names stay on up to three measured lines wholly inside the real paper', async () => {
  const imageUrl = await raster();
  for (const [record, date] of [[bruno, '2026-10-06'], [faustina, '2026-10-05'], [day, '2026-08-06']] as const) {
    const payload = createSaintSharePayload(record, { date });
    payload.artwork = { imageUrl, crop, credit: record === faustina ? faustinaCredit : credit };
    for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
      const result = await renderSaintShare(payload, { format, theme });
      const { layout } = result, page = layout.pages[0];
      assert.equal(result.pages.length, 1);
      assert.ok(layout.title.lines >= 1 && layout.title.lines <= 3);
      const boxes = result.pages[0].boxes;
      const name = boxes.find(b => b.name === 'saint-name')!;
      assert.equal(Math.max(1, Math.ceil((name.height - 13) / (layout.title.size * layout.title.lineHeight))), layout.title.lines);
      assert.ok(Math.abs(name.top - layout.title.top) < 1);
      assert.equal(name.width, layout.title.width);
      assert.equal(layout.title.overArtwork, false);
      for (let y = Math.floor(name.top); y <= Math.ceil(name.top + name.height); y++) {
        const edge = saintTornPaperBoundary(y + 0.5, layout.width, layout.height, {
          readingRight: layout.inset + page.textWidth + 16, top: layout.safeArea.top,
          footerTop: layout.footerTop, date: payload.date, reveal: payload.shareReveal,
        });
        assert.ok(name.left + name.width <= edge - SAINT_TITLE_PAPER_GAP, 'The measured name leaves room before the beige edge and fibres.');
      }
      assert.equal(reconstruct(layout, 0), record.santi[0].biografia);
      assert.equal(page.textWidth, 547);
      const biography = boxes.find(b => b.name === 'saint-0-biography')!;
      const role = boxes.find(b => b.name === 'saint-role')!;
      for (const b of [role, biography]) {
        assert.equal(b.left, layout.inset);
        assert.equal(b.width, page.textWidth);
        for (let y = b.top; y < b.top + b.height; y += 24) {
          assert.equal(saintPaperOpacity(b.left + b.width, y, layout.width, layout.height,
            { readingRight: layout.inset + page.textWidth + 16, top: layout.safeArea.top, footerTop: layout.footerTop, date: payload.date }), 1);
        }
      }
      const tree = SaintShareDocument(payload, layout, page, '');
      const titleNode = findBox(tree, 'saint-name')!;
      const nameText = Children.toArray(titleNode.props.children).map(node =>
        isValidElement<{ children?: ReactNode }>(node) ? node.props.children : node).join(' ');
      assert.equal(nameText.replace(/\s+/gu, ' '), record.santi[0].nome);
      assert.equal(!!titleNode.props.style?.textShadow, layout.title.overArtwork);
      assert.equal(findBox(tree, 'saint-0-biography')?.props.style?.textShadow, undefined);
      if (record === faustina) assert.ok(layout.title.lines >= 2);
    }
  }
});

test('Beata Vergine Maria del Rosario produces a complete preview PNG through the real Share API in every family/format/theme', async () => {
  const name = 'Beata Vergine Maria del Rosario', imageUrl = await raster();
  const saints = [{ name, role: 'Memoria mariana', years: '', biography: base.saints[0].biography }];
  for (const variant of SAINT_TORN_PAPER_VARIANTS) for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    const input = { payload: { ...base, date: '2026-10-07', saints,
      artwork: { imageUrl, credit: '', crop }, shareReveal: normalizeShareReveal({ mode: 'manual', variant }) }, options: { format, theme } };
    const response = await handleShareImageRequest(new Request('http://localhost:3000/api/share', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    }));
    assert.equal(response.status, 200, `${variant}/${format}/${theme}: this name must not make the preview unavailable.`);
    const result = await prepareShareImages(response, input);
    try {
      assert.equal(result.files.length, 1);
      assert.ok(result.manifest.text.includes(name));
      assert.ok(result.manifest.text.includes(saints[0].biography));
      const info = await sharp(Buffer.from(await result.files[0].arrayBuffer())).metadata();
      assert.equal(info.width, 1080);
      assert.equal(info.height, SHARE_FORMATS[format].height);
    } finally { result.dispose(); }
  }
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

test('San Bruno without an editorial crop retains the upper face and places it on the right in both formats', async () => {
  const payload = createSaintSharePayload(bruno, { date: '2026-10-06', saintMedia: { overrides: { santi: await raster() } } });
  assert.deepEqual(payload.artwork?.crop, { x: 50, y: 0, zoom: 1 });
  for (const format of ['post', 'story'] as const) {
    const height = format === 'post' ? 1350 : 1920;
    // Face bounds from the real saved 897×1280 source, not a face-detector claim.
    const cover = saintArtworkCover(897, 1280, 1080, height, payload.artwork!.crop);
    const left = 300 * cover.scaledWidth / 897 - cover.left;
    const right = 565 * cover.scaledWidth / 897 - cover.left;
    const top = 95 * cover.scaledHeight / 1280 - cover.top;
    const bottom = 540 * cover.scaledHeight / 1280 - cover.top;
    assert.ok(left > 500 && right < 1080 && top >= 0 && bottom < height);
    assert.ok((left + right) / 2 > 1080 * 0.7);
    for (const theme of ['light', 'dark'] as const) {
      const result = await renderSaintShare(payload, { format, theme });
      assert.equal(result.pages.length, 1);
      assert.deepEqual(result.layout.typography, SAINT_STANDARD_TYPOGRAPHY, 'Today’s successful typography remains the starting layout.');
      assert.equal(reconstruct(result.layout, 0), bruno.santi[0].biografia);
      assert.equal(result.layout.artwork?.height, height);
    }
  }
});

for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
  test(`Saint stays a single complete card with a broad background or typography only (${format} ${theme})`, async () => {
    const payload = await illustrated();
    for (const input of [payload, base]) {
      const result = await renderSaintShare(input, { format, theme });
      assert.equal(reconstruct(result.layout, 0), day.santi[0].biografia);
      assert.equal(result.pages.length, 1);
      assert.ok(result.layout.biographySize >= 32 && result.layout.biographySize <= 36);
      assert.ok(result.pages.every(({ page }) => page.contentHeight <= result.layout.bodyCapacity));
      assert.equal(!!result.layout.artwork, !!input.artwork);
      const tree = SaintShareDocument(input, result.layout, result.layout.pages[0], '');
      assert.equal(box(tree, 'saint-iconography'), false, 'Painting is a Sharp background, not a bounded image in the document.');
      assert.equal(box(tree, 'saint-artwork-credit'), !!input.artwork);
      assert.equal(box(tree, 'saint-page-number'), result.pages.length > 1);
      assert.ok(box(tree, 'saint-name') && box(tree, 'footer') && box(tree, 'seal'));
      if (!input.artwork) assert.equal(result.layout.pages[0].textWidth, result.layout.contentWidth);
      if (result.layout.artwork) {
        assert.equal(result.layout.artwork.width, result.layout.width);
        assert.equal(result.layout.artwork.height, result.layout.height);
        assert.equal(result.layout.artwork.top, 0);
        assert.equal(result.layout.pages[0].textWidth, Math.round(result.layout.contentWidth * 0.6));
      }
      for (const { boxes, image } of result.pages) {
        const info = await sharp(image).metadata();
        assert.equal(info.width, 1080); assert.equal(info.height, format === 'post' ? 1350 : 1920);
        if (format === 'story') for (const node of boxes.filter(node => node.name !== 'page')) {
          assert.ok(node.top >= 250 && node.top + node.height <= 1670, node.name);
          assert.ok(node.left >= 72 && node.left + node.width <= 1008, node.name);
        }
      }
    }
  });
}

test('Horizontal and vertical sources occupy the same large background without consuming a separate layout slot', async () => {
  const payload = await illustrated(480, 240);
  for (const format of ['post', 'story'] as const) {
    const result = await renderSaintShare(payload, { format, theme: 'light' });
    assert.equal(result.pages.length, 1);
    assert.equal(result.layout.artwork?.width, result.layout.width);
    assert.equal(result.layout.pages[0].textCapacity, result.layout.bodyCapacity);
    assert.equal(reconstruct(result.layout, 0), day.santi[0].biografia);
  }
});

test('A long name with a complete biography fits adaptively on a single Story without widening the reading column', async () => {
  // A real long identity replaces the doubled title that used to fit only by crossing onto the photograph.
  const payload = { ...await illustrated(), saints: [{ ...base.saints[0], name: 'Santa Faustina Kowalska' }] };
  const result = await renderSaintShare(payload, { format: 'story', theme: 'light' });
  assert.equal(result.pages.length, 1);
  assert.equal(reconstruct(result.layout, 0), base.saints[0].biography);
  assert.ok(result.layout.biographySize >= SAINT_MIN_BODY_SIZE);
  assert.ok(result.layout.title.lines === 2 || result.layout.title.lines === 3);
  assert.equal(result.layout.title.overArtwork, false);
  assert.equal(result.layout.pages[0].textWidth, 547);
});

test('Multiple saints retain full saved text, roles and identities within one card, with or without background', async () => {
  const biography = `  ${day.santi[0].biografia.split('. ')[0]}.\r\n`;
  const payload: SaintSharePayload = { ...await illustrated(), saints: [
    { ...base.saints[0], biography },
    { name: 'San Francesco d’Assisi', role: 'Religioso', years: '1182–1226', biography: '  Testo tecnico di controllo.\r\n\r\nSecondo paragrafo.\n' },
    { name: 'Santa Chiara', role: '', years: '', biography: '' },
  ] };
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) for (const artwork of [payload.artwork, undefined]) {
    const input = { ...payload, artwork };
    const { layout, pages } = await renderSaintShare(input, { format, theme });
    assert.equal(pages.length, 1);
    for (const [index, saint] of payload.saints.entries()) assert.equal(reconstruct(layout, index), saint.biography);
    assert.ok(layout.pages[0].blocks.some(block => block.saint === 1 && block.showHeading));
    assert.ok(layout.pages[0].blocks.some(block => block.saint === 2 && block.showHeading));
    assert.equal(layout.pages[0].showArtwork, !!artwork);
    assert.equal(box(SaintShareDocument(input, layout, layout.pages[0], ''), 'saint-page-number'), false);
    assert.doesNotMatch(layout.pages[0].blocks.map(block => block.text).join(''), /…|\.\.\./u);
  }
});

test('Unsupported/unavailable artwork safely yields the typography layout; trusted sources and redirects stay bounded', async () => {
  assert.equal(await prepareSaintArtwork({ imageUrl: 'https://127.0.0.1/private', credit, crop }), undefined);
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

test('Missing or undecodable artwork produces the exact same typography-only PNG and layout in both formats/themes', async () => {
  assert.equal(await prepareSaintArtwork(undefined), undefined);
  const unavailable = { imageUrl: 'data:image/png;base64,AAAA', credit, crop };
  assert.equal(await prepareSaintArtwork(unavailable), undefined);
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    const plain = await renderSaintShare(base, { format, theme });
    const shareReveal = normalizeShareReveal({ mode: 'manual', variant: 'vertical-full', imageOffsetX: 20, imageOffsetY: 30, imageScale: 1.3 });
    const absent = await renderSaintShare({ ...base, shareReveal }, { format, theme });
    assert.deepEqual(absent.layout, plain.layout); assert.deepEqual(absent.pages[0].image, plain.pages[0].image);
    const fallback = await renderSaintShare({ ...base, artwork: unavailable, shareReveal }, { format, theme });
    assert.deepEqual(fallback.layout, plain.layout);
    assert.deepEqual(fallback.pages[0].image, plain.pages[0].image, 'No tear, shadow, fibre or layout changes without a decoded artwork.');
  }
});

test('Out-of-scale input cannot silently bypass the readable type floor, clip text or produce partial PNGs', async () => {
  const biography = `  ${Array(10).fill(day.santi[0].biografia).join('\r\n\r\n')}\r\n`;
  const payload = { ...base, saints: [{ ...base.saints[0], biography }] };
  await assert.rejects(renderSaintShare(payload, { format: 'post', theme: 'light' }), ShareLayoutError);
  assert.ok(getShareText(payload).includes(biography));
  const response = await handleShareImageRequest(new Request('http://localhost:3000/api/share', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payload, options: { format: 'post', theme: 'light' } }),
  }));
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /28 px/u);
});

test('Saint API prepares one PNG for the existing modal/native share/download, with complete Text/Link', async () => {
  const input = { payload: await illustrated(), options: { format: 'post', theme: 'dark', imageFormat: 'png' } } as const;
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
    assert.equal(result.files.length, 1);
    assert.equal(result.download.type, 'image/png');
    assert.equal(await shareImageFiles({ canShare: data => data?.files === result.files,
      share: async data => assert.deepEqual(data, { files: result.files }) }, result.files, () => assert.fail()), 'shared');
    let saved = false;
    assert.equal(await shareImageFiles({ canShare: () => false }, result.files, () => { saved = true; }), 'saved');
    assert.ok(saved);
  } finally { result.dispose(); }
});
