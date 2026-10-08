import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { Children, isValidElement, type CSSProperties, type ReactNode } from 'react';
import satori from 'satori';
import { ShareDocumentFooter } from '../components/share/SharePrimitives.ts';
import { ShareCompactFooter, ShareRevealFooter } from '../components/share/ShareRevealFooter.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { getShareSeal } from '../lib/share/renderer.server.ts';
import { SHARE_FONTS, SHARE_PALETTES } from '../lib/share/tokens.ts';
import { getCanonicalBaseUrl, getPublicShareUrl } from '../lib/public-urls.ts';

function findBoxText(node: ReactNode, name: string): ReactNode {
  if (!isValidElement<{ children?: ReactNode; 'data-share-box'?: string }>(node)) return undefined;
  if (node.props['data-share-box'] === name) return node.props.children;
  for (const child of Children.toArray(node.props.children)) {
    const found = findBoxText(child, name);
    if (found !== undefined) return found;
  }
}

test('All image footer variants print only the configured base URL; dated functional links and copy remain unchanged', async () => {
  const assets = await loadShareAssets(), previous = process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL;
  process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL = 'https://www.dayatlas.example';
  try {
    for (const type of ['quote', 'poem', 'bible', 'saint', 'word'] as const) {
      const payload = { date: DEV_POEM.date, source: '', url: getPublicShareUrl(type, DEV_POEM.date) };
      const originalUrl = payload.url;
      for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
        for (const footer of [ShareDocumentFooter, ShareRevealFooter, ShareCompactFooter]) {
          const node = footer(payload, 936, theme, getShareSeal(assets, { format, theme }), format);
          assert.equal(findBoxText(node, 'url'), getCanonicalBaseUrl());
          assert.equal(payload.url, originalUrl);
          assert.notEqual(findBoxText(node, 'url'), payload.url);
        }
      }
    }
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL; else process.env.NEXT_PUBLIC_DAY_ATLAS_BASE_URL = previous;
  }
});

test('Post/Story dates render at 24/26px with embedded glyphs and the same footer geometry in Light/Dark', async () => {
  const assets = await loadShareAssets();
  let footerHeight: number | undefined;
  for (const format of ['post', 'story'] as const) for (const theme of ['light', 'dark'] as const) {
    const options = { format, theme };
    const styles = new Map<string, CSSProperties>();
    const heights = new Map<string, number>();
    const svg = await satori(ShareDocumentFooter(DEV_POEM, 912, theme, getShareSeal(assets, options), format), {
      width: 912, fonts: assets.fonts,
      onNodeDetected: node => {
        const name = node.props['data-share-box'];
        if (typeof name === 'string') {
          styles.set(name, node.props.style as CSSProperties);
          heights.set(name, node.height);
        }
      },
    });
    assert.equal(styles.get('date')?.fontSize, format === 'post' ? 24 : 26);
    assert.equal(styles.get('date')?.fontFamily, SHARE_FONTS.mono);
    assert.equal(styles.get('date')?.color, SHARE_PALETTES[theme].muted);
    assert.equal(styles.get('source')?.fontSize, 21);
    assert.equal(styles.get('url')?.fontSize, 21);
    const dateHeight = heights.get('date') ?? 0;
    assert.ok(dateHeight >= 30 && dateHeight <= 31, 'The larger date occupies the existing row, allowing Yoga pixel rounding.');
    footerHeight ??= heights.get('footer');
    assert.equal(heights.get('footer'), footerHeight);
    assert.match(svg, /<path\b/u);
    assert.doesNotMatch(svg, /<text\b/u, 'Final typography is embedded as paths, not resolved by an OS font at raster time.');
  }
});

test('Bundled Geist Mono is a static, true Regular 400 TTF rather than a variable or simulated weight', async () => {
  const assets = await loadShareAssets();
  const data = assets.fonts.find(font => font.name === SHARE_FONTS.mono)!.data;
  const mono = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const tables = new Map<string, number>();
  for (let index = 0; index < mono.readUInt16BE(4); index += 1) {
    const entry = 12 + index * 16;
    tables.set(mono.toString('ascii', entry, entry + 4), mono.readUInt32BE(entry + 8));
  }
  assert.equal(mono.readUInt32BE(0), 0x00010000);
  assert.equal(mono.readUInt16BE(tables.get('OS/2')! + 4), 400);
  assert.equal(tables.has('fvar'), false);
  assert.ok(tables.has('cmap') && tables.has('glyf'));
});

test('A fresh loader uses the exact bundled Geist bytes even with Linux platform and an invalid former OS-font override', async () => {
  const assets = await loadShareAssets();
  const data = assets.fonts.find(font => font.name === SHARE_FONTS.mono)!.data;
  const expected = createHash('sha256').update(Buffer.isBuffer(data) ? data : Buffer.from(data)).digest('hex');
  const moduleUrl = new URL('../lib/share/assets.server.ts', import.meta.url).href;
  // Import first so the local Sharp binary can initialize; this is a loader
  // portability check, not a claim of native Linux/device verification.
  const code = `
    import { createHash } from 'node:crypto';
    const { loadShareAssets } = await import(${JSON.stringify(moduleUrl)});
    Object.defineProperty(process, 'platform', { value: 'linux' });
    const assets = await loadShareAssets();
    const data = assets.fonts[3].data;
    process.stdout.write(createHash('sha256').update(Buffer.isBuffer(data) ? data : Buffer.from(data)).digest('hex'));
  `;
  const actual = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, SHARE_MONO_FONT_PATH: '/unavailable/operating-system-font.ttf' },
  });
  assert.equal(actual, expected);
});
