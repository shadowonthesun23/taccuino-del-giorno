import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isShareBackdropClick, mountShareDialog } from '../lib/share/dialog.ts';

// Small DOM harness exercises the actual event/cleanup code; native browser visuals are left to the user's QA.
function dialogHarness(options: {
  supportsStableGutter?: boolean;
  clientWidth?: number;
  scrollX?: number;
  scrollY?: number;
} = {}) {
  const values = new Map<string, string>([['overflow', 'auto'], ['padding-right', '5px'], ['background-color', '#fbf8f1']]);
  const rootValues = new Map<string, string>([['overflow', 'auto'], ['scrollbar-gutter', 'auto'], ['padding-right', '2px']]);
  const names: Record<string, string> = { paddingRight: 'padding-right', scrollbarGutter: 'scrollbar-gutter' };
  const makeStyle = (target: Map<string, string>) => new Proxy({
    getPropertyValue: (name: string) => target.get(name) ?? '', getPropertyPriority: () => '',
    setProperty: (name: string, value: string) => target.set(name, value), removeProperty: (name: string) => target.delete(name),
  }, { set: (_, name, value) => { target.set(names[String(name)] ?? String(name), value as string); return true; } });
  const style = makeStyle(values);
  const rootStyle = makeStyle(rootValues);
  const listeners = new Map<string, (event: KeyboardEvent | FocusEvent) => void>();
  let closed = 0, opened = 0, closeRequests = 0;
  let scroll: number[] = [];
  const scrollY = options.scrollY ?? 620;
  const root = { clientWidth: options.clientWidth ?? 985, scrollTop: scrollY, style: rootStyle };
  const view = {
    scrollX: options.scrollX ?? 0,
    scrollY,
    innerWidth: 1000,
    CSS: { supports: () => options.supportsStableGutter ?? true },
    getComputedStyle: (element: unknown) => ({ paddingRight: element === root ? rootValues.get('padding-right') : values.get('padding-right') }),
    scrollTo: (x: number, y: number) => { scroll = [x, y]; },
  };
  const doc = {
    body: { style }, defaultView: view, documentElement: root, activeElement: null as unknown,
    addEventListener: (type: string, handler: (event: KeyboardEvent | FocusEvent) => void) => listeners.set(type, handler),
    removeEventListener: (type: string) => listeners.delete(type),
  };
  function element(hidden = false) {
    const node = { hidden, disabled: false, isConnected: true, getClientRects: () => hidden ? [] : [{}], focus: () => { doc.activeElement = node; } };
    return node;
  }
  const trigger = element(), close = element(), firstMode = element(), lastAction = element(), outside = element();
  let items = [close, firstMode, lastAction];
  const dialog = {
    ownerDocument: doc, open: false, focus: () => { doc.activeElement = dialog; },
    showModal: () => { dialog.open = true; opened += 1; }, close: () => { dialog.open = false; closed += 1; },
    querySelectorAll: () => items.filter(item => !item.disabled), contains: (node: unknown) => node === dialog || items.includes(node as typeof close),
    getBoundingClientRect: () => ({ top: 40, bottom: 800, left: 40, right: 900 }),
  };
  trigger.focus();
  const cleanup = () => mountShareDialog(dialog as unknown as HTMLDialogElement, () => { closeRequests += 1; }, trigger as unknown as HTMLElement);
  function key(key: string, shiftKey = false) {
    let prevented = false, stopped = false;
    listeners.get('keydown')!({ key, shiftKey, preventDefault: () => { prevented = true; }, stopPropagation: () => { stopped = true; } } as KeyboardEvent);
    return { prevented, stopped };
  }
  return { doc, dialog, trigger, close, firstMode, lastAction, outside, values, rootValues, listeners, key, cleanup,
    setItems: (next: typeof items) => { items = next; }, stats: () => ({ opened, closed, closeRequests, scroll }) };
}

for (const scrollY of [0, 100, 2713]) {
  test(`Desktop lock preserves x/y scroll and Home geometry at scrollY=${scrollY}`, () => {
    const h = dialogHarness({ scrollX: 18, scrollY }), cleanup = h.cleanup();
    assert.ok(h.dialog.open);
    assert.equal(h.stats().opened, 1);
    assert.equal(h.doc.activeElement, h.close);
    assert.equal(h.values.get('overflow'), 'hidden');
    assert.equal(h.values.get('position'), undefined);
    assert.equal(h.values.get('top'), undefined);
    assert.equal(h.rootValues.get('overflow'), 'hidden');
    assert.equal(h.rootValues.get('scrollbar-gutter'), 'stable');
    assert.equal(h.rootValues.get('padding-right'), '2px');
    assert.equal(h.doc.defaultView.scrollX, 18);
    assert.equal(h.doc.defaultView.scrollY, scrollY);
    assert.equal(h.doc.documentElement.scrollTop, scrollY);
    assert.deepEqual(h.stats().scroll, [], 'Desktop lock must not reset or restore scroll through window.scrollTo.');
    cleanup();
    assert.equal(h.doc.defaultView.scrollX, 18);
    assert.equal(h.doc.defaultView.scrollY, scrollY);
    assert.equal(h.doc.documentElement.scrollTop, scrollY);
  });
}

test('Desktop keeps scrollbar width with root padding when stable gutter is unavailable', () => {
  const h = dialogHarness({ supportsStableGutter: false }), cleanup = h.cleanup();
  assert.equal(h.rootValues.get('padding-right'), '17px');
  cleanup();
  assert.equal(h.rootValues.get('padding-right'), '2px');
  assert.equal(h.rootValues.get('overflow'), 'auto');
});

test('Mobile-compatible overflow lock preserves x/y scroll without fixing the body', () => {
  const h = dialogHarness({ scrollX: 37, scrollY: 620, clientWidth: 1000 }), cleanup = h.cleanup();
  assert.equal(h.rootValues.get('overflow'), 'hidden');
  assert.equal(h.values.get('overflow'), 'hidden');
  assert.equal(h.values.get('position'), undefined);
  assert.equal(h.values.get('top'), undefined);
  assert.equal(h.rootValues.get('scrollbar-gutter'), 'auto');
  assert.equal(h.doc.defaultView.scrollX, 37);
  assert.equal(h.doc.defaultView.scrollY, 620);
  assert.equal(h.doc.documentElement.scrollTop, 620);
  assert.deepEqual(h.stats().scroll, [], 'The mobile-compatible lock must preserve the live scroll position.');
  cleanup();
  assert.equal(h.rootValues.get('overflow'), 'auto');
  assert.equal(h.values.get('overflow'), 'auto');
  assert.equal(h.doc.defaultView.scrollX, 37);
  assert.equal(h.doc.defaultView.scrollY, 620);
});

test('Cleanup restores scroll only if a browser changed it while the lock was active', () => {
  const h = dialogHarness({ scrollX: 37, scrollY: 620, clientWidth: 1000 });
  const cleanup = h.cleanup();
  h.doc.defaultView.scrollX = 0;
  h.doc.defaultView.scrollY = 0;
  cleanup();
  assert.deepEqual(h.stats().scroll, [37, 620]);
});

test('Escape requests the controlled close and prevents premature native cancellation', () => {
  const h = dialogHarness(), cleanup = h.cleanup();
  assert.deepEqual(h.key('Escape'), { prevented: true, stopped: true });
  assert.equal(h.stats().closeRequests, 1);
  assert.ok(h.dialog.open, 'Native close happens after the short exit animation, not in the keyboard handler.');
  cleanup();
});

test('Tab and Shift-Tab remain inside the dialog, including newly enabled/disabled actions', () => {
  const h = dialogHarness(), cleanup = h.cleanup();
  h.lastAction.focus();
  assert.ok(h.key('Tab').prevented);
  assert.equal(h.doc.activeElement, h.close);
  assert.ok(h.key('Tab', true).prevented);
  assert.equal(h.doc.activeElement, h.lastAction);
  h.lastAction.disabled = true;
  h.firstMode.focus();
  assert.ok(h.key('Tab').prevented);
  assert.equal(h.doc.activeElement, h.close);
  h.outside.focus();
  h.key('Tab');
  assert.equal(h.doc.activeElement, h.close);
  cleanup();
});

test('Programmatic outside focus is contained; an empty focusable set falls back to the dialog', () => {
  const h = dialogHarness(), cleanup = h.cleanup();
  h.outside.focus();
  h.listeners.get('focusin')!({ target: h.outside } as unknown as FocusEvent);
  assert.equal(h.doc.activeElement, h.close);
  h.setItems([]);
  assert.ok(h.key('Tab').prevented);
  assert.equal(h.doc.activeElement, h.dialog);
  cleanup();
});

test('Desktop cleanup restores exact root/body inline styles and trigger focus, preserving a Home theme update', () => {
  const h = dialogHarness(), cleanup = h.cleanup();
  h.values.set('background-color', '#171614');
  cleanup();
  assert.equal(h.stats().closed, 1);
  assert.equal(h.doc.activeElement, h.trigger);
  assert.equal(h.values.get('overflow'), 'auto');
  assert.equal(h.values.get('padding-right'), '5px');
  assert.equal(h.values.get('position'), undefined);
  assert.equal(h.rootValues.get('overflow'), 'auto');
  assert.equal(h.rootValues.get('scrollbar-gutter'), 'auto');
  assert.equal(h.rootValues.get('padding-right'), '2px');
  assert.equal(h.values.get('background-color'), '#171614');
  assert.deepEqual(h.stats().scroll, []);
  assert.equal(h.listeners.size, 0);
});

test('Backdrop detection closes only on an outside click, never inside panel whitespace or child content', () => {
  const h = dialogHarness(), dialog = h.dialog as unknown as HTMLDialogElement;
  assert.equal(isShareBackdropClick({ target: dialog, clientX: 10, clientY: 20 }, dialog), true);
  assert.equal(isShareBackdropClick({ target: dialog, clientX: 100, clientY: 100 }, dialog), false);
  assert.equal(isShareBackdropClick({ target: dialog, clientX: 40, clientY: 40 }, dialog), false);
  assert.equal(isShareBackdropClick({ target: h.close as unknown as EventTarget, clientX: 10, clientY: 20 }, dialog), false);
});

test('Home Share is an icon-only sibling of Bookmark with the same style family, accessible name and tooltip', () => {
  const source = readFileSync(new URL('../components/share/ShareButton.tsx', import.meta.url), 'utf8');
  const card = readFileSync(new URL('../app/components/Card.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../components/share/ShareDialog.module.css', import.meta.url), 'utf8');
  const trigger = source.match(/<button\b[\s\S]*?<\/button>/u)![0];
  for (const name of ['card-save-button', 'notebook-action', 'notebook-action-compact', 'notebook-action-icon']) {
    assert.ok(trigger.includes(name));
    assert.ok(card.includes(name));
  }
  assert.match(trigger, /aria-label=\{t\('share', lingua\)\} data-label=\{t\('share', lingua\)\}/u);
  assert.match(trigger, /aria-haspopup="dialog"/u);
  assert.match(trigger, /<Share2 className="w-3\.5 h-3\.5" aria-hidden="true"/u);
  assert.doesNotMatch(trigger, /<span\b/u);
  const overrides = css.match(/button\.trigger\s*\{([^}]+)\}/u)![1];
  assert.doesNotMatch(overrides, /(?:opacity|pointer-events|background|border|shadow|radius|width|height|transform):/u);
  assert.match(overrides, /right: calc\(var\(--card-action-inline-inset, 12px\) \+ 52px\)/u,
    'Reuse the bookmark inset plus the unchanged 38px control and 14px gap.');
});

test('Modal UI wiring keeps independent export controls, one PNG preview, complete text, native close/backdrop and reduced motion', () => {
  const source = readFileSync(new URL('../components/share/ShareDialog.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../components/share/ShareDialog.module.css', import.meta.url), 'utf8');
  assert.match(source, /role="dialog" aria-modal="true" aria-labelledby=/u);
  assert.match(source, /data-ui-theme=\{homeTheme\}/u);
  assert.match(source, /className=\{styles\.iconButton\} onClick=\{requestClose\}/u,
    'The X button enters the same animated close path.');
  assert.match(source, /onCancel=\{event => \{ event.preventDefault\(\); requestClose\(\); \}\}/u);
  assert.match(source, /onPointerDown=/u);
  assert.match(source, /pointerStartedOutside\.current && isShareBackdropClick\(event, event\.currentTarget\)\) requestClose\(\)/u,
    'A confirmed backdrop click enters the same animated close path.');
  assert.match(source, /mountShareDialog\(dialog, requestClose, triggerRef.current\)/u);
  assert.match(source, /payload.type === 'quote' &&/u);
  assert.equal([...source.matchAll(/<Image\b/gu)].length, 1);
  assert.match(source, /document && document.pages.length > 1 && <div className=\{styles.pageNavigation\}>/u,
    'Single-page images must not mount the navigation row or reserve its 48px height.');
  assert.doesNotMatch(source, /document.pages.length === 1 && <span>/u);
  assert.match(source, />\{text\}<\/pre>/u);
  assert.match(source, /const text = useMemo\(\(\) => getShareText\(payload\)/u);
  assert.match(source, /<div className=\{styles.linkPanel\}>\s*<div className=\{styles.linkContent\}>/u);
  assert.match(source, /<LinkIcon className=\{styles.linkIcon\} aria-hidden="true"/u);
  assert.match(source, /<p className=\{styles.linkPreview\}>\{payload.url\}<\/p>/u);
  assert.match(css, /\.linkContent\s*\{[^}]*margin: auto/u, 'Auto margins center the Link block without clipping an overflowing URL.');
  assert.match(css, /\.linkPreview\s*\{[^}]*font-size: clamp\(20px, 2\.5vw, 28px\)[^}]*max-width: 38ch[^}]*overflow-wrap: anywhere[^}]*text-align: center/u);
  assert.doesNotMatch(css, /line-clamp|text-overflow:\s*ellipsis/u);
  assert.match(css, /border-radius: 22px 15px 24px 17px/u);
  assert.match(css, /border-radius: 18px 13px 20px 15px/u);
  assert.match(css, /\.dialog\[data-visible="true"\]::backdrop\s*\{[^}]*backdrop-filter: blur\(9px\)/u,
    'The unprefixed blur remains in the visible native-dialog backdrop rule.');
  assert.match(css, /\.dialog::backdrop\s*\{[^}]*backdrop-filter: blur\(0px\)[^}]*transition: backdrop-filter 200ms ease, background-color 200ms ease/u);
  assert.doesNotMatch(css, /-webkit-backdrop-filter/u,
    'Do not duplicate the standard declaration: Lightning CSS reduced the previous pair to a WebKit-only property unsupported by Chrome.');
  assert.match(css, /transition: opacity 200ms ease, transform 200ms/u);
  assert.match(css, /data-ui-theme="dark"/u);
  assert.match(css, /max-width: calc\(100vw - 32px\)/u);
  assert.match(css, /overscroll-behavior: contain/u);
  assert.match(css, /prefers-reduced-motion: reduce/u);
  assert.match(css, /\.dialog, \.dialog::backdrop, \.dialog button \{ transition: none; \}/u);
  assert.match(source, /const delay = window\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches \? 0 : 220/u,
    'Close waits for the coordinated 200ms exit before unmounting, with reduced motion immediate.');
  assert.match(source, /if \(dialogRef\.current\) dialogRef\.current\.dataset\.visible = 'false';[\s\S]*?setTimeout\(onClose, delay\)/u,
    'X, Escape and backdrop all reach the shared exit state before final close.');
  assert.match(css, /var\(--font-geist-mono\)/u);
  assert.match(css, /var\(--notebook-button-radius\)/u);
  assert.match(css, /\.imageStage\s*\{[^}]*background: transparent/u, 'The image stage reveals the modal surface in either UI theme.');
  assert.match(css, /\.previewImage\s*\{[^}]*filter: drop-shadow/u, 'The subtle edge follows the actual PNG within object-fit, not its surrounding element.');
  assert.match(css, /--share-preview-edge: rgba\(242, 230, 211, 0\.26\)/u);
  const imageStyle = css.match(/\.previewImage\s*\{([^}]+)\}/u)![1];
  assert.doesNotMatch(imageStyle, /border-radius|box-shadow/u, 'No extra rounded corners or element-sized frame on Post/Story.');
});
