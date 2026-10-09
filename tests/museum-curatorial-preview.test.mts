import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areCuratorialPreviewEllipsesCoincident,
  editCuratorialPreviewEllipse,
  geometryForCuratorialIrisEdit,
  getCuratorialMuseumPreviewComposition,
  getCuratorialPreviewEllipseSize,
  getCuratorialPreviewIrisRadii,
  getCuratorialPreviewMaxWidth,
  getNormalizedPreviewPoint,
} from '../lib/museum-curatorial-preview.ts';
import { getMuseumGuidedObservationPose } from '../lib/museum-guided-camera.ts';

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

test('legacy details without irisRadii report exact camera/iris overlap, including after a manual iris edit', () => {
  const legacy = { focus: { focusX: 0.46, focusY: 0.51, radiusX: 0.18, radiusY: 0.13 } };
  assert.equal(areCuratorialPreviewEllipsesCoincident(legacy), true);

  const edited = geometryForCuratorialIrisEdit(legacy, {
    focusX: 0.52,
    focusY: 0.48,
    radiusX: 0.11,
    radiusY: 0.09,
  });
  assert.equal(areCuratorialPreviewEllipsesCoincident(edited), true);
  assert.deepEqual(edited.focus, { focusX: 0.52, focusY: 0.48, radiusX: 0.11, radiusY: 0.09 });
});

test('camera and iris remain distinguishable when saved camera radii preserve a wider zoom area', () => {
  const detail = {
    focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.24, radiusY: 0.2 },
    irisRadii: { radiusX: 0.12, radiusY: 0.1 },
  };
  assert.equal(areCuratorialPreviewEllipsesCoincident(detail), false);
  const edited = geometryForCuratorialIrisEdit(detail, { ...detail.focus, radiusX: 0.15, radiusY: 0.08 });
  assert.equal(areCuratorialPreviewEllipsesCoincident(edited), false);
  assert.equal(edited.focus.radiusX, 0.3);
  assert.equal(edited.focus.radiusY, 0.16);
});

test('drawing, moving and all eight handles stay normalized on portrait and landscape paintings', () => {
  const original = { focusX: 0.52, focusY: 0.46, radiusX: 0.12, radiusY: 0.09 };
  const before = structuredClone(original);
  const start = { focusX: 0.52, focusY: 0.46 };
  const drawn = editCuratorialPreviewEllipse(original, { kind: 'draw' }, { focusX: 0.18, focusY: 0.22 }, { focusX: 0.58, focusY: 0.62 });
  assert.ok(Math.abs(drawn.focusX - 0.38) < 1e-12);
  assert.ok(Math.abs(drawn.focusY - 0.42) < 1e-12);
  assert.ok(Math.abs(drawn.radiusX - 0.2) < 1e-12);
  assert.ok(Math.abs(drawn.radiusY - 0.2) < 1e-12);

  const moved = editCuratorialPreviewEllipse(original, { kind: 'move' }, start, { focusX: 1, focusY: 1 });
  assert.equal(moved.focusX, 1 - original.radiusX);
  assert.equal(moved.focusY, 1 - original.radiusY);
  for (const handle of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const) {
    const resized = editCuratorialPreviewEllipse(original, { kind: 'resize', handle }, start, { focusX: 0.57, focusY: 0.51 });
    assert.ok(resized.focusX - resized.radiusX >= 0 && resized.focusX + resized.radiusX <= 1);
    assert.ok(resized.focusY - resized.radiusY >= 0 && resized.focusY + resized.radiusY <= 1);
    assert.equal(resized.radiusX === original.radiusX, !handle.includes('e') && !handle.includes('w'));
    assert.equal(resized.radiusY === original.radiusY, !handle.includes('n') && !handle.includes('s'));
  }
  assert.deepEqual(original, before);
});

test('resizing one axis preserves the other and camera radii retain their margin around the iris', () => {
  const detail = { focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.24, radiusY: 0.18 }, irisRadii: { radiusX: 0.12, radiusY: 0.09 } };
  const ellipse = { ...detail.focus, ...detail.irisRadii };
  const result = editCuratorialPreviewEllipse(ellipse, { kind: 'resize', handle: 'e' }, { focusX: 0.62, focusY: 0.5 }, { focusX: 0.68, focusY: 0.5 });
  assert.equal(result.radiusY, ellipse.radiusY);
  assert.equal(result.focusY, ellipse.focusY);
  const geometry = geometryForCuratorialIrisEdit(detail, result);
  assert.ok(Math.abs(geometry.focus.radiusX - geometry.irisRadii!.radiusX * 2) < 1e-12);
  assert.equal(geometry.focus.radiusY, detail.focus.radiusY);
  assert.equal(geometry.focus.focusX, result.focusX);
  assert.deepEqual(detail, { focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.24, radiusY: 0.18 }, irisRadii: { radiusX: 0.12, radiusY: 0.09 } });
});

test('edge edits constrain the iris while the camera radius remains at least as large', () => {
  const detail = { focus: { focusX: 0.5, focusY: 0.5, radiusX: 0.22, radiusY: 0.2 }, irisRadii: { radiusX: 0.11, radiusY: 0.1 } };
  const moved = editCuratorialPreviewEllipse({ ...detail.focus, ...detail.irisRadii }, { kind: 'move' }, { focusX: 0.5, focusY: 0.5 }, { focusX: 0, focusY: 1 });
  const next = geometryForCuratorialIrisEdit(detail, moved);
  assert.equal(next.focus.focusX, moved.radiusX);
  assert.equal(next.focus.focusY, 1 - moved.radiusY);
  assert.ok(next.focus.radiusX >= next.irisRadii!.radiusX);
  assert.ok(next.focus.radiusY >= next.irisRadii!.radiusY);
  assert.ok(next.focus.focusX - next.focus.radiusX >= -1e-12);
  assert.ok(next.focus.focusY + next.focus.radiusY <= 1 + 1e-12);
});

test('temporary zoom and container width change only pixels, never normalized geometry', () => {
  const focus = { focusX: 0.352, focusY: 0.558, radiusX: 0.13, radiusY: 0.17 };
  for (const artwork of references) {
    for (const maxHeight of [520, 900]) {
      const maxWidth = getCuratorialPreviewMaxWidth(artwork.width, artwork.height, maxHeight);
      for (const viewportWidth of [320, 700]) {
        const renderedWidth = maxHeight === 900 ? maxWidth : Math.min(maxWidth, viewportWidth);
        const renderedHeight = renderedWidth * artwork.height / artwork.width;
        const bounds = { left: 41, top: 53, width: renderedWidth, height: renderedHeight };
        const point = getNormalizedPreviewPoint(bounds.left + focus.focusX * bounds.width, bounds.top + focus.focusY * bounds.height, bounds)!;
        assert.ok(Math.abs(point.focusX - focus.focusX) < 1e-12, artwork.id);
        assert.ok(Math.abs(point.focusY - focus.focusY) < 1e-12, artwork.id);
      }
    }
  }
});

test('Museum preview uses the guided camera pose for all four reference formats', () => {
  const focus = { focusX: 0.5, focusY: 0.5, radiusX: 0.12, radiusY: 0.12 };
  for (const artwork of references) {
    const preview = getCuratorialMuseumPreviewComposition(artwork.width, artwork.height, focus);
    assert.ok(preview, artwork.id);
    assert.deepEqual(preview.pose, getMuseumGuidedObservationPose({ width: preview.width, height: preview.height, image: preview.image, panel: preview.panel, focus }));
  }
});
