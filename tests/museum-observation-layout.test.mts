import assert from 'node:assert/strict';
import test from 'node:test';
import { getMuseumGuidedObservationLayout, getMuseumObservationPanelPlacement } from '../lib/museum-observation-layout.ts';
import { getMuseumGuidedObservationPose } from '../lib/museum-guided-camera.ts';
import { MUSEUM_GUIDED_OBSERVATIONS } from '../lib/museum-guided-observation.ts';

const base = {
  width: 1440, height: 900,
  panel: { x: 1060, y: 210, width: 380, height: 480 },
  pose: { x: 0, y: 0, scale: 1 },
  labels: [{ x: 1100, y: 100, width: 164, height: 90 }, { x: 1100, y: 200, width: 164, height: 50 }],
};

test('real Courbet and Polenov details use a contained minimum approach when the preferred scale is too small', () => {
  // DOM measurements and published curator focuses from the local Museum,
  // 1512×982. Both returned null before the minimum-approach fallback.
  const width = 1512, height = 982;
  const samples = [
    { image: { x: 362.734375, y: 131.5, width: 787.53125, height: 575.234375 },
      focus: { focusX: .47, focusY: .79, radiusX: .31, radiusY: .165 } },
    { image: { x: 285.859375, y: 134, width: 940.28125, height: 575.234375 },
      focus: { focusX: .6, focusY: .38, radiusX: .25, radiusY: .2 } },
  ];
  for (const { image, focus } of samples) {
    const panel = { x: 1114, y: 216.5, width: 380, height: 549 };
    const labels = [
      { x: image.x + image.width + 55, y: 375.6796875, width: 164, height: 91.859375 },
      { x: image.x + image.width + 55, y: 477.609375, width: 164, height: 57.6875 },
    ];
    const trace: string[] = [];
    const layout = getMuseumGuidedObservationLayout({ width, height, image, focus, panel, labels, navigationHeight: 54,
      onDiagnostic: reason => trace.push(reason) });
    assert.ok(layout);
    assert.ok(trace.includes('camera-detail-scale'), 'the preferred-size attempt was rejected first');
    assert.equal(layout.pose.scale, 1.2);
    const { pose } = layout;
    const x = (image.x + image.width * focus.focusX) * pose.scale + pose.x;
    const y = (image.y + image.height * focus.focusY) * pose.scale + pose.y;
    const rx = image.width * focus.radiusX * pose.scale, ry = image.height * focus.radiusY * pose.scale;
    const panelX = layout.panelSide === 'left' ? 18 : panel.x;
    assert.ok(x - rx >= 24 && x + rx <= width - 24);
    assert.ok(y - ry >= 24 && y + ry <= height - 24);
    assert.ok(layout.panelSide === 'left' ? x - rx > panelX + panel.width : x + rx < panelX);
    assert.ok(layout.panelMaxHeight >= 320);
    assert.deepEqual(getMuseumObservationPanelPlacement({ width, height, panel: { ...panel, x: panelX }, labels, pose, navigationHeight: 54 }),
      { centerY: layout.panelCenterY, maxHeight: layout.panelMaxHeight });
  }
});

test('diagnostics distinguish a physically impossible focus from a blocked reading corridor', () => {
  const reasons: string[] = [];
  const onDiagnostic = (reason: string) => reasons.push(reason);
  assert.equal(getMuseumGuidedObservationLayout({ width: 1100, height: 600,
    image: { x: 1, y: 1, width: 1098, height: 598 }, focus: { focusX: .5, focusY: .5, radiusX: .5, radiusY: .5 },
    panel: { x: 782, y: 64, width: 300, height: 472 }, labels: [], onDiagnostic }), null);
  assert.ok(reasons.includes('camera-no-feasible-pose'));
  assert.equal(getMuseumObservationPanelPlacement({ ...base, labels: [{ x: 1100, y: 64, width: 164, height: 772 }], onDiagnostic }), null);
  assert.ok(reasons.includes('panel-no-readable-interval'));
});

test('upper wall plaques move the page down with a safety gap, without moving either plaque', () => {
  const before = structuredClone(base);
  const layout = getMuseumObservationPanelPlacement(base);
  assert.deepEqual(layout, { centerY: 250 + 18 + 240, maxHeight: 480 });
  assert.deepEqual(base, before);
});

test('lower plaques leave a free interval above them', () => {
  const layout = getMuseumObservationPanelPlacement({ ...base, labels: [{ x: 1100, y: 600, width: 164, height: 90 }] });
  assert.deepEqual(layout, { centerY: 600 - 18 - 240, maxHeight: 480 });
});

test('plaques outside the page column or naturally outside the viewport preserve the centred page', () => {
  for (const labels of [[{ x: 200, y: 400, width: 164, height: 90 }], [{ x: 1450, y: 200, width: 164, height: 90 }], [{ x: 1100, y: -100, width: 164, height: 90 }]]) {
    assert.deepEqual(getMuseumObservationPanelPlacement({ ...base, labels }), { centerY: 450, maxHeight: 480 });
  }
});

test('a plaque touching only the clipped outer page edge does not disable the guide', () => {
  const panel = { x: 806, y: 115, width: 340, height: 483 };
  const labels = [{ x: 1143, y: 200, width: 300, height: 100 }];
  assert.deepEqual(getMuseumObservationPanelPlacement({
    width: 1146, height: 714, panel, labels, pose: { x: 0, y: 0, scale: 1 },
  }), { centerY: 357, maxHeight: 483 });
});

test('a short desktop viewport nudges the focus only as needed to clear the physical Poussin plaques', () => {
  const width = 1440, height = 688;
  const image = { x: 491.7, y: 134, width: 456.6, height: 334.2 };
  const panel = { x: 1072.8, y: 115.1, width: 367.2, height: 457.7 };
  const focus = { focusX: 0.443, focusY: 0.754, radiusX: 0.14, radiusY: 0.19 };
  const labels = [
    { x: 1016.3, y: 255.1, width: 164, height: 91.9 },
    { x: 1016.3, y: 357.1, width: 164, height: 57.7 },
  ];
  const centeredPose = getMuseumGuidedObservationPose({ width, height, image, focus, panel });
  assert.ok(centeredPose);
  assert.equal(getMuseumObservationPanelPlacement({ width, height, panel, labels, pose: centeredPose }), null);

  const layout = getMuseumGuidedObservationLayout({ width, height, image, focus, panel, labels });
  assert.ok(layout, 'adaptive composition preserves a readable collision-free panel');
  assert.equal(layout.panelSide, 'right');
  assert.ok(layout.pose.x > centeredPose.x, 'the plaques move toward the clipped outer edge');
  assert.ok(layout.panelMaxHeight >= 320);
  assert.ok(layout.panelCenterY - layout.panelMaxHeight / 2 >= 64 - 0.001);
  assert.ok(layout.panelCenterY + layout.panelMaxHeight / 2 <= height - 64 + 0.001);
});

test('narrow desktop viewports move the panel to the open side instead of disabling guided observation', () => {
  const height = 688;
  const focus = { focusX: 0.443, focusY: 0.754, radiusX: 0.14, radiusY: 0.19 };
  for (const width of [1100, 1200, 1280]) {
    const image = { x: (width - 456.6) / 2, y: 134, width: 456.6, height: 334.2 };
    const panelWidth = Math.min(380, Math.max(300, width * 0.255));
    const panel = { x: width - panelWidth, y: 115.1, width: panelWidth, height: 457.7 };
    const deltaX = width - 1440;
    const labels = [
      { x: 1016.3 + deltaX, y: 255.1, width: 164, height: 91.9 },
      { x: 1016.3 + deltaX, y: 357.1, width: 164, height: 57.7 },
    ];
    const layout = getMuseumGuidedObservationLayout({ width, height, image, focus, panel, labels });
    assert.ok(layout, `guided observation remains available at ${width}×${height}`);
    assert.equal(layout.panelSide, 'left');
    assert.ok(layout.panelMaxHeight >= 320);
  }
});

test('the page uses its existing scroll when the free interval is shorter than the curator text', () => {
  const labels = [{ x: 1100, y: 200, width: 164, height: 190 }];
  assert.deepEqual(getMuseumObservationPanelPlacement({ ...base, labels }), { centerY: 622, maxHeight: 428 });
});

test('external navigation and reduced paper height share one collision-free envelope on both sides', () => {
  for (const side of ['right', 'left'] as const) {
    const panel = { ...base.panel, x: side === 'left' ? 0 : base.panel.x };
    const labels = [{ x: panel.x + 20, y: 200, width: 164, height: 190 }];
    const navigationHeight = 54;
    const layout = getMuseumObservationPanelPlacement({ ...base, panel, labels, navigationHeight });
    assert.ok(layout);
    assert.equal(layout.maxHeight, 428 - navigationHeight);
    const total = layout.maxHeight + navigationHeight;
    const top = layout.centerY - total / 2;
    assert.ok(top >= labels[0].y + labels[0].height + 18);
    assert.ok(layout.centerY + total / 2 <= base.height - 64);
  }
});

test('navigation reserves space at short desktops and does not reduce the minimum readable paper height', () => {
  const navigationHeight = 54;
  const panel = { x: 1060, y: 64, width: 380, height: 600 - 128 - navigationHeight };
  const layout = getMuseumObservationPanelPlacement({ ...base, height: 600, panel, labels: [], navigationHeight });
  assert.deepEqual(layout, { centerY: 300, maxHeight: panel.height });
  assert.equal(getMuseumObservationPanelPlacement({ ...base, panel, labels: [{ x: 1100, y: 64, width: 164, height: 430 }], navigationHeight }), null);
  assert.deepEqual(getMuseumObservationPanelPlacement({ ...base, navigationHeight: 0 }), getMuseumObservationPanelPlacement(base));
});

test('narrow desktop layout keeps external navigation with the page when it switches to the left rail', () => {
  const width = 1100, height = 688, navigationHeight = 54;
  const panel = { x: 800, y: 115.1, width: 300, height: 457.7 };
  const labels = [{ x: 676.3, y: 255.1, width: 164, height: 91.9 }, { x: 676.3, y: 357.1, width: 164, height: 57.7 }];
  const layout = getMuseumGuidedObservationLayout({ width, height,
    image: { x: (width - 456.6) / 2, y: 134, width: 456.6, height: 334.2 },
    focus: { focusX: 0.443, focusY: 0.754, radiusX: 0.14, radiusY: 0.19 }, panel, labels, navigationHeight });
  assert.ok(layout);
  assert.equal(layout.panelSide, 'left');
  const top = layout.panelCenterY - (layout.panelMaxHeight + navigationHeight) / 2;
  const bottom = top + layout.panelMaxHeight + navigationHeight;
  assert.ok(top >= 64 - 0.001 && bottom <= height - 64 + 0.001);
  for (const label of labels) {
    const x = label.x * layout.pose.scale + layout.pose.x;
    const y = label.y * layout.pose.scale + layout.pose.y;
    const right = x + label.width * layout.pose.scale;
    if (right > 18 && x < panel.width - 18) {
      assert.ok(bottom <= y - 18 + 0.001 || top >= y + label.height * layout.pose.scale + 18 - 0.001);
    }
  }
});

test('floating panels preserve their inset on either rail and keep navigation clear of plaques', () => {
  for (const width of [1100, 1280, 1440]) {
    const height = 688, inset = 18, navigationHeight = 54;
    const panelWidth = Math.min(380, Math.max(300, width * 0.255));
    const panel = { x: width - panelWidth - inset, y: 115.1, width: panelWidth, height: 457.7 };
    const labels = [{ x: 1016.3 + width - 1440, y: 255.1, width: 164, height: 91.9 },
      { x: 1016.3 + width - 1440, y: 357.1, width: 164, height: 57.7 }];
    const image = { x: (width - 456.6) / 2, y: 134, width: 456.6, height: 334.2 };
    const focus = { focusX: 0.443, focusY: 0.754, radiusX: 0.14, radiusY: 0.19 };
    const layout = getMuseumGuidedObservationLayout({ width, height, image, focus, panel, labels, navigationHeight });
    assert.ok(layout, `${width}px supports the detached panel`);
    const x = layout.panelSide === 'left' ? inset : panel.x;
    const expectedPose = getMuseumGuidedObservationPose({ width, height, image, focus, panel: { ...panel, x }, panelSide: layout.panelSide });
    if (layout.panelSide === 'left') assert.deepEqual(layout.pose, expectedPose, 'left fallback mirrors the actual inset');
    assert.ok(x >= inset - 0.001 && x + panel.width <= width - inset + 0.001);
    const top = layout.panelCenterY - (layout.panelMaxHeight + navigationHeight) / 2;
    const bottom = top + layout.panelMaxHeight + navigationHeight;
    assert.ok(top >= 64 - 0.001 && bottom <= height - 64 + 0.001);
    for (const label of labels) {
      const labelX = label.x * layout.pose.scale + layout.pose.x;
      const labelY = label.y * layout.pose.scale + layout.pose.y;
      if (labelX < x + panel.width - 18 && labelX + label.width * layout.pose.scale > x + 18) {
        assert.ok(bottom <= labelY - 18 + 0.001 || top >= labelY + label.height * layout.pose.scale + 18 - 0.001);
      }
    }
  }
});

test('placement uses final camera coordinates, independently of the resting label locations', () => {
  const pose = { scale: 2, x: -800, y: -300 };
  const labels = base.labels.map(rect => ({ x: (rect.x - pose.x) / pose.scale, y: (rect.y - pose.y) / pose.scale, width: rect.width / pose.scale, height: rect.height / pose.scale }));
  assert.deepEqual(getMuseumObservationPanelPlacement({ ...base, labels, pose }), getMuseumObservationPanelPlacement(base));
});

test('insufficient free height or invalid measurements decline guided activation', () => {
  assert.equal(getMuseumObservationPanelPlacement({ ...base, labels: [{ x: 1100, y: 350, width: 164, height: 200 }] }), null);
  assert.equal(getMuseumObservationPanelPlacement({ ...base, height: 600 }), null);
  assert.equal(getMuseumObservationPanelPlacement({ ...base, panel: { ...base.panel, height: 900 } }), null);
  assert.equal(getMuseumObservationPanelPlacement({ ...base, labels: [{ ...base.labels[0], y: NaN }] }), null);
});

test('three artwork formats either leave both plaques clear across desktop sizes or decline the guide', () => {
  for (const [width, height] of [[1100, 600], [1280, 720], [1440, 900], [1728, 1117], [1920, 1080], [2560, 1440]]) {
    for (const detail of Object.values(MUSEUM_GUIDED_OBSERVATIONS)) {
      const rail = Math.min(36, Math.max(20, width * 0.026));
      const ratio = detail.referenceImage.width / detail.referenceImage.height;
      const imageHeight = Math.min(height * 0.82 - 230, (width * 0.68 - rail * 2) / ratio);
      const imageWidth = imageHeight * ratio;
      const image = { x: (width - imageWidth) / 2, y: height * 0.41 + 19 - imageHeight / 2, width: imageWidth, height: imageHeight };
      const panelWidth = Math.min(380, Math.max(340, width * 0.255));
      const panelHeight = Math.min(560, height - 128);
      const panel = { x: width - panelWidth, y: (height - panelHeight) / 2, width: panelWidth, height: panelHeight };
      const pose = getMuseumGuidedObservationPose({ width, height, image, focus: detail.focus, panel });
      assert.ok(pose);
      const labelX = image.x + image.width + rail + Math.min(37, Math.max(21, width * 0.0264));
      const labels = [
        { x: labelX, y: image.y + image.height / 2 - 50, width: 164, height: 100 },
        { x: labelX, y: image.y + image.height / 2 + 60, width: 164, height: 57 },
      ];
      const placement = getMuseumObservationPanelPlacement({ width, height, panel, labels, pose });
      if (width >= 1440) assert.ok(placement, `typical desktop composition ${detail.artworkId} ${width}×${height}`);
      if (!placement) continue;
      const top = placement.centerY - placement.maxHeight / 2, bottom = top + placement.maxHeight;
      assert.ok(top >= 64 - 0.001 && bottom <= height - 64 + 0.001);
      for (const rect of labels) {
        const left = rect.x * pose.scale + pose.x, right = left + rect.width * pose.scale;
        if (left >= width || right <= panel.x - 18) continue;
        const labelTop = rect.y * pose.scale + pose.y, labelBottom = labelTop + rect.height * pose.scale;
        assert.ok(top >= labelBottom + 18 - 0.001 || bottom <= labelTop - 18 + 0.001, 'opaque page never covers a visible wall plaque');
      }
    }
  }
});
