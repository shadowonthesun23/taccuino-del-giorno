import assert from 'node:assert/strict';
import test from 'node:test';
import { cloneBaselineSceneDraft, initializeSceneObjectAnchors, updateSceneDraftWithPresetSeed } from '../lib/scene-draft-editor.ts';
import { resolveSceneObjectForViewport, type SceneObjectDraft, type SceneDraft } from '../lib/scene-draft.ts';
import { createStudioAutosave } from '../lib/studio-autosave.ts';
import { positionedSceneObject } from './fixtures/positioned-scene-object.ts';

test('real fixture uses closest desktop fallback including 1366 and 1439/1440', () => {
  const expected = ['1440x900', '1440x900', '1440x900', '1440x900', '1536x864', '1536x864', '1536x864', '1680x1050', '1920x1080', '1920x1080'] as const;
  const ids = ['1280x800', '1366x768', '1439x900', '1440x900', '1536x864', '1599x900', '1600x900', '1680x1050', '1919x1080', '1920x1080'];
  const before = JSON.stringify(positionedSceneObject);
  ids.forEach((id, index) => {
    const [width, height] = id.split('x').map(Number);
    const resolved = resolveSceneObjectForViewport(positionedSceneObject, { width, height });
    const preset = positionedSceneObject.presetOverrides[expected[index]]!;
    assert.equal(resolved.presetId, expected[index]);
    for (const key of ['offsetX', 'offsetY', 'scale', 'rotation'] as const) assert.equal(resolved.object[key], preset[key]);
  });
  assert.equal(JSON.stringify(positionedSceneObject), before);
});

test('visibility-only override permits fallback but remains authoritative', () => {
  const object = { ...positionedSceneObject, responsiveOverrides: { compactDesktop: { visible: false } } };
  const resolved = resolveSceneObjectForViewport(object, { width: 1366, height: 768 });
  assert.equal(resolved.presetId, '1440x900');
  assert.equal(resolved.object.offsetX, positionedSceneObject.presetOverrides['1440x900']!.offsetX);
  assert.equal(resolved.object.visible, false);
  for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }]) {
    const mobile = resolveSceneObjectForViewport({ ...object, responsiveOverrides: { mobile: { visible: false }, tablet: { visible: false } } }, viewport);
    assert.equal(mobile.presetId, undefined);
    assert.equal(mobile.object.visible, false);
  }
});

test('explicit responsive geometry wins unless a configured preset is exact', () => {
  for (const patch of [{ offsetX: 15 }, { offsetY: 16 }, { scale: 2 }, { rotation: 30 }]) {
    const object = { ...positionedSceneObject, responsiveOverrides: { desktop: patch } };
    const fallback = resolveSceneObjectForViewport(object, { width: 1450, height: 900 });
    assert.equal(fallback.presetId, undefined);
    for (const [key, value] of Object.entries(patch)) assert.equal(fallback.object[key as keyof typeof patch], value);
    assert.equal(resolveSceneObjectForViewport(object, { width: 1440, height: 900 }).object.offsetX, positionedSceneObject.presetOverrides['1440x900']!.offsetX);
  }
});

function visual(object: SceneObjectDraft, width: number, height: number) {
  const resolved = resolveSceneObjectForViewport(object, { width, height }).object;
  return {
    x: (resolved.anchorX === 'left' ? 0 : width - 180) + resolved.offsetX,
    y: (resolved.anchorY === 'top' ? 0 : height - 90) + resolved.offsetY,
    scale: resolved.scale, rotation: resolved.rotation,
  };
}
const geometry = { viewport: { width: 1920, height: 1080 }, centerX: 1500, centerY: 900, renderedWidth: 180, renderedHeight: 90, scale: 1 };

test('new object anchors stabilize before Base and multiple presets are edited', () => {
  const initial = { ...positionedSceneObject, anchorX: 'left' as const, anchorY: 'top' as const, offsetX: 1410, offsetY: 855, presetOverrides: {}, responsiveOverrides: {} };
  const draft = { ...cloneBaselineSceneDraft(), objects: [initial] };
  const anchored = initializeSceneObjectAnchors(draft, initial.id, geometry, { mode: 'base' }, new Set([initial.id]));
  const object = anchored.draft.objects[0];
  assert.equal(object.anchorX, 'right');
  assert.equal(object.anchorY, 'bottom');
  assert.deepEqual(visual(object, 1920, 1080), visual(initial, 1920, 1080));
  const withA = updateSceneDraftWithPresetSeed(anchored.draft, initial.id, { offsetX: -40, offsetY: -60 }, '1680x1050');
  const withB = updateSceneDraftWithPresetSeed(withA, initial.id, { offsetX: -80, offsetY: -90 }, '1920x1080');
  const again = initializeSceneObjectAnchors(withB, initial.id, { ...geometry, centerX: 10, centerY: 10 }, { mode: 'preset', presetId: '1920x1080' }, new Set([initial.id]));
  assert.strictEqual(again.draft, withB);
  assert.equal(again.draft.objects[0].anchorX, 'right');
  assert.equal(again.draft.objects[0].anchorY, 'bottom');
});

test('late initialization never rebases Base or existing left/top presets', () => {
  const object = { ...positionedSceneObject, anchorX: 'left' as const, anchorY: 'top' as const };
  const draft = { ...cloneBaselineSceneDraft(), objects: [object] };
  const result = initializeSceneObjectAnchors(draft, object.id, geometry, { mode: 'preset', presetId: '1920x1080' }, new Set([object.id]));
  assert.strictEqual(result.draft, draft);
  // The requested right/bottom rebase is deliberately refused once profiles exist.
  for (const [width, height] of [[1680, 1050], [1920, 1080], [1366, 768]]) assert.deepEqual(visual(result.draft.objects[0], width, height), visual(object, width, height));
});

test('responsive geometry keeps its coordinate basis throughout its entire range', () => {
  const object = { ...positionedSceneObject, anchorX: 'left' as const, anchorY: 'top' as const, presetOverrides: {}, responsiveOverrides: { wide: { offsetX: 1300, offsetY: 700 } } };
  const draft = { ...cloneBaselineSceneDraft(), objects: [object] };
  const result = initializeSceneObjectAnchors(draft, object.id, geometry, { mode: 'override', breakpointId: 'wide' }, new Set([object.id]));
  assert.strictEqual(result.draft, draft);
  for (const [width, height] of [[1600, 800], [1920, 1080], [2560, 1440]]) assert.deepEqual(visual(result.draft.objects[0], width, height), visual(object, width, height));
});

function snapshot(x: number): SceneDraft {
  return { ...cloneBaselineSceneDraft(), objects: [{ ...positionedSceneObject, offsetX: x }] };
}
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('one PUT in flight: A → pending B → pending C sends only A then C', async () => {
  const sent: number[] = [], saved: number[] = [];
  const requests = [deferred(), deferred()];
  let dirty = true;
  let current = snapshot(1);
  const writer = createStudioAutosave(async scene => {
    const index = sent.length;
    sent.push(scene.objects[0].offsetX);
    await requests[index].promise;
  }, scene => { saved.push(scene.objects[0].offsetX); if (JSON.stringify(current) === JSON.stringify(scene)) dirty = false; }, () => assert.fail('unexpected error'));
  writer.enqueue(current);
  const completion = writer.flush();
  await Promise.resolve();
  current = snapshot(2); writer.enqueue(current);
  current = snapshot(3); writer.enqueue(current);
  assert.deepEqual(sent, [1]);
  assert.equal(writer.pending?.objects[0].offsetX, 3);
  requests[0].resolve();
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(sent, [1, 3]);
  assert.equal(dirty, true);
  requests[1].resolve();
  await completion;
  assert.equal(dirty, false);
  assert.deepEqual(saved, [1, 3]);
  assert.equal(writer.pending, null);
  await writer.flush();
  writer.enqueue(current); await writer.flush();
  assert.deepEqual(sent, [1, 3]);
});

test('PUT failure retains latest pending and dirty, without retry loop', async () => {
  const request = deferred();
  const sent: number[] = [];
  let dirty = true, errors = 0;
  const writer = createStudioAutosave(async scene => { sent.push(scene.objects[0].offsetX); if (sent.length === 1) await request.promise; }, () => { dirty = false; }, () => { errors++; });
  writer.enqueue(snapshot(1));
  const completion = writer.flush();
  await Promise.resolve();
  writer.enqueue(snapshot(2)); writer.enqueue(snapshot(3));
  request.reject(new Error('PUT failed'));
  await completion;
  assert.equal(dirty, true);
  assert.equal(errors, 1);
  assert.equal(writer.pending?.objects[0].offsetX, 3);
  assert.deepEqual(sent, [1]);
  await Promise.resolve();
  assert.deepEqual(sent, [1]);
  await writer.flush(); // explicit retry
  assert.deepEqual(sent, [1, 3]);
  assert.equal(dirty, false);
});

test('failure with no newer scene retains the failed snapshot', async () => {
  const writer = createStudioAutosave(async () => { throw new Error('offline'); }, () => assert.fail('not saved'), () => {});
  writer.enqueue(snapshot(1)); await writer.flush();
  assert.equal(writer.pending?.objects[0].offsetX, 1);
  assert.equal(writer.busy, false);
});

test('reverting to an earlier saved scene while a PUT runs still writes the revert', async () => {
  const request = deferred();
  const sent: number[] = [];
  const writer = createStudioAutosave(async scene => { sent.push(scene.objects[0].offsetX); if (sent.length === 2) await request.promise; }, () => {}, () => assert.fail('unexpected error'));
  writer.enqueue(snapshot(1)); await writer.flush();
  writer.enqueue(snapshot(2)); const completion = writer.flush();
  await Promise.resolve();
  writer.enqueue(snapshot(1));
  request.resolve(); await completion;
  assert.deepEqual(sent, [1, 2, 1]);
});

test('duplicate pending snapshot does not trigger a second identical PUT', async () => {
  const request = deferred();
  let sent = 0;
  const writer = createStudioAutosave(async () => { sent++; await request.promise; }, () => {}, () => assert.fail('unexpected error'));
  writer.enqueue(snapshot(1)); const completion = writer.flush();
  await Promise.resolve();
  writer.enqueue(snapshot(1));
  request.resolve(); await completion;
  assert.equal(sent, 1);
});
