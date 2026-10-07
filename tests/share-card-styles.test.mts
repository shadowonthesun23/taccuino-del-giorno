import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { ShareCardStyleControl } from '../components/share/ShareCardStyleControl.ts';
import { getAvailableShareCardStyles, getDefaultShareCardStyle, normalizeShareCardStyleConfig, resolveShareCardStyle } from '../lib/share/card-style.ts';
import { getShareImageOptions } from '../lib/share/home.ts';
import { parseShareImageRequest } from '../lib/share/request.ts';
import { normalizeShareReveal } from '../lib/share/reveal.ts';
import { layoutSaintShare } from '../lib/share/saint-render.server.ts';
import { paintClassicSaintArtwork, fitClassicSaintShareTitle } from '../lib/share/saint-classic.server.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { getShareFrame } from '../lib/share/renderer.server.ts';
import type { SaintSharePayload, ShareCardStyle } from '../lib/share/types.ts';

const options = { format: 'story', theme: 'light' } as const;
const base: SaintSharePayload = { type: 'saint', date: '2026-10-07', seal: 'editorial',
  url: 'https://dayatlas.vercel.app/7-ottobre-2026/santo',
  saints: [{ name: 'Beata Vergine Maria del Rosario', role: 'Madre di Gesù', years: '', biography: 'La biografia completa rimane nel suo spazio di lettura.' }] };
const bytes = await sharp({ create: { width: 30, height: 60, channels: 3, background: '#73543b' } }).png().toBuffer();
const photo: SaintSharePayload = { ...base, artwork: {
  imageUrl: `data:image/png;base64,${bytes.toString('base64')}`, credit: 'Iconografia di prova', crop: { x: 50, y: 0, zoom: 1 },
} };
const material: SaintSharePayload = { ...photo, shareReveal: normalizeShareReveal({ mode: 'manual', variant: 'vertical-full', imageOffsetX: 12 }) };
type StyleButton = { key: string; props: { children: string; onClick: () => void; 'aria-pressed': boolean } };
const styleButtons = (tree: ReturnType<typeof ShareCardStyleControl>) =>
  (tree as unknown as { props: { children: StyleButton[] } }).props.children;

test('Availability and defaults: no photo → Base; photo → Base/Classico; configured photo → all three', () => {
  for (const [payload, available, initial] of [
    [base, ['base'], 'base'], [photo, ['base', 'classic'], 'classic'], [material, ['base', 'classic', 'material'], 'classic'],
  ] as const) {
    assert.deepEqual(getAvailableShareCardStyles(payload), available);
    assert.equal(getDefaultShareCardStyle(payload), initial);
    for (const cardStyle of available) assert.equal(parseShareImageRequest({ payload, options: { ...options, cardStyle } }).options.cardStyle, cardStyle);
  }
  assert.equal(resolveShareCardStyle(base, 'material'), 'base');
  assert.equal(resolveShareCardStyle(photo, 'material'), 'classic');
  assert.throws(() => parseShareImageRequest({ payload: photo, options: { ...options, cardStyle: 'material' } }));
  assert.throws(() => parseShareImageRequest({ payload: material, options: { ...options, cardStyle: 'unknown' } }));
});

test('Explicit editorial permissions override image/reveal inference, save the default and remain independent', async () => {
  for (const classic of [false, true]) for (const materialEnabled of [false, true]) {
    const defaultStyle = materialEnabled ? 'material' : classic ? 'classic' : 'base';
    const shareStyles = normalizeShareCardStyleConfig({ classic, material: materialEnabled, defaultStyle });
    const payload = { ...material, shareStyles };
    const available: ShareCardStyle[] = ['base', ...(classic ? ['classic' as const] : []), ...(materialEnabled ? ['material' as const] : [])];
    assert.deepEqual(getAvailableShareCardStyles(payload), available);
    assert.equal(getDefaultShareCardStyle(payload), defaultStyle);
    for (const cardStyle of ['base', 'classic', 'material'] as const) {
      if (available.includes(cardStyle)) {
        assert.deepEqual(parseShareImageRequest({ payload, options: { ...options, cardStyle } }).payload, payload);
      } else assert.throws(() => parseShareImageRequest({ payload, options: { ...options, cardStyle } }));
    }
    assert.deepEqual(getAvailableShareCardStyles({ ...payload, artwork: undefined }), ['base']);
    assert.equal(getDefaultShareCardStyle({ ...payload, artwork: undefined }), 'base');
    for (const format of ['post', 'story'] as const) {
      const implicit = await layoutSaintShare(payload, { ...options, format, theme: format === 'post' ? 'light' : 'dark' });
      assert.equal(!!implicit.artwork, defaultStyle !== 'base');
      assert.equal(!!implicit.reveal, defaultStyle === 'material');
      if (defaultStyle === 'base') assert.equal(implicit.pages[0].textWidth, implicit.contentWidth);
    }
  }
  assert.deepEqual(normalizeShareCardStyleConfig({ classic: 'true', material: true, defaultStyle: 'classic' }),
    { classic: false, material: true, defaultStyle: 'base' });
});

test('The selector exposes only styles, hides for Base alone and sends the selected style without changing Editor settings', () => {
  const original = JSON.stringify(material);
  let selected: ShareCardStyle = getDefaultShareCardStyle(material);
  const render = (payload: SaintSharePayload) => ShareCardStyleControl({
    availableStyles: getAvailableShareCardStyles(payload), selected, lingua: 'IT', className: 'segment',
    onChange: value => { selected = value; },
  });
  assert.equal(render(base), null);
  assert.equal(styleButtons(render(photo)).length, 2);
  for (const style of ['base', 'classic', 'material'] as const) {
    const tree = render(material)!;
    const buttons = styleButtons(tree);
    assert.deepEqual(buttons.map((button: { props: { children: string } }) => button.props.children), ['Base', 'Classico', 'Materico']);
    buttons.find((button: { key: string }) => button.key === style)!.props.onClick();
    const request = parseShareImageRequest({ payload: material,
      options: getShareImageOptions('saint', { ...options, composition: 'editorial' }, selected) });
    assert.equal(request.options.cardStyle, style);
    assert.deepEqual(request.payload, material);
    assert.equal(styleButtons(render(material)).find(button => button.key === style)!.props['aria-pressed'], true);
  }
  assert.equal(JSON.stringify(material), original);
  assert.equal(getShareImageOptions('bible', { ...options, composition: 'editorial' }, 'material').cardStyle, undefined);
});

test('Base uses the full typographic width and exactly the no-photo composition, without requesting artwork', async () => {
  const plain = await layoutSaintShare(base, { ...options, cardStyle: 'base' });
  const withPhoto = await layoutSaintShare({ ...material, artwork: { ...photo.artwork!, imageUrl: 'https://invalid.example/never-fetch' } },
    { ...options, cardStyle: 'base' });
  assert.deepEqual(withPhoto, plain);
  assert.equal(plain.pages[0].textWidth, plain.contentWidth);
  assert.equal(plain.artwork, undefined);
  assert.equal(plain.reveal, undefined);
  assert.equal(plain.pages[0].blocks[0].raw, base.saints[0].biography);
});

// Compare against actual Git source, not a duplicate of the implementation under test.
async function historicalModule<T>(revision: string, path: string): Promise<T> {
  const ts = createRequire(import.meta.url)('typescript') as typeof import('typescript');
  const file = new URL(`../${path}`, import.meta.url);
  const source = execFileSync('git', ['show', `${revision}:${path}`], { encoding: 'utf8' })
    .replace(/from '([^']+)'/gu, (_match, specifier: string) => `from '${specifier.startsWith('.')
      ? new URL(specifier, file).href : import.meta.resolve(specifier)}'`);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext } }).outputText;
  return import(`data:text/javascript,${encodeURIComponent(js)}`) as Promise<T>;
}

test('Classico recovers the preceding online raster wash and measured title; it never activates the torn footer', async () => {
  const previousImage = await historicalModule<{ paintSaintArtwork: typeof paintClassicSaintArtwork }>('5d641345^', 'lib/share/saint-image.server.ts');
  const previousLayout = await historicalModule<{ fitSaintShareTitle: typeof fitClassicSaintShareTitle }>('5d641345^', 'lib/share/saint-render.server.ts');
  const assets = await loadShareAssets(), canvas = getShareFrame(options), width = Math.round(canvas.contentWidth * 0.6);
  const veil = { readingRight: 210, footerTop: 560, top: 32 };
  for (const theme of ['light', 'dark'] as const) assert.equal(
    await paintClassicSaintArtwork(bytes, photo.artwork!, 360, 640, theme, veil),
    await previousImage.paintSaintArtwork(bytes, photo.artwork!, 360, 640, theme, veil));
  const title = await fitClassicSaintShareTitle(photo, options, width, canvas.contentWidth, true, assets);
  const oldTitle = await previousLayout.fitSaintShareTitle(photo, options, width, canvas.contentWidth, true, assets);
  assert.deepEqual(title, { ...oldTitle, lineHeight: 1.4 });
  const layout = await layoutSaintShare(material, { ...options, cardStyle: 'classic' });
  assert.ok(layout.artwork);
  assert.equal(layout.reveal, undefined);
  assert.equal(layout.title.text, undefined);
  assert.equal(layout.pages[0].textWidth, width);
});

test('Material selection retains the approved layout and raster bytes in both themes; Editor requests remain identical', async () => {
  const approved = await historicalModule<{ layoutSaintShare: typeof layoutSaintShare }>('5d641345', 'lib/share/saint-render.server.ts');
  for (const theme of ['light', 'dark'] as const) {
    const expected = await approved.layoutSaintShare(material, { ...options, theme });
    const snapshot = (layout: Awaited<ReturnType<typeof layoutSaintShare>>) => ({ ...layout,
      artwork: layout.artwork ? { ...layout.artwork,
        dataUrl: createHash('sha256').update(layout.artwork.dataUrl).digest('hex') } : undefined });
    assert.deepEqual(snapshot(await layoutSaintShare(material, { ...options, theme, cardStyle: 'material' })), snapshot(expected));
    assert.deepEqual(snapshot(await layoutSaintShare(material, { ...options, theme })), snapshot(expected));
  }
});
