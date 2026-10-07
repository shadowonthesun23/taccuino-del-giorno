import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { prepareShareImages } from '../lib/share/browser.ts';
import { createShareDownload } from '../lib/share/download.ts';
import { getShareFilename, getSharePreferences, type ShareImageRequest } from '../lib/share/home.ts';
import { parseShareImageRequest } from '../lib/share/request.ts';
import { createShareImageResponse } from '../lib/share/service.server.ts';
import type { ShareImageFormat, SharePayload } from '../lib/share/types.ts';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { createSaintSharePayload } from '../lib/share/saint.ts';
import { createPoemSharePayload } from '../lib/share/poem.ts';
import { DEFAULT_SHARE_REVEAL } from '../lib/share/reveal.ts';

function makeRequest(payload: SharePayload, imageFormat: ShareImageFormat): ShareImageRequest {
  return { payload, options: { format: 'post', theme: 'light', imageFormat,
    ...(payload.type === 'quote' ? { composition: 'editorial' as const } : {}) } };
}

async function exportImages(request: ShareImageRequest) {
  const response = await createShareImageResponse(request);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Type') ?? '', /^multipart\/form-data; boundary=/u);
  return prepareShareImages(response, request);
}

async function inspectZip(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries: { name: string; method: number; bytes: Uint8Array }[] = [];
  let offset = 0;
  while (view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    entries.push({ name: new TextDecoder().decode(bytes.slice(nameStart, nameStart + nameLength)), method,
      bytes: bytes.slice(dataStart, dataStart + size) });
    offset = dataStart + size;
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50);
  return entries;
}

test('Share exports one selected JPEG or PNG and stores the image preference for the session', async () => {
  assert.equal(getSharePreferences('light').imageFormat, 'jpeg');
  const parsedDefault = parseShareImageRequest({ payload: DEV_QUOTE,
    options: { format: 'post', theme: 'light', composition: 'editorial' } });
  assert.equal(parsedDefault.options.imageFormat, 'jpeg');
  assert.throws(() => parseShareImageRequest({ payload: DEV_QUOTE,
    options: { format: 'post', theme: 'light', composition: 'editorial', imageFormat: 'webp' } }));

  const jpegRequest = makeRequest(DEV_QUOTE, 'jpeg');
  const pngRequest = makeRequest(DEV_QUOTE, 'png');
  const [jpeg, png] = await Promise.all([exportImages(jpegRequest), exportImages(pngRequest)]);
  try {
    assert.equal(jpeg.pages.length, 1);
    assert.equal(jpeg.manifest.imageFormat, 'jpeg');
    assert.equal(jpeg.files[0].type, 'image/jpeg');
    assert.match(jpeg.files[0].name, /\.jpg$/u);
    assert.equal((await sharp(Buffer.from(await jpeg.files[0].arrayBuffer())).metadata()).format, 'jpeg');
    assert.equal(jpeg.download, jpeg.files[0]);

    assert.equal(png.pages.length, 1);
    assert.equal(png.manifest.imageFormat, 'png');
    assert.equal(png.files[0].type, 'image/png');
    assert.match(png.files[0].name, /\.png$/u);
    assert.equal((await sharp(Buffer.from(await png.files[0].arrayBuffer())).metadata()).format, 'png');
    assert.equal(png.download, png.files[0]);
    assert.ok(jpeg.files[0].size < png.files[0].size);
    console.log(`Stessa card: PNG ${png.files[0].size} byte; JPEG 95 ${jpeg.files[0].size} byte.`);
  } finally { jpeg.dispose(); png.dispose(); }
});

for (const imageFormat of ['jpeg', 'png'] as const) test(`Multipage ${imageFormat} ZIP stores the selected image bytes without recompression`, async () => {
  const request = makeRequest(DEV_POEM, imageFormat);
  const prepared = await exportImages(request);
  try {
    assert.ok(prepared.files.length > 1);
    assert.equal(prepared.download.type, 'application/zip');
    assert.equal(prepared.download.name, getShareFilename(DEV_POEM, request.options));
    const entries = await inspectZip(prepared.download);
    assert.equal(entries.length, prepared.files.length);
    for (const [index, entry] of entries.entries()) {
      assert.equal(entry.method, 0);
      assert.match(entry.name, imageFormat === 'jpeg' ? /\.jpg$/u : /\.png$/u);
      assert.equal(entry.name, prepared.files[index].name);
      assert.deepEqual(entry.bytes, new Uint8Array(await prepared.files[index].arrayBuffer()));
      assert.equal((await sharp(entry.bytes).metadata()).format, imageFormat);
    }
  } finally { prepared.dispose(); }
});

test('Saint and Poem retain the selected JPEG/PNG encoding in all three compositions', async () => {
  const bytes = await sharp({ create: { width: 30, height: 40, channels: 3, background: '#70533b' } }).png().toBuffer();
  const artwork = { imageUrl: `data:image/png;base64,${bytes.toString('base64')}`, crop: { x: 50, y: 50, zoom: 1 }, credit: '' };
  const saint = createSaintSharePayload({ santi: [{ nome: 'San Bruno', ruolo: 'Sacerdote', anni: '', biografia: 'Una biografia completa.' }] }, { date: '2026-10-08' });
  const poem = createPoemSharePayload({ poesia: { autore: 'Poeta', fonte: 'Notte', testo: 'La luna resta\nsopra la collina.', nota: '' } }, { date: saint.date, title: 'Notte' });
  for (const content of [saint, poem]) for (const imageFormat of ['jpeg', 'png'] as const) for (const cardStyle of ['base', 'classic', 'material'] as const) {
    const payload = { ...content, artwork, shareReveal: { ...DEFAULT_SHARE_REVEAL },
      shareStyles: { classic: true, material: true, defaultStyle: 'classic' as const } };
    const prepared = await exportImages({ payload, options: { format: 'post', theme: 'light', imageFormat, cardStyle } });
    try { assert.equal((await sharp(Buffer.from(await prepared.files[0].arrayBuffer())).metadata()).format, imageFormat); }
    finally { prepared.dispose(); }
  }
});
