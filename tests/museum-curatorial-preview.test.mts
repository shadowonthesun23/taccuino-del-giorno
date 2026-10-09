import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCuratorialPreviewEllipseSize,
  getCuratorialPreviewIrisRadii,
  getCuratorialPreviewMaxWidth,
  getNormalizedPreviewPoint,
} from '../lib/museum-curatorial-preview.ts';

const references = [
  { id: 'goya-vendimia-otono', width: 1682, height: 2400, orientation: 'portrait' },
  { id: 'arcimboldo-lautomne-autumn', width: 1959, height: 2400, orientation: 'portrait' },
  { id: 'church-autumn', width: 2000, height: 1239, orientation: 'landscape' },
  { id: 'monet-autumn-argenteuil', width: 1256, height: 986, orientation: 'landscape' },
] as const;

test('Goya, Arcimboldo, Church, and Monet previews preserve the image ratio at wide and narrow container sizes', () => {
  for (const artwork of references) {
    const maxWidth = getCuratorialPreviewMaxWidth(artwork.width, artwork.height);
    for (const containerWidth of [720, 240]) {
      const renderedWidth = Math.min(maxWidth, containerWidth);
      const renderedHeight = renderedWidth * artwork.height / artwork.width;
      assert.ok(renderedWidth <= containerWidth);
      assert.ok(renderedHeight <= 300);
      assert.ok(Math.abs(renderedWidth / renderedHeight - artwork.width / artwork.height) < 1e-12, artwork.id);
      assert.equal(artwork.height > artwork.width ? 'portrait' : 'landscape', artwork.orientation);
    }
  }
});

test('focus clicks map against the rendered image rectangle, excluding outer letterbox margins', () => {
  const bounds = { left: 180, top: 96, width: 210.25, height: 300 };
  assert.deepEqual(getNormalizedPreviewPoint(285.125, 246, bounds), { focusX: 0.5, focusY: 0.5 });
  assert.deepEqual(getNormalizedPreviewPoint(bounds.left, bounds.top, bounds), { focusX: 0, focusY: 0 });
  assert.deepEqual(getNormalizedPreviewPoint(bounds.left + bounds.width, bounds.top + bounds.height, bounds), { focusX: 1, focusY: 1 });
  assert.deepEqual(getNormalizedPreviewPoint(178, 94, bounds), { focusX: 0, focusY: 0 });
  assert.equal(getNormalizedPreviewPoint(1, 1, { ...bounds, width: 0 }), null);
});

test('focus ellipse and effective iris use separate normalized radii with the Museum fallback', () => {
  const detail = {
    focus: { focusX: 0.54, focusY: 0.43, radiusX: 0.2, radiusY: 0.3 },
    irisRadii: { radiusX: 0.12, radiusY: 0.18 },
  };
  assert.deepEqual(getCuratorialPreviewEllipseSize(detail.focus), { width: 40, height: 60 });
  assert.deepEqual(getCuratorialPreviewEllipseSize(getCuratorialPreviewIrisRadii(detail)), { width: 24, height: 36 });
  assert.deepEqual(getCuratorialPreviewIrisRadii({ focus: detail.focus }), detail.focus);
});
