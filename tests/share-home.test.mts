import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { DatiTaccuino, LanguageCode } from '../lib/types.ts';
import { getPublicShareUrl } from '../lib/public-urls.ts';
import { t } from '../lib/translation.ts';
import { DEV_POEM } from '../lib/share/dev-fixture.ts';
import { DEV_BIBLE } from '../lib/share/dev-bible-fixture.ts';
import { DEV_LONG_QUOTE, DEV_QUOTE } from '../lib/share/dev-quote-fixture.ts';
import { canShareImageFiles, canShareText, copyShareText, prepareShareImages, shareImageFiles, shareTextOrCopy } from '../lib/share/browser.ts';
import { createShareDownload, saveShareDownload } from '../lib/share/download.ts';
import { createHomeSharePayload, getHomeShareUrl, getShareFilename, getShareImageOptions, getSharePreferences, getShareText, rememberSharePreferences, type ShareImageManifest } from '../lib/share/home.ts';

const day = {
  autore_giorno: DEV_QUOTE.dayAuthor, breve_descrizione: DEV_QUOTE.shortBio,
  citazione: { testo: DEV_QUOTE.quoteText, autore: DEV_QUOTE.quoteAuthor, fonte: DEV_QUOTE.quoteSource },
  poesia: { testo: DEV_POEM.body, autore: DEV_POEM.author, fonte: DEV_POEM.source, nota: 'Nota interna esclusa' },
  bibbia: { testo: DEV_BIBLE.body, fonte: DEV_BIBLE.source, nota: 'Nota interna esclusa' },
} as DatiTaccuino;
const options = { date: '2026-10-05', url: getPublicShareUrl('poem', '2026-10-05') };

test('Home uses all original content, identities and sources, without saved excerpts or editorial notes', () => {
  const poem = createHomeSharePayload('poem', day, options);
  assert.equal(poem.type, 'poem');
  if (poem.type !== 'poem') return;
  assert.equal(poem.body, day.poesia.testo);
  assert.equal(poem.author, day.poesia.autore);
  assert.equal(poem.title, day.poesia.fonte, 'No fabricated title: the daily record only stores the source.');
  assert.equal(poem.note, undefined);
  const bible = createHomeSharePayload('bible', day, options);
  assert.equal(bible.type, 'bible');
  if (bible.type !== 'bible') return;
  assert.equal(bible.body, day.bibbia.testo);
  assert.equal(bible.source, day.bibbia.fonte);
  const quote = createHomeSharePayload('quote', day, options);
  assert.deepEqual(quote, { ...DEV_QUOTE, date: options.date });
  for (const payload of [poem, bible, quote]) {
    const text = getShareText(payload);
    const original = payload.type === 'quote' ? payload.quoteText : payload.body;
    assert.ok(text.includes(original));
    assert.ok(text.includes(payload.url));
    if (payload.type !== 'quote') assert.ok(text.includes('Day Atlas · 5 ottobre 2026'));
    assert.equal(text.split('#dayatlas #ilgiornodacustodire').length, 2, 'One shared hashtag footer per content.');
    assert.ok(text.endsWith(`\n\n${payload.url}`));
    assert.doesNotMatch(text, /Nota interna|…/u);
  }
});

test('Quote text uses curved quotes, immediate author/source attribution, a short bio and the exact copy/share footer', () => {
  assert.equal(getShareText(DEV_QUOTE),
    `“${DEV_QUOTE.quoteText}”\nDenis Diderot — Essai sur la peinture, 1765\n\n${DEV_QUOTE.shortBio}\n\n#dayatlas #ilgiornodacustodire\n\n${DEV_QUOTE.url}`);
});

test('Text sharing retains long bodies, leading/trailing whitespace, stanza breaks and CEI edition', () => {
  const body = `  ${Array(120).fill(DEV_POEM.body).join('\r\n\r\n')}\n\n`;
  const poem = { ...DEV_POEM, body, note: 'Un contesto che non va condiviso.' };
  assert.ok(getShareText(poem).includes(body));
  assert.doesNotMatch(getShareText(poem), /Un contesto/u);
  assert.ok(getShareText(DEV_BIBLE).includes('CEI 2008'));
  assert.ok(getShareText(DEV_QUOTE).includes(DEV_QUOTE.shortBio));
  const quoteText = `  ${Array(120).fill(DEV_LONG_QUOTE.quoteText).join('\r\n\r\n')}\n\n`;
  const quote = { ...DEV_LONG_QUOTE, quoteText };
  assert.ok(getShareText(quote).includes(quoteText), 'Curved outer quotes must not rewrite or truncate the saved quote.');
  assert.ok(getShareText(quote).includes(`”\n${quote.quoteAuthor} — ${quote.quoteSource}\n\n${quote.shortBio}`));
});

test('A different quote author never receives the day author biography; complete text/link remain usable', () => {
  const payload = createHomeSharePayload('quote', { ...day, autore_giorno: 'Autore del giorno diverso' }, options);
  assert.equal(payload.type, 'quote');
  if (payload.type !== 'quote') return;
  assert.equal(payload.dayAuthor, 'Autore del giorno diverso');
  assert.equal(payload.quoteAuthor, DEV_QUOTE.quoteAuthor);
  assert.equal(payload.shortBio, '');
  assert.ok(getShareText(payload).startsWith(`“${DEV_QUOTE.quoteText}”\n`));
  assert.ok(getShareText(payload).includes(DEV_QUOTE.quoteSource));
  assert.ok(getShareText(payload).includes(`${payload.quoteAuthor} — ${payload.quoteSource}\n\n#dayatlas #ilgiornodacustodire`));
});

test('Home Share always uses a public dated section on the canonical origin', () => {
  for (const [type, section] of [['poem', 'poesia'], ['bible', 'bibbia'], ['quote', 'citazione'], ['word', 'parola']] as const) {
    assert.equal(getHomeShareUrl('2026-10-05', type), `https://dayatlas.vercel.app/5-ottobre-2026/${section}`);
    const payload = createHomeSharePayload(type, { ...day, parola_giorno: { parola: 'Sodalità', definizione: 'Test completo', etimologia: '', esempio: '', nota: '' } }, { date: '2026-10-05', url: 'http://192.168.1.75:3000/?data=2026-10-05' });
    assert.equal(payload.url, getHomeShareUrl('2026-10-05', type));
    assert.ok(getShareText({ ...payload, url: 'http://localhost:3000/' }).endsWith(payload.url));
    assert.doesNotMatch(getShareText(payload), /localhost|127\.0\.0\.1|192\.168\.|\?data=|#(?:citazione|parola|poesia|bibbia)/u);
  }
});

test('First session opens as Post/Home theme/Editoriale; later cards retain explicit export preferences', () => {
  assert.deepEqual(getSharePreferences('dark'), { format: 'post', theme: 'dark', composition: 'editorial', imageFormat: 'jpeg' });
  const next = { format: 'story', theme: 'light', composition: 'signature', imageFormat: 'png' } as const;
  rememberSharePreferences(next);
  assert.deepEqual(getSharePreferences('dark'), next, 'Home Dark does not override the chosen Light image.');
  const copy = getSharePreferences('dark');
  copy.theme = 'dark';
  assert.equal(getSharePreferences('dark').theme, 'light');
  assert.deepEqual(getShareImageOptions('quote', next), next);
  assert.deepEqual(getShareImageOptions('poem', next), { format: 'story', theme: 'light', imageFormat: 'png' });
  assert.deepEqual(getShareImageOptions('bible', next), { format: 'story', theme: 'light', imageFormat: 'png' });
});

test('File feature detection requires canShare for the entire set, and handles missing APIs or throwing implementations', () => {
  const files = [new File(['a'], 'a.png'), new File(['b'], 'b.png')];
  let offered: File[] | undefined;
  const nav = { share: async () => {}, canShare: (data: ShareData) => { offered = data.files; return true; } };
  assert.equal(canShareImageFiles(nav, files), true);
  assert.equal(offered, files);
  assert.equal(canShareImageFiles({}, files), false);
  assert.equal(canShareImageFiles({ share: nav.share }, files), false);
  assert.equal(canShareImageFiles({ ...nav, canShare: () => { throw new Error('Denied'); } }, files), false);
  assert.equal(canShareImageFiles(nav, []), false);
  assert.equal(canShareText({ share: nav.share }, { text: DEV_POEM.body }), true);
  assert.equal(canShareText({}, { url: options.url }), false);
});

test('Native image sharing is invoked within the gesture with every prepared PNG; unsupported/error paths save instead', async () => {
  const files = [new File(['a'], 'a.png'), new File(['b'], 'b.png')];
  let called = false, saved = 0;
  const pending = shareImageFiles({ canShare: () => true, share: async data => {
    called = true;
    assert.deepEqual(data, { files }, 'Images open the native sheet without adding text, URL or title.');
  } }, files, () => { saved += 1; });
  assert.equal(called, true, 'No asynchronous rendering before navigator.share().');
  assert.equal(await pending, 'shared');
  assert.equal(saved, 0);
  assert.equal(await shareImageFiles({}, files, () => { saved += 1; }), 'saved');
  assert.equal(await shareImageFiles({ canShare: () => true, share: async () => { throw new TypeError('Unsupported'); } }, files, () => { saved += 1; }), 'saved');
  assert.equal(saved, 2);
  assert.equal(await shareImageFiles({ canShare: () => true, share: async () => { throw new DOMException('Cancelled', 'AbortError'); } }, files, () => { saved += 1; }), 'cancelled');
  assert.equal(saved, 2, 'Cancelling the native sheet must not start an unexpected download.');
});

test('Text and Link share complete data, copy on unsupported browsers, and keep native cancellation quiet', async () => {
  let copied = 0;
  const data = { text: getShareText(DEV_POEM), title: 'Day Atlas' };
  assert.equal(await shareTextOrCopy({ share: async value => assert.equal(value?.text, data.text) }, data, async () => { copied += 1; }), 'shared');
  assert.equal(await shareTextOrCopy({}, { url: options.url }, async () => { copied += 1; }), 'copied');
  assert.equal(await shareTextOrCopy({ share: async () => { throw new DOMException('Cancelled', 'AbortError'); } }, data, async () => { copied += 1; }), 'cancelled');
  assert.equal(copied, 1);
});

function withNavigator(value: object, run: () => Promise<void>) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true });
  return run().finally(() => { if (original) Object.defineProperty(globalThis, 'navigator', original); else Reflect.deleteProperty(globalThis, 'navigator'); });
}

test('Clipboard receives full share text and the exact link', async () => {
  const copied: string[] = [];
  await withNavigator({ clipboard: { writeText: async (text: string) => { copied.push(text); } } }, async () => {
    await copyShareText(getShareText(DEV_POEM), {} as HTMLElement);
    await copyShareText(options.url, {} as HTMLElement);
  });
  assert.deepEqual(copied, [getShareText(DEV_POEM), options.url]);
});

test('Clipboard fallback stays inside the dialog, selects complete text, restores focus and reports failure', async () => {
  let attached = false, removed = false, focused = false, selected = false, accepted = true;
  const field = { value: '', readOnly: false, tabIndex: 0, style: { cssText: '' }, select: () => { selected = true; }, remove: () => { removed = true; } };
  const container = { ownerDocument: {
    activeElement: { focus: () => { focused = true; } }, createElement: () => field,
    execCommand: (command: string) => { assert.equal(command, 'copy'); assert.ok(attached && selected); return accepted; },
  }, appendChild: () => { attached = true; } } as unknown as HTMLElement;
  await withNavigator({}, async () => {
    await copyShareText(getShareText(DEV_BIBLE), container);
    assert.equal(field.value, getShareText(DEV_BIBLE));
    assert.equal(field.tabIndex, -1);
    assert.ok(removed && focused);
    accepted = false;
    await assert.rejects(copyShareText(options.url, container), /Copia non disponibile/u);
  });
});

test('Multipage Salva contains all exact PNG bytes and coherent names in one standard ZIP, without recompression', async () => {
  const files = [new File([Uint8Array.from([137, 80, 78, 71])], 'day-atlas-01.png'), new File(['PNG two'], 'day-atlas-02.png')];
  assert.equal(await createShareDownload([files[0]], 'ignored.zip'), files[0]);
  const archive = await createShareDownload(files, 'day-atlas.zip');
  assert.equal(archive.type, 'application/zip');
  const bytes = new Uint8Array(await archive.arrayBuffer()), view = new DataView(bytes.buffer);
  let offset = 0;
  for (const file of files) {
    assert.equal(view.getUint32(offset, true), 0x04034b50);
    assert.equal(view.getUint16(offset + 8, true), 0, 'Stored ZIP: no compression.');
    const length = view.getUint32(offset + 18, true), nameLength = view.getUint16(offset + 26, true);
    assert.equal(new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLength)), file.name);
    assert.deepEqual(bytes.slice(offset + 30 + nameLength, offset + 30 + nameLength + length), new Uint8Array(await file.arrayBuffer()));
    offset += 30 + nameLength + length;
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 14, true), files.length);
  assert.equal(view.getUint32(bytes.length - 6, true), offset);
  await assert.rejects(createShareDownload([], 'empty.zip'));
  await assert.rejects(createShareDownload([files[0], new File(['x'], '../bad.png')], 'bad.zip'));
});

test('Multipart preparation supplies ordered preview pages, ready files and an all-page download; object URLs are disposable', async () => {
  const request = { payload: DEV_POEM, options: { format: 'post', theme: 'light', imageFormat: 'png' } } as const;
  const manifest: ShareImageManifest = {
    type: 'poem', format: 'post', theme: 'light', imageFormat: 'png', width: 1080, height: 1350, text: getShareText(DEV_POEM), url: DEV_POEM.url,
    pages: [1, 2].map(index => ({ index, field: `page-${index}`, filename: getShareFilename(DEV_POEM, request.options, index) })),
  };
  const form = new FormData();
  form.set('manifest', JSON.stringify(manifest));
  for (const page of manifest.pages) form.set(page.field, new Blob([`png-${page.index}`], { type: 'image/png' }), page.filename);
  const prepared = await prepareShareImages(new Response(form), request);
  assert.deepEqual(prepared.files.map(file => file.name), manifest.pages.map(page => page.filename));
  assert.equal(prepared.pages.length, 2);
  assert.equal(prepared.download.name, getShareFilename(DEV_POEM, request.options));
  assert.equal(await (await fetch(prepared.pages[1].src)).text(), 'png-2');
  prepared.dispose();
  await assert.rejects(fetch(prepared.pages[1].src));
  await assert.rejects(prepareShareImages(Response.json({ error: 'Errore reale' }, { status: 422 }), request), /Errore reale/u);
});

test('Salva uses a single synchronous download gesture and defers URL cleanup', () => {
  const originalDoc = Object.getOwnPropertyDescriptor(globalThis, 'document'), originalWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let clicked = 0, attached = false, removed = false, cleanup: (() => void) | undefined;
  const anchor = { href: '', download: '', click: () => { assert.ok(attached); clicked += 1; }, remove: () => { removed = true; } };
  Object.defineProperty(globalThis, 'document', { value: { createElement: () => anchor, body: { appendChild: () => { attached = true; } } }, configurable: true });
  Object.defineProperty(globalThis, 'window', { value: { setTimeout: (fn: () => void, delay: number) => { assert.equal(delay, 60_000); cleanup = fn; } }, configurable: true });
  try {
    saveShareDownload(new File(['image'], 'day-atlas.png'));
    assert.equal(clicked, 1);
    assert.ok(removed);
    assert.equal(anchor.download, 'day-atlas.png');
    assert.ok(anchor.href.startsWith('blob:'));
    cleanup!();
  } finally {
    if (originalDoc) Object.defineProperty(globalThis, 'document', originalDoc); else Reflect.deleteProperty(globalThis, 'document');
    if (originalWin) Object.defineProperty(globalThis, 'window', originalWin); else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('Home mounts five Share triggers, retains other legacy render sources, and uses existing six-language UI keys', () => {
  const source = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  assert.deepEqual([...source.matchAll(/<ShareButton type="([^"]+)"/gu)].map(match => match[1]).sort(), ['bible', 'poem', 'quote', 'saint', 'word']);
  assert.ok(source.includes('ref={poemExportCardRef}'));
  assert.ok(source.includes('ref={bibleExportCardRef}'));
  for (const language of ['IT', 'EN', 'FR', 'DE', 'ES', 'PT'] as LanguageCode[]) {
    for (const key of ['share', 'shareText', 'shareImage', 'shareLink', 'shareEditorial', 'shareSignature', 'shareCopy']) assert.ok(t(key, language));
  }
  assert.equal(t('shareEditorial', 'IT'), 'Editoriale');
  assert.equal(t('shareSignature', 'IT'), 'Firma');
});
