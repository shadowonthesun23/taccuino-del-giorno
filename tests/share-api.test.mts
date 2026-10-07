import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import sharp from 'sharp';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { DEV_BIBLE } from '../lib/share/dev-bible-fixture.ts';
import { DEV_LONG_QUOTE, DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { DEV_WORD } from '../lib/share/dev-word-fixture.ts';
import { getPublicShareUrl } from '../lib/public-urls.ts';
import { prepareShareImages } from '../lib/share/browser.ts';
import { getShareText, type ShareImageRequest } from '../lib/share/home.ts';
import { MAX_SHARE_REQUEST_BYTES, parseShareImageRequest, readShareImageRequest, ShareRequestError } from '../lib/share/request.ts';
import { handleShareImageRequest, renderShareImageRequest } from '../lib/share/service.server.ts';
import { ShareLayoutError, type ShareLayoutBox } from '../lib/share/types.ts';

// Whole-PNG hashes include the canonical public URL, 24/26px date, Geist Mono and omitted single-page counters.
// Quote fixtures now lock full anniversary bios, centered Firma and single-image fitting.
// protectedHashes lock pixels outside the current mono metadata boxes.
const approved = [
  {
    "type": "poem",
    "format": "post",
    "theme": "light",
    "pages": 2,
    "hashes": [
      "b7ae3780b7be309dd34255bfc963c16cf7aec17facb2a863a50e2a4ea348be36",
      "9f2032ec9d4068922a73923e8cb42c7ad719210e1e36b30fd26b34203e9d8025"
    ],
    "protectedHashes": [
      "9927842049e3417466535a0dbbc853d58b382887d836568bbb27ad9484eaaa68",
      "1029c923d9f7e332aca5bc06ac0131f4047c398bd22a50ecf25ff2532b58f55c"
    ]
  },
  {
    "type": "poem",
    "format": "post",
    "theme": "dark",
    "pages": 2,
    "hashes": [
      "0f35ac6510d65401ac740a024559995d9bec90ee513abb84cd9f7fecf360ce71",
      "7aeabb5deb931acbc72510c42ab050f09514b0625dde5d37b6a2309c520a6eec"
    ],
    "protectedHashes": [
      "d1dd06fcdf5a00ecb121794c70fc42cfb263d3c7e6b26422538c95e9c9124a30",
      "e79e8804ec0d65b867b2c7cfefdcf0011a6d515cedda358ad500d9b96e2990bf"
    ]
  },
  {
    "type": "poem",
    "format": "story",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "cdde7ab525228da8b3e83f1f99bf157884c82472cda40e9d91421d0f6b78ca33"
    ],
    "protectedHashes": [
      "ec4ed821f852b2f107da83c0c5024dbf3c0e422d5a33e6bba65810b53ff47a29"
    ]
  },
  {
    "type": "poem",
    "format": "story",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "7af542c700407b2109a2ea22feb29b1cfe73ae286a367845bf074c474b0d1257"
    ],
    "protectedHashes": [
      "f22b48cb942119c88801e4a2b68277896a001e9419177d04fddae78e8d9caec1"
    ]
  },
  {
    "type": "bible",
    "format": "post",
    "theme": "light",
    "pages": 4,
    "hashes": [
      "203b1b0538d6368e740cf5be3204d83cff0f8ae2861d00d207c6f20329128202",
      "b93600e583ce2e0b4bf700fb499be9acee4b2383d6c59b263939d88a32bdd8ce",
      "12632cd100a11bbaf301fe7637ff5b6d8ffb21ce90e154cc5c30334342913544",
      "be9481430da18fb23e29cd3b1dab2177f9544ca820dc27c1f02da24f10df8e25"
    ],
    "protectedHashes": [
      "da61258f3e88cba50268f31184c01a402c120c974de2c6a6ad935faea65e2b3b",
      "aad67b8751cc929054bfa6024ffe11bcd80c6967e38d330eb822fd48a44538df",
      "176c67a6ba2103a1ac859779566f15f093086d6556b7d1f8255faa69d91ac89f",
      "5093dd0da5e637d42e6c041c495ab3783d6b6fc68880ac9b57dce48a177b573c"
    ]
  },
  {
    "type": "bible",
    "format": "post",
    "theme": "dark",
    "pages": 4,
    "hashes": [
      "362a4f85d93305303caf51ded231a58ba6253a95ea90f17024af38f2037200fc",
      "f4b7cd7d46d042e54add16a24367f786a47e66f14e01341816809e7fa08c6a58",
      "b73e2189d25ffc95994b0a330421bc82be67dba0fdad568f42080728dd006a57",
      "fecafbf9c928507d01d9eebaf9ae59d82d651abf5ddad0456db8a100c648bc65"
    ],
    "protectedHashes": [
      "15a0237bb907b1f7f46a886f5f5f3cea432e2bfd9d8e3c0191cd6fd4a453ad25",
      "645750569fa13836143af9cdc39b0cd156a55da55544d3779f5299ecffd70b35",
      "775a1dbce7ef3e2010b622b2c53e7b014acaed2ee0061f7cc59468d7e00a5814",
      "aabccc9694c76d6bb3717209de995dd6362abfceb6987e6c7ab84c2aadade58c"
    ]
  },
  {
    "type": "bible",
    "format": "story",
    "theme": "light",
    "pages": 3,
    "hashes": [
      "b96369946146768ddde2bd4af13b4e5008773be96ad1f8e3a3d5752c79a90dce",
      "9e3e7d7a148dc021e0f725211d62f38093e1b06f82ad2871411846bb7eb05f9a",
      "7915602bda10195e4e00fcf2f85f8550a8093296393314a6b6a22b453c099c97"
    ],
    "protectedHashes": [
      "711e0adfe5fbf96e06bc36bd20f60320384a149e652b167a5e91fd0cf3d6aef5",
      "16d840f376c33228248cb912dd79931a49696e3ca44d8801c4f4d931440fddfc",
      "8fcd93536f6373883172675ca172cec6001716bd7ff9b508c47771a93016902c"
    ]
  },
  {
    "type": "bible",
    "format": "story",
    "theme": "dark",
    "pages": 3,
    "hashes": [
      "7fc34a86036caf885936c126e094d27276bd9d8845a654b90efdfd3cf5be4aa9",
      "91cb03c80b99b319e2a4d039963fa96c990c490be2275aafb067cad94027a47e",
      "f4a1ce36a027484957981db09b177e770c6ab3d1776cf6d57cfb80e11392f0ee"
    ],
    "protectedHashes": [
      "6890fcc9a7b1fa0dffe00985b6d102cf3fed4bd0e0f4157b5685fb75897e669d",
      "5f536937918bf54ed52d8208fa5dfa9c165e1a044f1f10ca30458393d9f0db64",
      "004497b537bf73e11d7f8e18682390a0bab6e8aed838eb15c1713756d1f624aa"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "editorial",
    "format": "post",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "50a65879c68e1b7db92b30dac374c769698b52e51daace10d8541e2aa5c233b2"
    ],
    "protectedHashes": [
      "8384e840ef2f3edc70ac87727612274580c6f160cda953033b88b958e8ac8e4e"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "editorial",
    "format": "post",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "d55d799597ea48f0f79f994eba6cd98a134ebaff3949931e991d308ebaafb0c2"
    ],
    "protectedHashes": [
      "d2e8d9aa76c5ace0e266ce475f0b1862e8c9ff94470ecffa1f4725b969b7f0b7"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "editorial",
    "format": "story",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "e10d9b9e10a3f24cae60bc8abb774e8251d6e3beed053267453a88e6f62573f5"
    ],
    "protectedHashes": [
      "aa50bea3128377e3debc0d582f948f747968b5d972e907876bc04250432a37b5"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "editorial",
    "format": "story",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "a3835b040dab088c654647fb3d912a6f962d6d08b11846b9b302205ca290f134"
    ],
    "protectedHashes": [
      "cec592090492ef53bea6f1985ab4754c2c2ebf6ebb3c360cbe526a7dc1e8cde7"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "signature",
    "format": "post",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "65dc38610afdbff176050cc17789f08c7119df39431cb3eb4ec101f27c609da4"
    ],
    "protectedHashes": [
      "f1a26cfef7db6ca09c5bf7ce4ea29d7a18932290172feb04a91a7e7216467bd3"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "signature",
    "format": "post",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "531465f7bc4cebf849b8ea912f46ab282792db55c07dd2ce70d1d4ef2aa1a812"
    ],
    "protectedHashes": [
      "0e2bd78b2e548793b85288edf1786e04f0d4a8b99268b5a6d1a1bf382a5331df"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "signature",
    "format": "story",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "a4424e6d2d27df37488cb4dfbaa8cae11004186775c683e6b01fb8b750e86f0f"
    ],
    "protectedHashes": [
      "2ca7cceb6c976ffeb1c29c59c1afe3c45fd385ee0c5197a75f95f4201db4c312"
    ]
  },
  {
    "type": "quote",
    "fixture": "diderot",
    "composition": "signature",
    "format": "story",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "c26a2af9338d1302e3ea1f825f6b803c93dfdbde400f5157ffe583a7913d2fc1"
    ],
    "protectedHashes": [
      "7ce27705f3ed4d2b5549445b0b9eab2fdac188d53034a0b85f596a457d6ced4d"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "editorial",
    "format": "post",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "e41c27614a2399d341c854a470efec0431db402b7309e4111761310ff82643e0"
    ],
    "protectedHashes": [
      "182ffa420901e884344ffdbd1d0a88be2ce0c80a772d428058ab27c086b922cd"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "editorial",
    "format": "post",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "00b1f53dad5ced3b0796b8a54ecb692218d44e5b2806dcf7b2b00f18190b2fa6"
    ],
    "protectedHashes": [
      "45e0e8f7a6ec715f7bf1dc399d50c7cf34122721289e13db8a209a40ed8d1a52"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "editorial",
    "format": "story",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "4b96495a27e509c0344de87ba457edc533a6aa0ed31ed1dac35876b987e18fcf"
    ],
    "protectedHashes": [
      "52cd767536d7dce9de9ea0db37938dfa1bd796ac93a79d13b742bb752e371436"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "editorial",
    "format": "story",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "6480d5bb3c33d8a1bd82d550526601fe1558c9d654e3f3713d69781651d9a9ac"
    ],
    "protectedHashes": [
      "4945bd57c5db1e95e6e3ccd7e2cb14d59f9145ba9b5482c65ac7411750141397"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "signature",
    "format": "post",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "976cd667f16a94d19cf5b33d9c266dd223035b5bea5282fbf1124795867f5450"
    ],
    "protectedHashes": [
      "f5101cb4b0caf52ace775bccb14228c945afbcf42e1e560ead96af9a657a406f"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "signature",
    "format": "post",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "a6b2e73656129fb3357394a9054cd45e8e31e9c309e7e5fcf10a2f20a5d18bcd"
    ],
    "protectedHashes": [
      "b94d3d6424c79ced3db588bb46b665f25b610a3e75bbd9c4eb6bd73ab1b30e29"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "signature",
    "format": "story",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "81493577223d3eb0008e2da4e1730c2b1f8a9d38338362796999375954160115"
    ],
    "protectedHashes": [
      "99d3d920c22f2f7a3442068b71e10659e087a425367d49e91077d128344326c2"
    ]
  },
  {
    "type": "quote",
    "fixture": "lem",
    "composition": "signature",
    "format": "story",
    "theme": "dark",
    "pages": 1,
    "hashes": [
      "4dac0e85c46454ca9287faa602d75c59b570d413e74bb5e9faf6b55028307d04"
    ],
    "protectedHashes": [
      "3bed43bf3b67de61338df235966fd5c686e0eba26888bfc0bfafcbdee043dfee"
    ]
  }
] as const;

async function hashOutsideMonoMetadata(image: Buffer, boxes: ShareLayoutBox[], width: number, height: number) {
  const names = new Set(['eyebrow', 'page-number', 'quote-page-number', 'source', 'date', 'url']);
  const pixels = await sharp(image).removeAlpha().raw().toBuffer();
  for (const box of boxes.filter(box => names.has(box.name))) {
    // Snap the small ink allowance to a common grid; subpixel font advances must
    // not change which paper pixels are masked. All other image pixels stay locked.
    const left = Math.max(0, Math.floor((box.left - 4) / 16) * 16);
    const top = Math.max(0, Math.floor((box.top - 4) / 16) * 16);
    const right = Math.min(width, Math.ceil((box.left + box.width + 4) / 16) * 16);
    const bottom = Math.min(height, Math.ceil((box.top + box.height + 4) / 16) * 16);
    for (let y = top; y < bottom; y += 1) pixels.fill(0, (y * width + left) * 3, (y * width + right) * 3);
  }
  return createHash('sha256').update(pixels).digest('hex');
}

function request(value: unknown, headers: Record<string, string> = {}) {
  return new Request('http://localhost:3000/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(value) });
}

test('Request validation whitelists only Poem/Bible/Quote and explicit image options, preserving all editorial bytes', () => {
  for (const payload of [DEV_POEM, DEV_BIBLE, DEV_QUOTE]) {
    const options = { format: 'story', theme: 'dark', ...(payload.type === 'quote' ? { composition: 'signature' } : {}) };
    const parsed = parseShareImageRequest({ payload: { ...payload, note: 'Excluded note', injected: true }, options });
    assert.deepEqual(parsed.options, options);
    assert.equal('note' in parsed.payload, false);
    assert.equal('injected' in parsed.payload, false);
    assert.notEqual(parsed.payload.type, 'word');
    if (parsed.payload.type !== 'word' && parsed.payload.type !== 'saint') {
      assert.equal(parsed.payload.type === 'quote' ? parsed.payload.quoteText : parsed.payload.body, payload.type === 'quote' ? payload.quoteText : payload.body);
    }
  }
  const valid = { payload: DEV_QUOTE, options: { format: 'post', theme: 'light', composition: 'editorial' } };
  for (const invalid of [
    { ...valid, payload: { ...DEV_QUOTE, type: 'word' } },
    { ...valid, payload: { ...DEV_QUOTE, seal: 'day' } },
    { ...valid, payload: { ...DEV_QUOTE, date: '2026-02-30' } },
    { ...valid, payload: { ...DEV_QUOTE, url: 'javascript:alert(1)' } },
    { ...valid, payload: { ...DEV_QUOTE, quoteText: '' } },
    { ...valid, options: { format: 'square', theme: 'light', composition: 'editorial' } },
    { ...valid, options: { format: 'post', theme: 'system', composition: 'editorial' } },
    { ...valid, options: { format: 'post', theme: 'light' } },
    { ...valid, options: { format: 'post', theme: 'light', composition: 'centered' } },
    { payload: DEV_BIBLE, options: valid.options },
  ]) assert.throws(() => parseShareImageRequest(invalid), ShareRequestError);
});

test('Public endpoint bounds input size and origin, rejecting unsupported requests instead of truncating', async () => {
  const value = { payload: DEV_POEM, options: { format: 'post', theme: 'light' } };
  assert.equal((await readShareImageRequest(request(value))).payload.type, 'poem');
  assert.equal((await readShareImageRequest(request(value, { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }))).payload.type, 'poem', 'Use the actual Host even if Next puts localhost in request.url.');
  for (const [req, status] of [
    [request(value, { origin: 'https://another-site.example' }), 403],
    [request(value, { 'sec-fetch-site': 'cross-site' }), 403],
    [request(value, { 'Content-Type': 'text/plain' }), 415],
    [request(value, { 'content-length': String(MAX_SHARE_REQUEST_BYTES + 1) }), 413],
    [new Request('http://localhost:3000/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(MAX_SHARE_REQUEST_BYTES + 1) }), 413],
    [new Request('http://localhost:3000/api/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }), 400],
    [request({ ...value, payload: { ...DEV_POEM, body: 'x'.repeat(16_001) } }), 413],
  ] as const) {
    const response = await handleShareImageRequest(req);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
});

for (const snapshot of approved) {
  test(`Home adapter preserves approved composition outside requested metadata: ${snapshot.type} ${'fixture' in snapshot ? snapshot.fixture : ''} ${'composition' in snapshot ? snapshot.composition : ''} ${snapshot.format} ${snapshot.theme}`, async () => {
    const payload = snapshot.type === 'poem' ? DEV_POEM : snapshot.type === 'bible' ? DEV_BIBLE : snapshot.fixture === 'lem' ? DEV_LONG_QUOTE : DEV_QUOTE;
    const options = { format: snapshot.format, theme: snapshot.theme, imageFormat: 'png' as const, ...('composition' in snapshot ? { composition: snapshot.composition } : {}) };
    const result = await renderShareImageRequest({ payload, options });
    assert.equal(result.pages.length, snapshot.pages);
    assert.deepEqual(result.pages.map(page => createHash('sha256').update(page.image).digest('hex')), snapshot.hashes);
    assert.deepEqual(await Promise.all(result.pages.map(page => hashOutsideMonoMetadata(page.image, page.boxes, result.layout.width, result.layout.height))), snapshot.protectedHashes);
    for (const rendered of result.pages) {
      const metadata = await sharp(rendered.image).metadata();
      assert.equal(metadata.width, 1080);
      assert.equal(metadata.height, options.format === 'post' ? 1350 : 1920);
      if (options.format === 'story') {
        assert.deepEqual(result.layout.safeArea, { top: 250, bottom: 250, left: 72, right: 72 });
        for (const box of rendered.boxes.filter(box => box.name !== 'page')) {
          assert.ok(box.top >= 250 && box.top + box.height <= 1670);
          assert.ok(box.left >= 72 && box.left + box.width <= 1008);
        }
      }
    }
    const original = payload.type === 'quote' ? payload.quoteText : payload.body;
    const reconstructed = result.pages.flatMap(({ page }) => 'units' in page ? page.units.map(unit => unit.raw) : page.blocks.map(block => block.raw)).join('');
    assert.equal(reconstructed, original);
  });
}

test('Quote endpoint roundtrip provides one complete PNG, exact text/URL and composition, without a ZIP', async () => {
  const input: ShareImageRequest = { payload: DEV_LONG_QUOTE, options: { format: 'post', theme: 'dark', imageFormat: 'png', composition: 'signature' } };
  const response = await handleShareImageRequest(request(input));
  assert.equal(response.status, 200);
  assert.ok(response.headers.get('Content-Type')?.startsWith('multipart/form-data; boundary='));
  const prepared = await prepareShareImages(response, input);
  assert.equal(prepared.pages.length, 1);
  assert.equal(prepared.manifest.pages[0].index, 1);
  assert.equal(prepared.manifest.text, getShareText(DEV_LONG_QUOTE));
  assert.equal(prepared.manifest.url, DEV_LONG_QUOTE.url);
  assert.equal(prepared.manifest.composition, 'signature');
  assert.equal(prepared.download.type, 'image/png');
  const snapshot = approved.find(value => value.type === 'quote' && value.fixture === 'lem' && value.composition === 'signature' && value.format === 'post' && value.theme === 'dark')!;
  assert.deepEqual(await Promise.all(prepared.files.map(async file => createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex'))), snapshot.hashes);
  prepared.dispose();
});

test('Poem endpoint still provides all multipage PNGs and the client ZIP', async () => {
  const input: ShareImageRequest = { payload: DEV_POEM, options: { format: 'post', theme: 'light', imageFormat: 'png' } };
  const response = await handleShareImageRequest(request(input));
  assert.equal(response.status, 200);
  const prepared = await prepareShareImages(response, input);
  try {
    assert.equal(prepared.pages.length, 2);
    assert.equal(prepared.download.type, 'application/zip');
    assert.equal(prepared.manifest.text, getShareText(DEV_POEM));
    const snapshot = approved.find(value => value.type === 'poem' && value.format === 'post' && value.theme === 'light')!;
    assert.deepEqual(await Promise.all(prepared.files.map(async file =>
      createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex'))), snapshot.hashes);
  } finally { prepared.dispose(); }
});

test('All share payloads replace submitted local URLs with canonical dated sections, including PNG and manifest', async () => {
  for (const payload of [DEV_POEM, DEV_BIBLE, DEV_QUOTE, DEV_WORD]) {
    const options = { format: 'post', theme: 'light', ...(payload.type === 'quote' ? { composition: 'editorial' } : {}) };
    for (const url of ['http://localhost:3000/', 'http://127.0.0.1:3000/?data=2026-01-01', 'http://192.168.1.75:3000/']) {
      const parsed = parseShareImageRequest({ payload: { ...payload, url }, options });
      assert.equal(parsed.payload.url, getPublicShareUrl(payload.type, payload.date));
      assert.ok(getShareText(parsed.payload).endsWith(parsed.payload.url));
    }
  }
  const input: ShareImageRequest = { payload: { ...DEV_QUOTE, url: 'http://192.168.1.75:3000/' }, options: { format: 'story', theme: 'light', composition: 'editorial' } };
  const response = await handleShareImageRequest(request(input));
  assert.equal(response.status, 200);
  const prepared = await prepareShareImages(response, input);
  try {
    assert.equal(prepared.manifest.url, DEV_QUOTE.url);
    assert.equal(prepared.manifest.text, getShareText(DEV_QUOTE));
    const snapshot = approved.find(value => value.type === 'quote' && value.fixture === 'diderot' && value.composition === 'editorial' && value.format === 'story' && value.theme === 'light')!;
    assert.deepEqual(await Promise.all(prepared.files.map(async file => createHash('sha256').update(new Uint8Array(await file.arrayBuffer())).digest('hex'))), snapshot.hashes);
  } finally { prepared.dispose(); }
});

test('Missing authentic quote biography yields an explicit image error while complete text remains available', async () => {
  const payload = { ...DEV_QUOTE, shortBio: '' };
  const response = await handleShareImageRequest(request({ payload, options: { format: 'story', theme: 'light', composition: 'editorial' } }));
  assert.equal(response.status, 422);
  assert.equal((await response.json()).code, 'layout');
  assert.ok(getShareText(payload).includes(payload.quoteText));
});

test('An oversized Quote yields a single-image layout error instead of partial PNGs or pagination', async () => {
  const payload = { ...DEV_LONG_QUOTE, quoteText: Array(3).fill(DEV_LONG_QUOTE.quoteText).join('\n\n') };
  const response = await handleShareImageRequest(request({ payload, options: { format: 'post', theme: 'light', composition: 'signature' } }));
  assert.equal(response.status, 422);
  const result = await response.json();
  assert.equal(result.code, 'layout');
  assert.match(result.error, /singola immagine/u);
  assert.equal(Object.hasOwn(result, 'pages'), false);
  assert.ok(getShareText(payload).includes(payload.quoteText));
});

test('Server preflight stops excessive page counts before rasterization, never returning a partial document', async () => {
  const payload = { ...DEV_POEM, body: Array(300).fill('Un verso di prova.').join('\n') };
  await assert.rejects(renderShareImageRequest({ payload, options: { format: 'post', theme: 'light' } }), (error: unknown) => error instanceof ShareLayoutError && /24 immagini/u.test(error.message));
});
