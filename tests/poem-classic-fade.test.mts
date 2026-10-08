import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import sharp from 'sharp';
import { classicPoemPhotoOpacity, classicPaperOpacity } from '../lib/share/paper-classic.server.ts';
import { coverShareArtwork, paintShareArtwork } from '../lib/share/artwork.server.ts';
import { createPaperPixels } from '../lib/share/paper.server.ts';
import { normalizeShareReveal, SHARE_TEAR_VARIANTS } from '../lib/share/reveal.ts';
import type { PaperRevealVeil } from '../lib/share/paper-reveal.server.ts';

function veilFor(height: number): PaperRevealVeil {
  const footerTop = height === 1350 ? 1038 : 1422;
  return { readingRight: 710, top: height === 1350 ? 76 : 250, footerTop,
    imageArea: { left: 710, top: 0, width: 370, height: footerTop } };
}

test('Poem Classic alpha is continuous in both axes, dissolves every boundary and keeps a broad recognisable core in Post/Story and both themes', () => {
  for (const height of [1350, 1920]) for (const theme of ['light', 'dark'] as const) {
    const veil = veilFor(height), area = veil.imageArea!;
    const alpha = (x: number, y: number) => classicPoemPhotoOpacity(x, y, 1080, theme, veil);
    for (let y = 0; y <= area.height; y += 1) {
      assert.equal(alpha(area.left, y), 0); assert.equal(alpha(1080, y), 0);
      assert.equal(alpha(veil.readingRight - 24, y), 0);
    }
    for (let x = 0; x <= 1080; x += 1) {
      assert.equal(alpha(x, area.top), 0); assert.equal(alpha(x, area.height), 0);
      assert.equal(alpha(x, height - 1), 0);
    }
    assert.equal(alpha(1081, area.height / 2), 0);
    assert.equal(alpha(895, -1), 0);
    assert.ok(alpha(895, area.height * 0.38) > 0.7, 'The focal portrait retains substantial contrast.');
    let coreWidth = 0;
    for (let x = area.left; x < 1080; x++) if (alpha(x, area.height * 0.45) > 0.6) coreWidth++;
    assert.ok(coreWidth > area.width * 0.4, 'The recognisable portrait spans over 40% of the photo window, not a thin strip.');
    for (let y = area.height * 0.1; y < area.height; y += area.height / 20) {
      for (let x = area.left; x < 1080; x++) {
        const a = alpha(x, y), b = alpha(x + 1, y);
        assert.ok(a >= 0 && a <= 1);
        assert.ok(Math.abs(b - a) < 0.02, 'No horizontal alpha jump at the window or inside the field.');
        assert.equal(classicPaperOpacity(x, y, 1080, theme, veil), 1 - a);
      }
    }
    for (let x = area.left + 20; x < 1080; x += area.width / 20) {
      for (let y = 0; y < area.height; y++) assert.ok(Math.abs(alpha(x, y + 1) - alpha(x, y)) < 0.01,
        'The upper and lower dissolves are continuous along Y.');
    }
    const top = Array.from({ length: 101 }, (_, index) => alpha(970, area.height * index / 400));
    const bottom = Array.from({ length: 101 }, (_, index) => alpha(970, area.height * (0.75 + index / 400)));
    assert.ok(new Set(top.map(value => Math.round(255 * value))).size > 50, 'The top fade has many alpha levels across hundreds of export pixels.');
    assert.ok(new Set(bottom.map(value => Math.round(255 * value))).size > 50, 'The bottom fade is a broad dissolve.');
  }
});

test('Poem Classic contours vary with both coordinates, retaining a gentle S and unequal upper/lower fades', () => {
  const veil = veilFor(1920), area = veil.imageArea!;
  const alpha = (u: number, v: number) => classicPoemPhotoOpacity(area.left + u * area.width, v * area.height, 1080, 'light', veil);
  // Normalised horizontal profiles would coincide for a horizontal wash
  // multiplied by a fixed top/bottom feather. Here the contour itself changes.
  const normalised = (u: number, v: number) => alpha(u, v) / alpha(0.7, v);
  assert.ok(Math.abs(normalised(0.3, 0.18) - normalised(0.3, 0.5)) > 0.05);
  assert.notEqual(alpha(0.7, 0.15), alpha(0.7, 0.85), 'The fade is not a symmetric oval/vignette.');
  const halfRise = (v: number) => {
    for (let x = area.left; x < area.left + area.width / 2; x++) {
      if (classicPoemPhotoOpacity(x, area.height * v, 1080, 'light', veil) >= 0.35) return x;
    }
    assert.fail('Missing broad transition.');
  };
  const atPhase = (phase: number) => ((veil.top ?? 0) + (veil.footerTop - (veil.top ?? 0)) * phase) / area.height;
  assert.ok(Math.abs(halfRise(atPhase(0.25)) - halfRise(atPhase(0.5))) > 10,
    'The S zero and crest produce different contour positions, beyond a straight rail.');
});

const artwork = { imageUrl: '', credit: '', crop: { x: 50, y: 50, zoom: 1 } };
const opaque = await sharp({ create: { width: 80, height: 82, channels: 3, background: '#984030' } }).png().toBuffer();
const transparent = await sharp({ create: { width: 80, height: 82, channels: 4,
  background: { r: 152, g: 64, b: 48, alpha: 0 } } }).png().toBuffer();
const rgb = (png: Buffer) => sharp(png).removeAlpha().raw().toBuffer();
const decode = (url: string) => Buffer.from(url.split(',')[1], 'base64');

test('The real Classic compositing exposes exact textured paper around every photo boundary and beneath transparent source pixels', async () => {
  for (const height of [1350, 1920]) for (const theme of ['light', 'dark'] as const) {
    const veil = veilFor(height), paper = createPaperPixels(1080, height, theme);
    const empty = await paintShareArtwork(transparent, artwork, 1080, height, theme, veil, 'classic');
    assert.deepEqual(await rgb(decode(empty)), paper, 'A transparent photograph cannot introduce the former flat dark backing.');
    const painted = await rgb(decode(await paintShareArtwork(opaque, artwork, 1080, height, theme, veil, 'classic')));
    const samePaperAt = (x: number, y: number) => {
      const index = (y * 1080 + x) * 3;
      assert.deepEqual(painted.subarray(index, index + 3), paper.subarray(index, index + 3));
    };
    for (let x = 0; x < 1080; x++) {
      samePaperAt(x, 0); samePaperAt(x, Math.ceil(veil.footerTop)); samePaperAt(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      samePaperAt(veil.imageArea!.left, y); samePaperAt(1079, y); samePaperAt(686, y);
    }
    const center = (Math.round(veil.footerTop * 0.4) * 1080 + 895) * 3;
    assert.notDeepEqual(painted.subarray(center, center + 3), paper.subarray(center, center + 3), 'The portrait remains present in the central opening.');
  }
});

function approvedModuleUrl(path: string, replacements: Record<string, string> = {}) {
  const file = new URL(`../${path}`, import.meta.url);
  const source = execFileSync('git', ['show', `8070e5f:${path}`], { encoding: 'utf8' })
    .replace(/from '([^']+)'/gu, (_match, specifier: string) => `from '${replacements[specifier] ?? (specifier.startsWith('.')
      ? new URL(specifier, file).href : import.meta.resolve(specifier))}'`);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext } }).outputText;
  return `data:text/javascript,${encodeURIComponent(js).replace(/'/gu, '%27')}`;
}
const approved = await import(approvedModuleUrl('lib/share/artwork.server.ts', {
  './paper-classic.server.ts': approvedModuleUrl('lib/share/paper-classic.server.ts'),
})) as typeof import('../lib/share/artwork.server.ts');

test('Poem Classic keeps the approved crop/pan/scale pixels, including square and vertical sources; only the alpha compositing changes', async () => {
  for (const [width, height] of [[80, 82], [60, 90]]) {
    const pixels = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      pixels.set([30 + Math.round(190 * x / width), 30 + Math.round(190 * y / height), 140], (y * width + x) * 3);
    }
    const bytes = await sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
    const area = { left: 237, top: 0, width: 123, height: 350 };
    const render = async (patch: Partial<Record<'imageOffsetX' | 'imageOffsetY' | 'imageScale', number>>) => {
      const veil = { readingRight: 237, footerTop: 350, top: 25, imageArea: area, reveal: normalizeShareReveal(patch) };
      const before = await approved.coverShareArtwork(bytes, artwork, 360, 450, veil);
      const current = await coverShareArtwork(bytes, artwork, 360, 450, veil, true);
      assert.deepEqual(await sharp(current).extract(area).removeAlpha().raw().toBuffer(),
        await sharp(before).extract(area).removeAlpha().raw().toBuffer(), 'Existing framing is pixel-exact.');
      return rgb(decode(await paintShareArtwork(bytes, artwork, 360, 450, 'light', veil, 'classic')));
    };
    const normal = await render({});
    for (const patch of [{ imageOffsetX: 20 }, { imageOffsetY: -20 }, { imageScale: 0.75 }, { imageScale: 1.8 }]) {
      assert.notDeepEqual(await render(patch), normal, 'The same stored controls still move/scale the visible portrait.');
    }
  }
});

test('Approved 8070e5f Materico rasters and Saint Classic remain byte-identical in Post/Story and light/dark', async () => {
  for (const height of [450, 640]) for (const theme of ['light', 'dark'] as const) {
    for (const variant of SHARE_TEAR_VARIANTS) {
      const veil = { readingRight: 210, footerTop: height - 80, top: 25, date: '2026-10-08',
        imageArea: { left: 225, top: 0, width: 135, height: variant === 'vertical-full' ? height : height - 80 },
        returnWidth: 150, reveal: normalizeShareReveal({ mode: 'manual', variant, imageOffsetX: 12, imageScale: 1.15 }) };
      assert.equal(await paintShareArtwork(opaque, artwork, 360, height, theme, veil, 'material'),
        await approved.paintShareArtwork(opaque, artwork, 360, height, theme, veil, 'material'));
    }
    const saint = { readingRight: 210, footerTop: height - 80, top: 25,
      title: { left: 28, top: 36, width: 245, height: 92 } };
    for (const style of ['classic', 'material'] as const) {
      assert.equal(await paintShareArtwork(opaque, artwork, 360, height, theme, saint, style),
        await approved.paintShareArtwork(opaque, artwork, 360, height, theme, saint, style));
    }
  }
});
