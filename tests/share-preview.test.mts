import assert from 'node:assert/strict';
import test from 'node:test';
import { isSharePreviewEnabled } from '../lib/share/dev-fixture.ts';
import { getSharePreviewHref, getSharePreviewSelection, SHARE_PREVIEW_CONTENTS, type SharePreviewSelection } from '../lib/share/dev-preview.ts';
import { DEFAULT_QUOTE_COMPOSITION, QUOTE_COMPOSITIONS } from '../lib/share/quote.ts';

test('Dev preview defaults to one Poem Post Light and Quote composition Editoriale', () => {
  assert.deepEqual(getSharePreviewSelection({}), {
    content: 'poem', composition: 'editorial', format: 'post', theme: 'light', fixture: 'diderot',
  });
  assert.equal(getSharePreviewSelection({ content: 'quote' }).composition, DEFAULT_QUOTE_COMPOSITION);
  assert.equal(DEFAULT_QUOTE_COMPOSITION, 'editorial');
});

test('Every supported preview content, composition, format, theme and saved fixture survives navigation', () => {
  for (const content of ['poem', 'bible', 'quote'] as const)
    for (const composition of ['editorial', 'signature'] as const)
      for (const format of ['post', 'story'] as const)
        for (const theme of ['light', 'dark'] as const)
          for (const fixture of ['diderot', 'lem'] as const) {
            const state: SharePreviewSelection = { content, composition, format, theme, fixture };
            const url = new URL(getSharePreviewHref(state, {}), 'https://example.test');
            assert.equal(url.pathname, '/dev/share');
            assert.deepEqual(getSharePreviewSelection(Object.fromEntries(url.searchParams)), state);
          }
});

test('Changing one preview control retains the image theme, composition, format and fixture selections', () => {
  const initial = getSharePreviewSelection({ content: 'quote', composition: 'signature', format: 'story', theme: 'dark', fixture: 'lem' });
  const href = getSharePreviewHref(initial, { content: 'bible' });
  const next = getSharePreviewSelection(Object.fromEntries(new URL(href, 'https://example.test').searchParams));
  assert.deepEqual(next, { ...initial, content: 'bible' });
  assert.equal(getSharePreviewHref(next, { content: 'quote' }), getSharePreviewHref(initial, {}));
});

test('Unknown and ambiguous preview query values safely use supported defaults', () => {
  assert.deepEqual(getSharePreviewSelection({
    content: 'author', composition: 'classic', format: 'square', theme: 'system', fixture: 'invented',
  }), getSharePreviewSelection({}));
  assert.deepEqual(getSharePreviewSelection({
    content: ['quote', 'bible'], composition: ['signature', 'editorial'], format: ['post', 'story'],
    theme: ['dark', 'light'], fixture: ['lem', 'diderot'],
  }), getSharePreviewSelection({}));
  assert.deepEqual(getSharePreviewSelection({ content: '__proto__', composition: '__proto__' }), getSharePreviewSelection({}));
});

test('Preview exposes the approved human labels Editoriale and Firma without technical alignment names', () => {
  assert.deepEqual(Object.values(SHARE_PREVIEW_CONTENTS), ['Poesia', 'Bibbia', 'Citazione', 'Parola']);
  assert.deepEqual(Object.keys(QUOTE_COMPOSITIONS), ['editorial', 'signature']);
  assert.deepEqual(Object.values(QUOTE_COMPOSITIONS).map(composition => composition.label), ['Editoriale', 'Firma']);
});

test('Share preview remains development-only and is disabled in production', () => {
  const previous = process.env.NODE_ENV;
  try {
    Reflect.set(process.env, 'NODE_ENV', 'production');
    assert.equal(isSharePreviewEnabled(), false);
    Reflect.set(process.env, 'NODE_ENV', 'development');
    assert.equal(isSharePreviewEnabled(), true);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
    else Reflect.set(process.env, 'NODE_ENV', previous);
  }
});
