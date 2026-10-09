import assert from 'node:assert/strict';
import test from 'node:test';
import { getMuseumGuidedObservationPose, getMuseumObservationWallBounds } from '../lib/museum-guided-camera.ts';
import { MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';
import { RESTING_MUSEUM_CAMERA } from '../lib/museum-camera.ts';

const base = {
  width: 1440, height: 900,
  image: { x: 270, y: 140, width: 900, height: 490 },
  focus: MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'].focus,
  panel: { x: 1072, y: 220, width: 368, height: 460 },
};
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.000001, `${actual} ≈ ${expected}`);

function assertComposition(input: Parameters<typeof getMuseumGuidedObservationPose>[0]) {
  const before = structuredClone(input);
  const pose = getMuseumGuidedObservationPose(input);
  assert.ok(pose, `feasible composition ${input.width}×${input.height}`);
  assert.deepEqual(input, before, 'geometry and curator data remain untouched');
  assert.ok(pose.scale >= 1.2 && pose.scale <= 3.2);
  assert.ok(pose.x <= 0 && pose.x >= input.width * (1 - pose.scale));
  assert.ok(pose.y <= 0 && pose.y >= input.height * (1 - pose.scale));
  const focusX = (input.image.x + input.focus.focusX * input.image.width) * pose.scale + pose.x;
  const focusY = (input.image.y + input.focus.focusY * input.image.height) * pose.scale + pose.y;
  const radiusX = input.focus.radiusX * input.image.width * pose.scale;
  const radiusY = input.focus.radiusY * input.image.height * pose.scale;
  assert.ok(focusX - radiusX >= 24 - 0.000001);
  assert.ok(focusX + radiusX < input.panel.x - 23);
  assert.ok(focusY - radiusY >= 76 - 0.000001);
  assert.ok(focusY + radiusY <= input.height - 80 + 0.000001);
  return { pose, focusX, focusY };
}

test('guided approach places the particular in the free area, to the left of the page', () => {
  const { focusX } = assertComposition(base);
  near(focusX, base.panel.x / 2);
  assert.ok(focusX < base.width / 2 - 150);
  assert.deepEqual(getMuseumGuidedObservationPose(base), getMuseumGuidedObservationPose(base));
  assert.deepEqual(RESTING_MUSEUM_CAMERA, { scale: 1, x: 0, y: 0 });
});

test('page width and location participate in the framing calculation', () => {
  const wide = assertComposition(base);
  const shifted = assertComposition({ ...base, panel: { ...base.panel, x: 985, width: 380 } });
  assert.ok(shifted.focusX < wide.focusX);
  assert.notDeepEqual(shifted.pose, wide.pose);
});

test('all three measured image formats retain the iris in the free area across desktop sizes', () => {
  const viewports = [[1100, 600], [1100, 650], [1280, 720], [1440, 900], [1728, 1117], [1920, 1080], [2560, 1440]];
  for (const [width, height] of viewports) {
    for (const detail of Object.values(MUSEUM_GUIDED_OBSERVATIONS)) {
      const rail = Math.min(36, Math.max(20, width * 0.026));
      const ratio = detail.referenceImage.width / detail.referenceImage.height;
      const imageHeight = Math.min(height * 0.82 - 230, (width * 0.68 - rail * 2) / ratio);
      const imageWidth = imageHeight * ratio;
      const panelWidth = Math.min(380, Math.max(340, width * 0.255));
      const panelHeight = Math.min(480, height - 128);
      assertComposition({
        width, height,
        image: { x: (width - imageWidth) / 2, y: height * 0.41 + 19 - imageHeight / 2, width: imageWidth, height: imageHeight },
        focus: detail.focus,
        panel: { x: width - panelWidth, y: (height - panelHeight) / 2, width: panelWidth, height: panelHeight },
      });
    }
  }
});

test('rendered manual zoom, drag and entry transforms recover the same wall image', () => {
  for (const current of [{ scale: 1, x: 0, y: 0 }, { scale: 2.4, x: -700, y: -230 }, { scale: 1.6, x: -450, y: -110 }]) {
    for (const entryScale of [1, 1.008, 1.018]) {
      const scale = current.scale * entryScale;
      const camera = { x: current.x * entryScale + 5, y: current.y * entryScale + 8, width: base.width * scale, height: base.height * scale };
      const rendered = { x: camera.x + base.image.x * scale, y: camera.y + base.image.y * scale, width: base.image.width * scale, height: base.image.height * scale };
      const recovered = getMuseumObservationWallBounds(rendered, camera, base.width);
      assert.ok(recovered);
      for (const key of ['x', 'y', 'width', 'height'] as const) near(recovered[key], base.image[key]);
      const pose = getMuseumGuidedObservationPose({ ...base, image: recovered });
      const restingPose = getMuseumGuidedObservationPose(base)!;
      assert.ok(pose);
      for (const key of ['x', 'y', 'scale'] as const) near(pose[key], restingPose[key]);
    }
  }
});

test('narrow, short or obstructed compositions leave the ordinary museum available', () => {
  assert.equal(getMuseumGuidedObservationPose({ ...base, width: 1099 }), null);
  assert.equal(getMuseumGuidedObservationPose({ ...base, height: 599 }), null);
  assert.equal(getMuseumGuidedObservationPose({ ...base, panel: { x: 600, y: 120, width: 380, height: 460 } }), null);
  assert.equal(getMuseumGuidedObservationPose({ ...base, panel: { ...base.panel, y: -50 } }), null);
  assert.equal(getMuseumGuidedObservationPose({ ...base, panel: { ...base.panel, height: 950 } }), null);
  assert.equal(getMuseumGuidedObservationPose({ ...base, focus: { focusX: 0.99, focusY: 0.99, radiusX: 0.5, radiusY: 0.5 } }), null);
});

test('invalid measurements or normalized coordinates never produce broken transforms', () => {
  for (const invalid of [NaN, Infinity, -Infinity]) {
    assert.equal(getMuseumGuidedObservationPose({ ...base, image: { ...base.image, x: invalid } }), null);
    assert.equal(getMuseumGuidedObservationPose({ ...base, focus: { ...base.focus, focusX: invalid } }), null);
  }
  for (const invalid of [-0.01, 1.01]) {
    assert.equal(getMuseumGuidedObservationPose({ ...base, focus: { ...base.focus, focusX: invalid } }), null);
    assert.equal(getMuseumGuidedObservationPose({ ...base, focus: { ...base.focus, focusY: invalid } }), null);
  }
  assert.equal(getMuseumGuidedObservationPose({ ...base, focus: { ...base.focus, radiusX: 0 } }), null);
  assert.equal(getMuseumGuidedObservationPose({ ...base, image: { ...base.image, width: 0 } }), null);
  assert.equal(getMuseumObservationWallBounds(base.image, base.image, 0), null);
  assert.equal(getMuseumObservationWallBounds(base.image, { ...base.image, width: 0 }, 1440), null);
});

test('room limits either preserve the entire particular or decline the approach', () => {
  const positions = [0.06, 0.25, 0.5, 0.8, 0.96];
  for (const focusX of positions) {
    for (const focusY of positions) {
      const input = { ...base, focus: { focusX, focusY, radiusX: 0.09, radiusY: 0.12 } };
      if (getMuseumGuidedObservationPose(input)) assertComposition(input);
    }
  }
});
