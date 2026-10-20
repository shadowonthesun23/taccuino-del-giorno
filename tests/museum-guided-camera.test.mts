import assert from 'node:assert/strict';
import test from 'node:test';
import { getMuseumGuidedObservationPose, getMuseumMobileObservationPose, getMuseumObservationWallBounds } from '../lib/museum-guided-camera.ts';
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

test('mobile room camera keeps different artwork focuses above the card without exposing room edges', () => {
  for (const detail of Object.values(MUSEUM_GUIDED_OBSERVATIONS)) {
    for (const [width, height] of [[390, 844], [375, 667], [844, 390]]) {
      const ratio = detail.referenceImage.width / detail.referenceImage.height;
      const imageHeight = Math.min(height * 0.4, (width - 76) / ratio);
      const image = { x: (width - imageHeight * ratio) / 2, y: height * (height < 500 ? 0.08 : 0.25), width: imageHeight * ratio, height: imageHeight };
      for (const expanded of [false, true]) {
        const cardHeight = height < 500
          ? Math.min(height * (expanded ? 0.60 : 0.38), height - 156)
          : expanded ? Math.min(height * 0.74, height - 214) : Math.max(226, Math.min(312, height * 0.37));
        const viewport = { x: 0, y: 20, width, height: height - cardHeight - 20 };
        const pose = getMuseumMobileObservationPose({ width, height, image, viewport, focus: detail.focus });
        assert.ok(pose, `${detail.artworkId} ${width}x${height} expanded=${expanded}`);
        assert.ok(pose.scale >= 1.25 && pose.scale <= 5);
        assert.ok(pose.x <= 0 && pose.x >= width * (1 - pose.scale));
        assert.ok(pose.y <= 0 && pose.y >= height * (1 - pose.scale));
        const focusX = pose.x + (image.x + detail.focus.focusX * image.width) * pose.scale;
        const focusY = pose.y + (image.y + detail.focus.focusY * image.height) * pose.scale;
        const margin = Math.min(16, viewport.width * 0.04, viewport.height * 0.06);
        const radiusX = Math.min(detail.focus.radiusX * image.width * pose.scale, (viewport.width - margin * 2) * 0.45);
        const radiusY = Math.min(detail.focus.radiusY * image.height * pose.scale, (viewport.height - margin * 2) * 0.45);
        assert.ok(focusX - radiusX >= viewport.x - 0.001 && focusX + radiusX <= viewport.x + viewport.width + 0.001);
        assert.ok(focusY - radiusY >= viewport.y - 0.001 && focusY + radiusY <= viewport.y + viewport.height + 0.001);
        const renderedCamera = { x: pose.x, y: pose.y, width: width * pose.scale, height: height * pose.scale };
        const renderedImage = { x: image.x * pose.scale + pose.x, y: image.y * pose.scale + pose.y, width: image.width * pose.scale, height: image.height * pose.scale };
        const recovered = getMuseumObservationWallBounds(renderedImage, renderedCamera, width)!;
        for (const key of ['x', 'y', 'width', 'height'] as const) near(recovered[key], image[key]);
        const recoveredPose = getMuseumMobileObservationPose({ width, height, image: recovered, viewport, focus: detail.focus })!;
        for (const key of ['x', 'y', 'scale'] as const) near(recoveredPose[key], pose[key]);
      }
    }
  }
});

test('mobile framing rejects invalid viewports and focus coordinates', () => {
  const detail = MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'];
  const input = {
    width: 390, height: 844,
    image: { x: 38, y: 260, width: 314, height: 171 },
    viewport: { x: 0, y: 20, width: 390, height: 512 },
    focus: detail.focus,
  };
  assert.equal(getMuseumMobileObservationPose({ ...input, width: 0 }), null);
  assert.equal(getMuseumMobileObservationPose({ ...input, image: { ...input.image, height: Infinity } }), null);
  assert.equal(getMuseumMobileObservationPose({ ...input, viewport: { ...input.viewport, height: 844 } }), null);
  assert.equal(getMuseumMobileObservationPose({ ...input, focus: { ...detail.focus, radiusY: 0.51 } }), null);
});

test('a broad detail near the resting landscape edge still moves the room camera to its focal point', () => {
  const input = { width: 844, height: 390, image: { x: 240, y: -30, width: 363, height: 234 },
    viewport: { x: 0, y: 0, width: 844, height: 156 },
    focus: { focusX: 0.47, focusY: 0.48, radiusX: 0.15, radiusY: 0.34 } };
  const pose = getMuseumMobileObservationPose(input)!;
  assert.ok(pose);
  near((input.image.x + input.image.width * input.focus.focusX) * pose.scale + pose.x, 422);
  near((input.image.y + input.image.height * input.focus.focusY) * pose.scale + pose.y, 78);
  assert.ok(pose.y <= 0 && pose.y >= input.height * (1 - pose.scale));
});

test('page width and location participate in the framing calculation', () => {
  const wide = assertComposition(base);
  const shifted = assertComposition({ ...base, panel: { ...base.panel, x: 985, width: 380 } });
  assert.ok(shifted.focusX < wide.focusX);
  assert.notDeepEqual(shifted.pose, wide.pose);
});

test('all three measured image formats retain the iris in the free area across desktop sizes', () => {
  const viewports = [[1100, 600], [1100, 650], [1280, 720], [1440, 900], [1728, 1117], [1920, 844], [1920, 1080], [2560, 1440]];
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

test('Klimt details expand the vertical viewing area only when the ordinary corridor is too short', () => {
  const details = [
    { focusX: 0.47, focusY: 0.45, radiusX: 0.23, radiusY: 0.32 },
    { focusX: 0.58, focusY: 0.83, radiusX: 0.21, radiusY: 0.15 },
  ];
  for (const [width, height] of [[1366, 768], [1512, 982], [1920, 844], [1920, 1080]]) {
    const rail = Math.min(36, Math.max(20, width * 0.026));
    const imageSize = Math.min(height * 0.82 - 230, width * 0.68 - rail * 2);
    const image = { x: (width - imageSize) / 2, y: height * 0.41 + 19 - imageSize / 2, width: imageSize, height: imageSize };
    const panelWidth = Math.min(380, Math.max(340, width * 0.255));
    const panelHeight = Math.min(560, height - 128);
    const panel = { x: width - panelWidth, y: (height - panelHeight) / 2, width: panelWidth, height: panelHeight };

    for (const [index, focus] of details.entries()) {
      const pose = getMuseumGuidedObservationPose({ width, height, image, focus, panel });
      assert.ok(pose, `Klimt detail ${index + 1} remains available at ${width}×${height}`);
      assert.ok(pose.scale >= 1.2 && pose.scale <= 3.2);
      if (index === 0 && width === 1366) near(pose.scale, 1.2789389258555135);
      if (index === 0 && width >= 1512) assert.ok(pose.scale > 1.2, 'the expanded area yields a valid measured approach');
      const focusX = (image.x + image.width * focus.focusX) * pose.scale + pose.x;
      const focusY = (image.y + image.height * focus.focusY) * pose.scale + pose.y;
      const radiusX = image.width * focus.radiusX * pose.scale;
      const radiusY = image.height * focus.radiusY * pose.scale;
      assert.ok(focusX - radiusX >= 24 - 0.001, 'the complete curator focus clears the left room edge');
      assert.ok(focusX + radiusX < panel.x - 20, 'the detail remains clear of the readable paper panel');
      assert.ok(focusY - radiusY >= 24 - 0.001, 'the complete curator focus clears the upper room edge');
      assert.ok(focusY + radiusY <= height - 24 + 0.001, 'the complete curator focus clears the lower room edge');
    }
  }
});

test('horizontal and vertical paintings retain guided poses at the reported desktop sizes', () => {
  const details = [
    MUSEUM_GUIDED_OBSERVATIONS['chase-gathering-autumn-flowers'],
    MUSEUM_GUIDED_OBSERVATIONS['arcimboldo-lautomne-autumn'],
  ];
  for (const [width, height] of [[1366, 768], [1512, 982], [1920, 844], [1920, 1080]]) {
    for (const detail of details) {
      const ratio = detail.referenceImage.width / detail.referenceImage.height;
      const rail = Math.min(36, Math.max(20, width * 0.026));
      const imageHeight = Math.min(height * 0.82 - 230, (width * 0.68 - rail * 2) / ratio);
      const imageWidth = imageHeight * ratio;
      const panelWidth = Math.min(380, Math.max(340, width * 0.255));
      const panelHeight = Math.min(560, height - 128);
      const pose = getMuseumGuidedObservationPose({ width, height,
        image: { x: (width - imageWidth) / 2, y: height * 0.41 + 19 - imageHeight / 2, width: imageWidth, height: imageHeight },
        focus: detail.focus,
        panel: { x: width - panelWidth, y: (height - panelHeight) / 2, width: panelWidth, height: panelHeight },
      });
      assert.ok(pose, `${detail.artworkId} remains measurable at ${width}×${height}`);
      assert.ok(pose.scale >= 1.2 && pose.scale <= 3.2);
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
