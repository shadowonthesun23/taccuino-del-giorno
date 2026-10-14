import assert from 'node:assert/strict';
import test from 'node:test';
import { fitPostcardQuote, POSTCARD_QUOTE_SAFETY_GAP, POSTCARD_QUOTE_WRAP_OVERFLOW_LINES } from '../lib/postcard-quote-fit.ts';

type Typography = { size: number; leading: number; tracking: number; sourceGap: number; captionGap: number };

/** DOM geometry double: measurements change with applied styles; no browser or character estimates. */
function fixture(options: {
  height?: number; size?: number; leading?: number; quoteHeight?: number; wrappedHeight?: number;
  measure?: (typography: Typography, wrapped: boolean) => number;
} = {}) {
  const properties = new Map<string, string>();
  const classes = new Set<string>();
  const writes: string[] = [];
  const baseSize = options.size ?? 20;
  const baseLeading = options.leading ?? 1.1;
  const savedQuote = 'Questa citazione resta completa, comprese tutte le parole e la punteggiatura.';
  const geometry = { height: options.height ?? 350, sourceHeight: 14, captionHeight: 42 };
  const typography = (): Typography => ({
    size: Number.parseFloat(properties.get('--postcard-quote-size') ?? String(baseSize)),
    leading: Number.parseFloat(properties.get('--postcard-quote-line-height') ?? String(baseLeading)),
    tracking: Number.parseFloat(properties.get('--postcard-quote-tracking') ?? '0'),
    sourceGap: Number.parseFloat(properties.get('--postcard-quote-source-gap') ?? '7'),
    captionGap: Number.parseFloat(properties.get('--postcard-quote-caption-gap') ?? '7'),
  });
  const quoteHeight = () => {
    const current = typography();
    const wrapped = classes.has('is-wrap');
    return options.measure ? options.measure(current, wrapped)
      : (wrapped ? options.wrappedHeight ?? 160 : options.quoteHeight ?? 150)
        * (current.size / baseSize) * (current.leading / baseLeading) * (1 + current.tracking * 4);
  };
  const section = {
    get clientHeight() { return geometry.height; },
    clientWidth: 330,
    style: {
      setProperty(name: string, value: string) { properties.set(name, value); writes.push(name); },
      removeProperty(name: string) { properties.delete(name); },
    },
    classList: {
      remove(name: string) { classes.delete(name); },
      toggle(name: string, enabled: boolean) { if (enabled) classes.add(name); else classes.delete(name); },
    },
    querySelector(selector: string): unknown {
      return selector === '.daily-postcard-quote-copy' ? copy : portrait;
    },
    ownerDocument: { defaultView: { getComputedStyle(element: unknown) {
      const current = typography();
      if (element === quote) return { fontSize: `${current.size}px`, lineHeight: `${current.size * current.leading}px` };
      if (element === source) return { marginTop: `${current.sourceGap}px` };
      if (element === caption) return { marginTop: `${current.captionGap}px` };
      return { paddingBottom: '8px' };
    } } },
  };
  const quote = {
    textContent: savedQuote, offsetParent: section, offsetTop: 30,
    get offsetHeight() { return quoteHeight(); },
  };
  const source = {
    textContent: 'Fonte salvata', offsetParent: section,
    get offsetTop() { return quote.offsetTop + quote.offsetHeight + typography().sourceGap; },
    get offsetHeight() { return geometry.sourceHeight; },
  };
  const caption = {
    textContent: 'Edgar Allan Poe · 19 GEN 1809 — 7 OTT 1849', offsetParent: section,
    get offsetTop() { return source.offsetTop + source.offsetHeight + typography().captionGap; },
    get offsetHeight() { return geometry.captionHeight; },
  };
  const portrait = { offsetHeight: 194, offsetTop: 30, offsetParent: section };
  const copy = {
    get offsetHeight() { return caption.offsetTop + caption.offsetHeight - quote.offsetTop; },
    querySelector(selector: string) {
      return selector === 'blockquote' ? quote : selector === 'figcaption' ? caption : source;
    },
  };
  return {
    section: section as unknown as HTMLElement, geometry, properties, classes, writes, quote, source, caption,
    typography, bottom: () => caption.offsetTop + caption.offsetHeight,
  };
}

test('Comfortably fitting postcard copy preserves its preset, all credits and portrait flow', () => {
  const card = fixture();
  assert.deepEqual(fitPostcardQuote(card.section), { wrapped: false, fits: true });
  assert.equal(card.properties.size, 0);
  assert.ok(card.bottom() <= card.geometry.height - 8 - POSTCARD_QUOTE_SAFETY_GAP);
  assert.equal(card.quote.textContent, 'Questa citazione resta completa, comprese tutte le parole e la punteggiatura.');
  assert.equal(card.source.textContent, 'Fonte salvata');
  assert.equal(card.caption.textContent, 'Edgar Allan Poe · 19 GEN 1809 — 7 OTT 1849');
});

test('A quote ending above the portrait stays in two columns even if source and author metadata extend below it', () => {
  // Regression: Hannah Arendt, 14 October. Previously the entire caption and
  // source height incorrectly triggered wrap despite the actual quote fitting.
  const card = fixture({ height: 440, quoteHeight: 192 });
  card.geometry.sourceHeight = 26;
  card.geometry.captionHeight = 80;
  assert.ok(card.bottom() - 30 - 194 > 44, 'credits extend well beyond the portrait');
  assert.deepEqual(fitPostcardQuote(card.section), { wrapped: false, fits: true });
  assert.equal(card.classes.has('is-wrap'), false);
  assert.equal(card.properties.size, 0, 'do not shrink an already fitting quotation');
});

test('Cvetaeva regression: up to three lines beyond the portrait stays in two columns', () => {
  // An eighth-of-October quotation ends slightly beneath the portrait. It must
  // not float beneath the image until the actual quotation exceeds three lines.
  const lineHeight = 20 * 1.1;
  for (const additionalLines of [0, 1, 2, 3]) {
    const card = fixture({ height: 510, quoteHeight: 194 + lineHeight * additionalLines });
    card.geometry.sourceHeight = 35;
    card.geometry.captionHeight = 65;
    assert.deepEqual(fitPostcardQuote(card.section), { wrapped: false, fits: true }, `overflow of ${additionalLines} lines`);
    assert.equal(card.classes.has('is-wrap'), false);
    assert.equal(card.properties.size, 0, 'do not shrink or reposition a fitting quotation');
  }
});

test('Only a quotation exceeding the three-line portrait tolerance triggers flowing under the image', () => {
  const lineHeight = 20 * 1.1;
  const justOver = fixture({ height: 510, quoteHeight: 194 + lineHeight * POSTCARD_QUOTE_WRAP_OVERFLOW_LINES + 1, wrappedHeight: 180 });
  assert.deepEqual(fitPostcardQuote(justOver.section), { wrapped: true, fits: true });
  assert.ok(justOver.classes.has('is-wrap'));
  assert.equal(justOver.properties.size, 0);
});

test('The threshold follows measured line height for smaller responsive typography', () => {
  const size = 16;
  const leading = 1.18;
  const lineHeight = size * leading;
  const inside = fixture({ height: 510, size, leading, quoteHeight: 194 + 2.5 * lineHeight });
  assert.deepEqual(fitPostcardQuote(inside.section), { wrapped: false, fits: true });
  const outside = fixture({ height: 510, size, leading, quoteHeight: 194 + 3 * lineHeight + 2 });
  assert.deepEqual(fitPostcardQuote(outside.section), { wrapped: true, fits: true });
});

test('Text that technically fits but crowds the footer is reduced until the full 16px safety gap fits', () => {
  const card = fixture({ height: 262, quoteHeight: 150 });
  assert.ok(card.bottom() < card.geometry.height - 8, 'Before fitting, all copy enters the physical content box.');
  assert.ok(card.bottom() > card.geometry.height - 8 - POSTCARD_QUOTE_SAFETY_GAP, 'But it has insufficient breathing room.');
  assert.deepEqual(fitPostcardQuote(card.section), { wrapped: false, fits: true });
  assert.ok(card.typography().size < 20);
  assert.ok(card.bottom() <= card.geometry.height - 8 - POSTCARD_QUOTE_SAFETY_GAP);
  assert.equal(card.writes.every(name => name === '--postcard-quote-size'), true);
});

test('Wrapping is chosen from natural grid geometry before fitting and cannot oscillate on remeasurement', () => {
  const card = fixture({ height: 295, quoteHeight: 290, wrappedHeight: 205 });
  const first = fitPostcardQuote(card.section);
  assert.deepEqual(first, { wrapped: true, fits: true });
  assert.ok(card.classes.has('is-wrap'));
  const resolved = card.typography();
  assert.ok(resolved.size < 20);
  assert.deepEqual(fitPostcardQuote(card.section), first);
  assert.deepEqual(card.typography(), resolved);
  assert.ok(card.classes.has('is-wrap'));
});

test('Source and author/date heights participate in fitting even when the quotation alone fits', () => {
  const card = fixture({ height: 290, quoteHeight: 150 });
  assert.equal(fitPostcardQuote(card.section)?.fits, true);
  assert.equal(card.properties.size, 0);
  card.geometry.sourceHeight = 35;
  card.geometry.captionHeight = 70;
  assert.equal(fitPostcardQuote(card.section)?.fits, true);
  assert.ok(card.typography().size < 20);
  assert.ok(card.bottom() <= card.geometry.height - 8 - POSTCARD_QUOTE_SAFETY_GAP);
});

test('A larger available area resets previous fitting and restores the original preset', () => {
  const card = fixture({ height: 258 });
  assert.equal(fitPostcardQuote(card.section)?.fits, true);
  assert.ok(card.properties.size > 0);
  card.geometry.height = 400;
  assert.deepEqual(fitPostcardQuote(card.section), { wrapped: false, fits: true });
  assert.equal(card.properties.size, 0);
  assert.equal(card.typography().size, 20);
});

test('Leading, subtle tracking and small credit gaps are tried only after reducing the quotation size', () => {
  const card = fixture({ height: 274, measure: current => current.captionGap < 7 ? 150 : 350 });
  assert.equal(fitPostcardQuote(card.section)?.fits, true);
  const positions = ['--postcard-quote-size', '--postcard-quote-line-height', '--postcard-quote-tracking', '--postcard-quote-source-gap', '--postcard-quote-caption-gap']
    .map(property => card.writes.indexOf(property));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.equal(card.typography().size, 11.5);
  assert.ok(card.typography().leading >= 1.02);
  assert.ok(card.typography().tracking >= -0.015);
  assert.equal(card.typography().sourceGap, 6);
  assert.equal(card.typography().captionGap, 6);
  assert.ok(card.writes.length <= 19, 'Fitting is a finite set of deterministic steps.');
});

test('The tight long preset is never compressed further and source/author/date text is preserved', () => {
  const card = fixture({ height: 220, size: 11.52, leading: 0.96, measure: () => 1000 });
  const original = [card.quote.textContent, card.source.textContent, card.caption.textContent];
  assert.equal(fitPostcardQuote(card.section)?.fits, false, 'An impossible readable layout is reported, not silently clipped.');
  assert.equal(card.typography().size, 11.5);
  assert.equal(card.typography().leading, 0.96);
  assert.ok(card.typography().tracking >= -0.015);
  assert.deepEqual([card.quote.textContent, card.source.textContent, card.caption.textContent], original);
});

test('A hidden zero-height face waits for usable geometry instead of forcing a tiny fit', () => {
  const card = fixture({ height: 0 });
  assert.equal(fitPostcardQuote(card.section), null);
  assert.equal(card.properties.size, 0);
});
