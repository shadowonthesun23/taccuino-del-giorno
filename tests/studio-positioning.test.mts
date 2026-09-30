import assert from 'node:assert/strict';
import test from 'node:test';
import { applySceneObjectPatch, applySceneUserMutation, cloneBaselineSceneDraft, createSceneEditorPreviewDraft, resolveSceneDraftStrict, resolveSceneObjectForEditorPreset } from '../lib/scene-draft-editor.ts';
import { getSceneResponsiveBreakpoints, resolveSceneObjectForViewport, type SceneObjectDraft, type SceneViewport } from '../lib/scene-draft.ts';
import { resolveInitialStudioDraft, shouldAutosaveStudioDraft } from '../lib/scene-studio-safety.ts';
import { isSceneEditingTarget } from '../lib/studio-preview-protocol.ts';

const objectId = 'seasonal-fig';
function scene(object: Partial<SceneObjectDraft> = {}) {
  const draft = cloneBaselineSceneDraft();
  draft.objects = [{ ...draft.objects[2], ...object }];
  return draft;
}
function freezeDeep(value: object) {
  Object.freeze(value);
  for (const child of Object.values(value)) if (child && typeof child === 'object') freezeDeep(child);
}

test('isolated iframe drag and numeric input share dirty/autosave and survive remote hydration', () => {
  const initial = scene();
  const target = { mode: 'preset', presetId: '1920x1080' } as const;
  const patch = { offsetX: -220, offsetY: -130 };
  assert.equal(isSceneEditingTarget(target), true);
  const drag = applySceneUserMutation(initial, false, current => applySceneObjectPatch(current, objectId, patch, target));
  const input = applySceneUserMutation(initial, false, current => applySceneObjectPatch(current, objectId, patch, target));
  assert.equal(drag.dirty, true);
  assert.equal(drag.changed, true);
  assert.deepEqual(drag, input);
  assert.equal(shouldAutosaveStudioDraft(true, drag.dirty, false), true);
  // Round-trip the payload that the shared autosave sends; reopening prefers it.
  const savedRemote = JSON.parse(JSON.stringify(drag.draft));
  const reopened = resolveInitialStudioDraft(savedRemote, true, null, initial);
  assert.deepEqual(reopened.draft, drag.draft);
  assert.equal(reopened.draft?.objects[0].presetOverrides['1920x1080']?.offsetX, -220);
});

test('start and unchanged input do not materialize an override or mark dirty', () => {
  const initial = scene({ presetOverrides: { '1920x1080': { offsetX: -100 } } });
  const target = { mode: 'preset', presetId: '1680x1050' } as const;
  for (const patch of [{}, { offsetX: -100 }, { scale: 1 }]) {
    const result = applySceneUserMutation(initial, false, current => applySceneObjectPatch(current, objectId, patch, target));
    assert.strictEqual(result.draft, initial);
    assert.equal(result.dirty, false);
    assert.equal(shouldAutosaveStudioDraft(true, result.dirty, false), false);
  }
});

test('late patch retains its original target while selection is B', () => {
  const selectedTarget = { mode: 'preset', presetId: '1680x1050' } as const;
  const message = { editingTarget: { mode: 'preset', presetId: '1920x1080' }, patch: { offsetX: -90, offsetY: -80 } };
  const initial = scene({ presetOverrides: { '1680x1050': { offsetX: -30, offsetY: -20 } } });
  if (!isSceneEditingTarget(message.editingTarget)) throw new Error('valid target rejected');
  const target = message.editingTarget;
  const next = applySceneUserMutation(initial, false, current => applySceneObjectPatch(current, objectId, message.patch, target));
  assert.deepEqual(next.draft.objects[0].presetOverrides['1920x1080'], message.patch);
  assert.deepEqual(next.draft.objects[0].presetOverrides[selectedTarget.presetId], initial.objects[0].presetOverrides[selectedTarget.presetId]);
  for (const invalid of [null, {}, { mode: 'preset', presetId: 'unknown' }, { mode: 'override', breakpointId: 'unknown' }]) assert.equal(isSceneEditingTarget(invalid), false);
});

test('A and B preserve independent offsets through A → B → A edits', () => {
  const initial = scene();
  freezeDeep(initial);
  const a = applySceneObjectPatch(initial, objectId, { offsetX: -100, offsetY: -200 }, { mode: 'preset', presetId: '1920x1080' });
  const b = applySceneObjectPatch(a, objectId, { offsetX: -50, offsetY: -70 }, { mode: 'preset', presetId: '1680x1050' });
  assert.deepEqual(b.objects[0].presetOverrides['1920x1080'], a.objects[0].presetOverrides['1920x1080']);
  assert.equal(resolveSceneObjectForViewport(b.objects[0], { width: 1920, height: 1080 }).object.offsetY, -200);
  assert.equal(resolveSceneObjectForViewport(b.objects[0], { width: 1680, height: 1050 }).object.offsetY, -70);
  assert.deepEqual(initial.objects[0].presetOverrides, {});
});

test('preset selection, fallback and resize are read-only and editor/home agree', () => {
  const draft = scene({ responsiveOverrides: { wide: { offsetX: 900 } }, presetOverrides: { '1920x1080': { offsetX: -100 }, '1280x800': { offsetY: -60 } } });
  const before = JSON.stringify(draft);
  freezeDeep(draft);
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1919, height: 850 }, { width: 1680, height: 1050 }, { width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
    assert.strictEqual(createSceneEditorPreviewDraft(draft, viewport), draft);
    assert.deepEqual(resolveSceneObjectForEditorPreset(draft.objects[0], viewport).object, resolveSceneObjectForViewport(draft.objects[0], viewport).object);
  }
  assert.equal(JSON.stringify(draft), before);
  assert.equal(draft.objects[0].presetOverrides['1680x1050'], undefined);
});

test('scale edit preserves partial inheritance and respects explicit geometry', () => {
  const initial = scene({ offsetY: 7, responsiveOverrides: { wide: { offsetY: 20 }, wideShort: { offsetY: 800 } }, presetOverrides: { '1920x1080': { offsetX: -100 } } });
  const compatible = applySceneObjectPatch(initial, objectId, { scale: 2 }, { mode: 'preset', presetId: '1680x1050' });
  assert.deepEqual(compatible.objects[0].presetOverrides['1680x1050'], { scale: 2 });
  assert.equal(resolveSceneObjectForViewport(compatible.objects[0], { width: 1680, height: 1050 }).object.offsetY, 20);
  const otherBand = applySceneObjectPatch(initial, objectId, { scale: 2 }, { mode: 'preset', presetId: '1440x900' });
  assert.deepEqual(otherBand.objects[0].presetOverrides['1440x900'], { offsetX: -100, scale: 2 });
  assert.equal(resolveSceneObjectForViewport(otherBand.objects[0], { width: 1440, height: 900 }).object.offsetX, -100);
  assert.deepEqual(initial.objects[0].presetOverrides, { '1920x1080': { offsetX: -100 } });
});

test('all width and height boundaries select exactly one band and one refinement', () => {
  const cases: [SceneViewport, string[]][] = [
    [{ width: 1180, height: 1000 }, ['narrowDesktop']],
    [{ width: 1181, height: 1000 }, ['compactDesktop']],
    [{ width: 1439, height: 1000 }, ['compactDesktop']],
    [{ width: 1440, height: 1000 }, ['desktop']],
    [{ width: 1599, height: 1000 }, ['desktop']],
    [{ width: 1600, height: 1000 }, ['wide']],
  ];
  for (const width of [1440, 1600]) {
    const band = width === 1440 ? 'desktop' : 'wide';
    const short = width === 1440 ? 'desktopShort' : 'wideShort';
    cases.push([{ width, height: 700 }, [band, 'veryShortDesktop']], [{ width, height: 701 }, [band, short]], [{ width, height: 920 }, [band, short]], [{ width, height: 921 }, [band]]);
  }
  for (const [viewport, expected] of cases) assert.deepEqual(getSceneResponsiveBreakpoints(viewport), expected);
});

test('exact width ±1 uses the same preset and actual partial inheritance', () => {
  const draft = scene({ responsiveOverrides: { wide: { visible: true } }, presetOverrides: { '1920x1080': { offsetX: -100 } } });
  for (const height of [1080, 850]) {
    const expected = resolveSceneObjectForViewport(draft.objects[0], { width: 1920, height }).object;
    for (const width of [1919, 1921]) assert.deepEqual(resolveSceneObjectForViewport(draft.objects[0], { width, height }).object, expected);
  }
});

test('serialize → deserialize preserves all partial responsive and preset maps', () => {
  const draft = scene({ responsiveOverrides: { desktop: { offsetY: 12 }, wide: { scale: 2 }, wideShort: {} }, presetOverrides: { '1920x1080': { offsetX: -100 }, '1680x1050': { offsetY: -200 }, '1440x900': {} } });
  const restored = resolveSceneDraftStrict(JSON.parse(JSON.stringify(draft)));
  assert.deepEqual(restored, draft);
  assert.deepEqual(restored?.objects[0].responsiveOverrides, draft.objects[0].responsiveOverrides);
  assert.deepEqual(restored?.objects[0].presetOverrides, draft.objects[0].presetOverrides);
});
