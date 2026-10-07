import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement as h } from 'react';
import satori from 'satori';
import sharp from 'sharp';
import { SaintShareName } from '../components/share/SaintShareDocument.ts';
import { loadShareAssets } from '../lib/share/assets.server.ts';
import { getShareFrame } from '../lib/share/renderer.server.ts';
import { paperTearBoundary } from '../lib/share/paper-reveal.server.ts';
import { normalizeShareReveal, SHARE_TEAR_VARIANTS } from '../lib/share/reveal.ts';
import { fitSaintShareTitle, SAINT_TITLE_PAPER_GAP } from '../lib/share/saint-render.server.ts';
import { SAINT_TYPE } from '../lib/share/saint.ts';
import type { SaintSharePayload } from '../lib/share/types.ts';

const base: SaintSharePayload = { type: 'saint', date: '2026-10-07',
  url: 'https://dayatlas.vercel.app/7-ottobre-2026/santo', seal: 'editorial',
  saints: [{ name: 'Santa Faustina Kowalska', role: 'Vergine', years: '1905–1938', biography: 'Biografia completa.' }] };

test('Paper-aware fitting keeps actual Jane Austen ink clear of every silhouette in Post/Story and both themes', async () => {
  const assets = await loadShareAssets();
  for (const format of ['post', 'story'] as const) for (const variant of SHARE_TEAR_VARIANTS) {
    const canvas = getShareFrame({ format, theme: 'light' });
    const readingWidth = Math.round(canvas.contentWidth * 0.6);
    const reveal = normalizeShareReveal({ mode: 'manual', variant });
    const veil = { readingRight: canvas.inset + readingWidth + 16, top: canvas.safeArea.top,
      footerTop: canvas.height - 320, date: base.date, reveal };
    const paper = { ...canvas, left: canvas.inset, top: canvas.safeArea.top + 31 + 10,
      topRange: 6, veils: [veil, { ...veil, footerTop: veil.footerTop + 4 }] };
    for (const name of ['Santa Faustina Kowalska', 'Trasfigurazione del Signore', 'Beata Vergine Maria del Rosario']) {
      const payload = { ...base, shareReveal: reveal, saints: [{ ...base.saints[0], name }] };
      const light = await fitSaintShareTitle(payload, { format, theme: 'light' }, readingWidth, canvas.contentWidth, assets, paper);
      const dark = await fitSaintShareTitle(payload, { format, theme: 'dark' }, readingWidth, canvas.contentWidth, assets, paper);
      assert.deepEqual(dark, light, 'Theme cannot change the paper geometry or fitting.');
      assert.deepEqual(await fitSaintShareTitle(JSON.parse(JSON.stringify(payload)), { format, theme: 'light' },
        readingWidth, canvas.contentWidth, assets, paper), light, 'The same date/config produces the same measured title.');
      assert.ok(light.lines === 2 || light.lines === 3, 'Long names keep generous lettering on two or three lines.');
      assert.equal(light.text?.replace(/\s+/gu, ' '), name, 'Every original word survives the selected breaks.');
      assert.equal(light.lineHeight, 1.12);
      assert.ok(light.size >= SAINT_TYPE.name[format] - 12);
      const top = paper.top + paper.topRange;
      for (let y = Math.floor(top); y <= Math.ceil(top + light.height); y++) {
        assert.ok(paper.left + light.width <= paperTearBoundary(y + 0.5, canvas.width, canvas.height, veil) - SAINT_TITLE_PAPER_GAP,
          `${format}/${variant}/${name}: the complete measured title band stays inside paper.`);
      }
      const svg = await satori(h('div', { style: { display: 'flex', width: canvas.width, height: canvas.height } },
        h('div', { style: { display: 'flex', position: 'absolute', left: paper.left, top } },
          SaintShareName(payload, readingWidth, { format, theme: 'light' }, light))), {
        width: canvas.width, height: canvas.height, fonts: assets.fonts,
      });
      const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let inkRows = 0, clearance = Infinity;
      for (let y = 0; y < info.height; y++) {
        let lastInk = -1;
        for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 4 + 3] > 24) lastInk = x;
        if (lastInk >= 0) {
          inkRows++;
          clearance = Math.min(clearance, paperTearBoundary(y + 0.5, canvas.width, canvas.height, veil) - lastInk - 1);
        }
      }
      assert.ok(inkRows > 40, 'The check uses the actual outlined glyphs, including swashes.');
      assert.ok(clearance >= 24, `${format}/${variant}/${name}: actual ink keeps the 24px gap from the beige edge (${clearance}px).`);
    }
    const medium = { ...base, saints: [{ ...base.saints[0], name: 'San Bruno' }] };
    const title = await fitSaintShareTitle(medium, { format, theme: 'light' }, readingWidth, canvas.contentWidth, assets, paper);
    assert.equal(title.lines, 1);
    assert.equal(title.size, SAINT_TYPE.name[format], 'A medium name keeps its nominal size.');
    assert.equal(title.lineHeight, 1.4);
  }
});

test('Rosario uses three large balanced lines on vertical-full and prefers two nominal lines when the paper is wider', async () => {
  const assets = await loadShareAssets();
  const payload = { ...base, saints: [{ ...base.saints[0], name: 'Beata Vergine Maria del Rosario' }] };
  for (const format of ['post', 'story'] as const) {
    const canvas = getShareFrame({ format, theme: 'light' });
    for (const variant of ['vertical-full', 'narrow-reveal'] as const) {
      const paper = { ...canvas, left: 84, top: canvas.safeArea.top + 41, topRange: 6,
        veils: [{ readingRight: 647, top: canvas.safeArea.top, footerTop: canvas.height - 320, date: base.date,
          reveal: normalizeShareReveal({ mode: 'manual', variant }) }] };
      const title = await fitSaintShareTitle(payload, { format, theme: 'light' }, 547, canvas.contentWidth, assets, paper);
      if (variant === 'vertical-full') {
        assert.equal(title.lines, 3);
        assert.equal(title.text, 'Beata Vergine\nMaria\ndel Rosario', 'Keep the preposition with Rosario while maximizing the font.');
        assert.equal(title.size, format === 'post' ? 74 : 78);
      } else {
        assert.equal(title.lines, 2, 'Two lines remain preferred whenever their lettering stays generous.');
        assert.equal(title.size, SAINT_TYPE.name[format]);
      }
    }
  }
});

test('A valid unusually long name cannot cause a title-length error or lose any words', async () => {
  const assets = await loadShareAssets(), options = { format: 'post', theme: 'light' } as const;
  const canvas = getShareFrame(options);
  const payload = { ...base, saints: [{ ...base.saints[0], name: 'Nome molto lungo '.repeat(50) }] };
  const paper = { ...canvas, left: 84, top: 123, topRange: 6,
    veils: [{ readingRight: 647, top: 76, footerTop: 1030, date: base.date }] };
  const title = await fitSaintShareTitle(payload, options, 547, canvas.contentWidth, assets, paper);
  assert.equal(title.lines, 3);
  assert.ok(title.size > 0);
  assert.equal(title.text?.replace(/\s+/gu, ' ').trim(), payload.saints[0].name.trim());
  const unbroken = { ...base, saints: [{ ...base.saints[0], name: 'W'.repeat(1000) }] };
  const single = await fitSaintShareTitle(unbroken, options, 547, canvas.contentWidth, assets, paper);
  assert.ok(single.size > 0);
  assert.equal(single.text, unbroken.saints[0].name, 'Even the largest accepted unbroken name is retained completely.');
});
