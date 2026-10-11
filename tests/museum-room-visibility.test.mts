import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../components/ui/ParallaxBackground.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('ParallaxBackground.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let effect: ts.CallExpression | undefined;
function visit(node: ts.Node) {
  if (ts.isCallExpression(node) && node.arguments[0]?.getText(ast).includes("classList.add('museum-room-open')")) effect = node;
  ts.forEachChild(node, visit);
}
visit(ast);
assert.ok(effect, 'the real room visibility effect exists');
const callback = ts.transpileModule(`(${effect.arguments[0].getText(ast)})`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function harness() {
  const classes = new Set<string>();
  const setup = (isArtworkSolo: boolean) => runInNewContext(callback, {
    isArtworkSolo,
    document: { body: { classList: { add: (name: string) => classes.add(name), remove: (name: string) => classes.delete(name) } } },
  })() as (() => void) | undefined;
  return { classes, setup };
}

test('room visibility is applied before paint and an inactive preload cannot clear it', () => {
  assert.equal(effect!.expression.getText(ast), 'useLayoutEffect');
  const { classes, setup } = harness();
  const preloadCleanup = setup(false);
  const roomCleanup = setup(true);
  assert.ok(classes.has('museum-room-open'));
  preloadCleanup?.();
  assert.ok(classes.has('museum-room-open'), 'preload unmount preserves the open room');
  roomCleanup?.();
  assert.equal(classes.has('museum-room-open'), false, 'leaving the room restores Home');
});

test('Home and repeated strict-mode mount/cleanup cycles leave no stale class', () => {
  const { classes, setup } = harness();
  setup(false)?.();
  assert.equal(classes.size, 0);
  setup(true)?.();
  const cleanup = setup(true);
  assert.ok(classes.has('museum-room-open'));
  cleanup?.();
  setup(false)?.();
  assert.equal(classes.size, 0);
});
