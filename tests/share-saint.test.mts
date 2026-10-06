import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import sharp from 'sharp';
import { SaintShareDocument } from '../components/share/SaintShareDocument.ts';
import type { DatiTaccuino } from '../lib/types.ts';
import { prepareShareImages, shareImageFiles } from '../lib/share/browser.ts';
import { getShareText, getShareTitle, createHomeSharePayload, getShareImageOptions } from '../lib/share/home.ts';
import { createSaintSharePayload, SAINT_STANDARD_TYPOGRAPHY, SAINT_MIN_BODY_SIZE, saintTypographyCandidates } from '../lib/share/saint.ts';
import { paintSaintArtwork, prepareSaintArtwork, saintArtworkCover, saintPaperCurve, saintPaperOpacity } from '../lib/share/saint-image.server.ts';
import { renderSaintShare } from '../lib/share/saint-render.server.ts';
import { handleShareImageRequest } from '../lib/share/service.server.ts';
import { parseShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import type { SaintShareArtwork, SaintShareLayout, SaintSharePayload } from '../lib/share/types.ts';
import { ShareLayoutError } from '../lib/share/types.ts';

// Exact saved public record from /api/oggi?data=2026-08-06.
const day = { santi: [{ nome: 'Trasfigurazione del Signore', ruolo: 'Festa del Signore', anni: 'evento evangelico',
  biografia: "Il 6 agosto la Chiesa celebra la Trasfigurazione di Gesù. Sul monte, davanti a Pietro, Giacomo e Giovanni, il volto di Cristo cambia d'aspetto e le sue vesti diventano sfolgoranti; accanto a lui appaiono Mosè ed Elia e dalla nube viene l'invito ad ascoltare il Figlio. La festa contempla una trasformazione che non cancella l'identità, ma ne manifesta in modo nuovo la verità e la gloria.",
}] };
const base = createSaintSharePayload(day, { date: '2026-08-06' });
const credit = 'Raffaello Sanzio — Trasfigurazione · Pinacoteca Vaticana';
const crop = { x: 50, y: 0, zoom: 1.4 };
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

test('Paper opacity opens broadly toward the right, protects the footer and never follows rectangular text boxes', async () => {
  const input = (await illustrated()).artwork!;
  const bytes = Buffer.from(input.imageUrl.split(',')[1], 'base64');
  const veil = { readingRight: 220, footerTop: 420 };
  for (const theme of ['light', 'dark'] as const) {
    const image = await paintSaintArtwork(bytes, input, 400, 500, theme, veil);
    const data = await sharp(Buffer.from(image.split(',')[1], 'base64')).ensureAlpha().raw().toBuffer();
    assert.equal(data[3], 255);
    assert.ok(saintPaperOpacity(180, 230, 400, theme, veil) > 0.98);
    assert.ok(saintPaperOpacity(240, 230, 400, theme, veil) > saintPaperOpacity(280, 230, 400, theme, veil));
    assert.ok(saintPaperOpacity(280, 230, 400, theme, veil) > saintPaperOpacity(320, 230, 400, theme, veil));
    assert.equal(saintPaperOpacity(390, 420, 400, theme, veil), 1);
    assert.ok(saintPaperOpacity(390, 180, 400, theme, veil) < 0.4, 'No top/bottom image-edge feathering.');
  }
});

test('Curved paper opening is airier above, returns below and fades more slowly than the previous approved wash', () => {
  const width = 1080, readingRight = 647, veil = { readingRight, top: 76, footerTop: 1100 };
  const smooth = (v: number) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  assert.ok(saintPaperCurve(76, width, veil) < -70);
  assert.ok(saintPaperCurve(588, width, veil) > 70);
  assert.ok(Math.abs(saintPaperCurve(844, width, veil)) < 0.001);
  assert.ok(saintPaperCurve(1100, width, veil) < -70);
  for (const theme of ['light', 'dark'] as const) for (const y of [76, 332, 588]) {
    const strength = theme === 'light' ? 0.82 : 0.68;
    const drift = width * (0.012 * Math.sin(y / width * 3.1) + 0.008 * Math.sin(y / width * 1.3 + 1));
    const old = (x: number) => 1 - (0.08 * smooth((x - readingRight + width * 0.2 - drift) / (width * 0.46))
      + 0.92 * smooth((x - readingRight + width * 0.03 - drift) / (width * 0.32))) * strength;
    const next = (x: number) => saintPaperOpacity(x, y, width, theme, veil);
    let oldPeak = 0, nextPeak = 0;
    for (let x = 1; x < width; x++) {
      oldPeak = Math.max(oldPeak, Math.abs(old(x) - old(x - 1)));
      nextPeak = Math.max(nextPeak, Math.abs(next(x) - next(x - 1)));
      assert.ok(next(x) <= next(x - 1), 'The wash is continuous and monotonic across the page.');
    }
    assert.ok(nextPeak < oldPeak * 0.9);
    assert.ok(next(631) > 0.98, 'The entire biography column remains protected.');
    assert.ok(next(1079) < 0.4, 'The right-hand subject stays visible.');
  }
  assert.ok(saintPaperOpacity(850, 76, width, 'light', veil) < saintPaperOpacity(850, 588, width, 'light', veil), 'The upper opening is more generous.');
});

test('Name contrast aid is a diffuse paper cloud confined around the measured name, with no hard edges', () => {
  const base = { readingRight: 647, top: 76, footerTop: 1100 };
  const title = { left: 647, top: 123, width: 349, height: 116 };
  for (const theme of ['light', 'dark'] as const) {
    const plain = saintPaperOpacity(830, 181, 1080, theme, base);
    const aided = saintPaperOpacity(830, 181, 1080, theme, { ...base, title });
    assert.ok(aided > plain + 0.04);
    assert.ok(Math.abs(saintPaperOpacity(830, 900, 1080, theme, base)
      - saintPaperOpacity(830, 900, 1080, theme, { ...base, title })) < 0.001);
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
    assert.ok(result.layout.title.lines <= 2);
    assert.ok(result.layout.pages[0].contentHeight <= result.layout.bodyCapacity);
    assert.doesNotMatch(result.layout.pages[0].blocks[0].text, /…|\.\.\./u);
  }
});

test('Guide names stay on one or two measured lines, with only the name allowed over the painting', async () => {
  const imageUrl = await raster();
  for (const [record, date] of [[bruno, '2026-10-06'], [faustina, '2026-10-05'], [day, '2026-08-06']] as const) {
    const payload = createSaintSharePayload(record, { date });
    payload.artwork = { imageUrl, crop, credit: record === faustina ? faustinaCredit : credit };
    for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
      const result = await renderSaintShare(payload, { format, theme });
      const { layout } = result, page = layout.pages[0];
      assert.equal(result.pages.length, 1);
      assert.ok(layout.title.lines === 1 || layout.title.lines === 2);
      const boxes = result.pages[0].boxes;
      const name = boxes.find(b => b.name === 'saint-name')!;
      assert.equal(Math.max(1, Math.ceil((name.height - 13) / (layout.title.size * 1.4))), layout.title.lines);
      assert.ok(Math.abs(name.top - layout.title.top) < 1);
      assert.equal(name.width, layout.title.width);
      assert.equal(reconstruct(layout, 0), record.santi[0].biografia);
      assert.equal(page.textWidth, 547);
      const biography = boxes.find(b => b.name === 'saint-0-biography')!;
      const role = boxes.find(b => b.name === 'saint-role')!;
      for (const b of [role, biography]) {
        assert.equal(b.left, layout.inset);
        assert.equal(b.width, page.textWidth);
        for (let y = b.top; y < b.top + b.height; y += 24) {
          assert.ok(saintPaperOpacity(b.left + b.width, y, layout.width, theme,
            { readingRight: layout.inset + page.textWidth + 16, top: layout.safeArea.top, footerTop: layout.footerTop }) > 0.98);
        }
      }
      const tree = SaintShareDocument(payload, layout, page, '');
      const titleNode = findBox(tree, 'saint-name')!;
      assert.equal(titleNode.props.children, record.santi[0].nome);
      assert.equal(!!titleNode.props.style?.textShadow, layout.title.overArtwork);
      assert.equal(findBox(tree, 'saint-0-biography')?.props.style?.textShadow, undefined);
      if (record === faustina) assert.equal(layout.title.lines, format === 'post' ? 1 : 2);
    }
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
  const payload = { ...await illustrated(), saints: [{ ...base.saints[0], name: Array(2).fill(base.saints[0].name).join(' ') }] };
  const result = await renderSaintShare(payload, { format: 'story', theme: 'light' });
  assert.equal(result.pages.length, 1);
  assert.equal(reconstruct(result.layout, 0), base.saints[0].biography);
  assert.ok(result.layout.biographySize >= SAINT_MIN_BODY_SIZE);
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
    assert.equal(result.files.length, 1);
    assert.equal(result.download.type, 'image/png');
    assert.equal(await shareImageFiles({ canShare: data => data?.files === result.files,
      share: async data => assert.deepEqual(data, { files: result.files }) }, result.files, () => assert.fail()), 'shared');
    let saved = false;
    assert.equal(await shareImageFiles({ canShare: () => false }, result.files, () => { saved = true; }), 'saved');
    assert.ok(saved);
  } finally { result.dispose(); }
});
