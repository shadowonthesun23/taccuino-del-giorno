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

// Whole-PNG hashes include the canonical base URL, 24/26px date, Geist Mono and omitted single-page counters.
// Quote fixtures now lock full anniversary bios, centered Firma and single-image fitting.
// Refreshed only after comparing 09a46a3: every decoded pixel outside the URL row is identical.
// protectedHashes lock pixels outside the current mono metadata boxes.
const approved = [
  {
    "type": "poem",
    "format": "post",
    "theme": "light",
    "pages": 2,
    "hashes": [
      "e49477231283aeed1773ccfefbf49d711852b97fd38c23d776b09af0ffb5fc63",
      "a042fcffbe4dd23da19d9e8230937bb86cd02fb44526a70fda47327efc3994f5"
    ],
    "protectedHashes": [
      "9927842049e3417466535a0dbbc853d58b382887d836568bbb27ad9484eaaa68",
      "3aa462df74ca0f70d59ac69da76b4a30c59e63f6211730512f935929bd3daae9"
    ]
  },
  {
    "type": "poem",
    "format": "post",
    "theme": "dark",
    "pages": 2,
    "hashes": [
      "906b49634bc253b4b2c4457b3d6675f9d0d8624fda25688349b986b97f2c7734",
      "b07f6da5bb73e754c713e04b2d2cc861e3aacd4ccc6fc297176496b7d49f391e"
    ],
    "protectedHashes": [
      "d1dd06fcdf5a00ecb121794c70fc42cfb263d3c7e6b26422538c95e9c9124a30",
      "3750d75b7381672c9b6424b21f89b0b8df8b49c399c01879b3c025cd906e8c52"
    ]
  },
  {
    "type": "poem",
    "format": "story",
    "theme": "light",
    "pages": 1,
    "hashes": [
      "8a239ab94717a18002ffdf0665cf040d4a8c56a186cd1e1b5c495d9f6e1afdde"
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
      "9ad4ca625497364ce42972eb95c92d4bbb150abcf1a44b5d95e065951d02c5a9"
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
      "ef0e17219c3766985eed93a29853b586806f520bfb4420f39c4a3274c6fb30d1",
      "fb58147bfc0206dc0b6e5ba7cd114e2dbaaade8bac94a86273445af2d79b960d",
      "7ece353897333738249700a48dd01625505d88c77f80deb8ac9cd9c0c8edd666",
      "f5e425b245f81afdd046b58f6236827cc789c8a036aada726ec954e5a83365e6"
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
      "d8a99313b78e476dd3e92d2bc3fb6b65b163acbda5c0e6379627836531813b7b",
      "14d7bce029a95776c30b2ba751f914e2305be6d911bdaa994618cff5508caecd",
      "cdea3106f664c0dc08ff6af171010e54a28e9cf07d6c117a465c6656dd2deeb4",
      "327723c9d41d166a0c0684e2147247b040b41255de69e21e9073309e7edfc0e9"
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
      "b874e69793aad756285da67ffaced2b08da97f1e1e7d07f83481a567247ee2ea",
      "4dda436c27ffa7f4979dbfa416d081b711811945840fce479d85a5e9c8c87a85",
      "13ed0a1a784f99e6f529a895778fc99246878a9ab9d5bde790bc46895996690d"
    ],
    "protectedHashes": [
      "1d52c28e719b14956e40524273c2060e44b6646e81756462ce30dc303072d318",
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
      "f6db23e7796e3a3100b6ef4714c318d263b4c15bb7635cf86e637074d778e7dc",
      "8818b70374b761871fdfcbc665b3b02b21779b4aeebf53a8fba28fba7893e416",
      "5bd862cfe1a745cfc267a2d74bc3b3f89881bed2be61064f4bd6f2850ba01a67"
    ],
    "protectedHashes": [
      "6cd268179336fc1ecbcabf629c9e574b14a9c893c279f1a1c7108902bff56eb4",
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
      "f62500707effa9d1d3ce4dc62e2400898b1181b25f1132f4f7c276d54553d388"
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
      "c78aa90d2dccbfdfc9c998cfa567d08e2d0d6fd242db920fccb598fb4d1cb65c"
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
      "2d9781afd715c83ae1b1ee0d608628e783f360649bea6e21abdc113f65ddef03"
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
      "0bc8b651fe758b57c3bacbab1264cd501830330e7a8e367809e619999d0efcb7"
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
      "3d63512e73289c1d39f9ae704ac30a59e26a368ef10682183ac3f0f1eb156b92"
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
      "d3bcc16a9a8f1431c4a0ba11b45db0a02b1009208c0c437927131cec65704551"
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
      "be432f3fa01380991b50fa11206fbf3ee70821f32e186245d074e71bdf169fe1"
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
      "dcc46a15b9ce1695c27df9ec367e7239d049dcfc44cf3ba06edb782a85211176"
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
      "c18aa994df9dcfbbc7d1210d49efb098aff081815efb6b85f4359d93ce6af60a"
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
      "8ab62bde611a48e6d12de1736c0681f3226954a02314cb984ef25b136673c8e5"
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
      "ecfb6a7d8568ff1238d7b4652d7baf069cc99a15b96d5ecef01b492944ea00e6"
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
      "10886b7516311ca38f2476c334790e1648fe4b0ba491e41391f6e3896145f315"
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
      "c70a843db52060d9d1e0824b66e440b3a60a6a58ed5dba7dea83cfc44f6db1d2"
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
      "8c32dce77dda6d247b19a053c42632a27c9e74bd8cad5a3fd24bc97bdb325f78"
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
      "45899443ee08d6c78822f5a44d35dbb6919f89f036f2da8cfd78f180b1713a54"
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
      "35a7e7aaae67857418df7c0c0f859262bea1513a87a43dfedf061bd556f596e2"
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
    assert.deepEqual(parsed.options, { ...options, imageFormat: 'jpeg' });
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

test('Functional sharing retains canonical dated sections; printed image footers use the base URL', async () => {
  for (const payload of [DEV_POEM, DEV_BIBLE, DEV_QUOTE, DEV_WORD]) {
    const options = { format: 'post', theme: 'light', ...(payload.type === 'quote' ? { composition: 'editorial' } : {}) };
    for (const url of ['http://localhost:3000/', 'http://127.0.0.1:3000/?data=2026-01-01', 'http://192.168.1.75:3000/']) {
      const parsed = parseShareImageRequest({ payload: { ...payload, url }, options });
      assert.equal(parsed.payload.url, getPublicShareUrl(payload.type, payload.date));
      assert.ok(getShareText(parsed.payload).endsWith(parsed.payload.url));
    }
  }
  const input: ShareImageRequest = { payload: { ...DEV_QUOTE, url: 'http://192.168.1.75:3000/' }, options: { format: 'story', theme: 'light', imageFormat: 'png', composition: 'editorial' } };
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
