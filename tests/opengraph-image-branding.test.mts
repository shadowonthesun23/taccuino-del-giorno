import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { t } from '../lib/translation.ts';

const locales = [
  ['IT', '../app/opengraph-image.tsx'],
  ['EN', '../app/en/opengraph-image.tsx'],
  ['FR', '../app/fr/opengraph-image.tsx'],
  ['DE', '../app/de/opengraph-image.tsx'],
  ['ES', '../app/es/opengraph-image.tsx'],
  ['PT', '../app/pt/opengraph-image.tsx'],
] as const;

test('all localized Open Graph routes share the official Day Atlas SVG renderer', async () => {
  const renderer = await readFile(new URL('../app/opengraph-image-shared.tsx', import.meta.url), 'utf8');
  const logo = await readFile(new URL('../public/brand/day-atlas-lockup-writers-blood.svg', import.meta.url), 'utf8');

  assert.match(renderer, /day-atlas-lockup-writers-blood\.svg/u);
  assert.match(renderer, /data:image\/svg\+xml;base64,/u);
  assert.match(renderer, /src=\{dayAtlasLogo\}/u);
  assert.match(renderer, /objectFit: 'contain'/u);
  assert.match(renderer, /getOpenGraphImageMetadata/u);
  assert.match(renderer, /createHash\('sha256'\)/u);
  assert.doesNotMatch(renderer, />\s*DAY ATLAS\s*</u);
  assert.match(logo, /viewBox="0 0 1539\.942 300\.208"/u);
  assert.match(logo, /fill="#963136"/u);

  for (const [locale, routePath] of locales) {
    const route = await readFile(new URL(routePath, import.meta.url), 'utf8');
    assert.match(route, new RegExp(`renderOpenGraphImage\\('${locale}'\\)`, 'u'));
    assert.match(route, new RegExp(`getOpenGraphImageMetadata\\('${locale}'\\)`, 'u'));
    assert.match(route, new RegExp(`t\\('dayTitle', '${locale}'\\)`, 'u'));
    assert.match(route, new RegExp(`t\\('dayHeroSubtitle', '${locale}'\\)`, 'u'));
    assert.match(route, /width: 1200/u);
    assert.match(route, /height: 630/u);
    assert.equal(route.includes("contentType = 'image/png'"), true);
    assert.ok(t('dayHeroSubtitle', locale));
  }
});
