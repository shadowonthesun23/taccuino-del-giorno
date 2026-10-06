import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createElement as h } from 'react';
import satori from 'satori';
import { getWordSocialCardLayout } from '../app/lib/wordCardDesign.ts';
import { getFittedWordTitleSize, getWordTitleMetrics } from '../lib/word-title.ts';

test('keeps a short word and light copy in the airy social composition', () => {
  const layout = getWordSocialCardLayout(
    'Sermone',
    'Dal latino sermo, discorso.',
    'Discorso rivolto a un pubblico, spesso con intento morale o religioso.',
    'Un sermone breve e appassionato.',
  );

  assert.equal(layout.variant, 'airy');
  assert.equal(layout.wordTier, 'short');
  assert.equal(layout.wordMaxLines, 2);
  assert.equal(layout.definitionMaxLines, 6);
  assert.equal(layout.exampleMaxLines, 4);
});

test('moves dense copy to a compact, still-readable layout', () => {
  const layout = getWordSocialCardLayout(
    'Incommensurabilità',
    'Dal latino tardo e dalla tradizione matematica, con significato figurato.',
    'Qualità di ciò che non può essere misurato con una stessa unità o ricondotto a un rapporto semplice e comune, anche in senso esteso e concettuale. Indica una differenza che resiste al confronto diretto e richiede una scala propria, senza poter essere ridotta a una formula breve o a un paragone immediato. In una definizione editoriale estesa comprende inoltre sfumature, contesti d’uso e conseguenze che il lettore deve poter seguire senza perdere il filo del discorso principale.',
    'La distanza tra le due esperienze sembrava ormai un’incommensurabilità impossibile da risolvere con le parole consuete, con una frase abbastanza lunga da verificare il contenimento tipografico.',
    'Una nota laterale abbastanza lunga da contribuire alla densità complessiva della tavola e a richiedere una riduzione controllata degli spazi, mantenendo comunque un margine di sicurezza.',
  );

  assert.equal(layout.variant, 'compact');
  assert.equal(layout.wordTier, 'medium');
  assert.equal(layout.definitionMaxLines, 8);
  assert.equal(layout.exampleMaxLines, 3);
});

test('exceptional words retain a two-line fallback without a clipping budget', () => {
  const layout = getWordSocialCardLayout(
    'Pneumonoultramicroscopicsilicovolcanoconiosis',
    '',
    'Una parola eccezionalmente lunga.',
  );

  assert.equal(layout.wordTier, 'long');
  assert.equal(layout.wordMaxLines, 2);
});

test('five requested terms and an exceptional word fit mobile and desktop with the real card font', async () => {
  const font = await readFile(new URL('../public/fonts/IMFellDoublePica-Regular.ttf', import.meta.url));
  for (const width of [240, 480]) for (const word of ['Sodalità', 'Discernimento', 'Trasfigurazione', 'Incommensurabile', 'Immarcescibile', 'Pneumonoultramicroscopicsilicovolcanoconiosis']) {
    const preferred = width === 240 ? 57.6 : 74.88;
    const metrics = getWordTitleMetrics(word);
    const fontSize = getFittedWordTitleSize(word, width, preferred, metrics.minimumSizeRem * 16);
    const tracking = metrics.trackingEm * fontSize;
    let height = 0;
    const svg = await satori(h('div', { style: { display: 'flex', width, fontFamily: 'Card', fontSize,
      letterSpacing: tracking, lineHeight: 1.08, wordBreak: 'break-word', whiteSpace: 'pre-wrap' } }, word), {
      width, fonts: [{ name: 'Card', data: font, weight: 400, style: 'normal' }], embedFont: false,
      onNodeDetected: node => { height = Math.max(height, node.height); },
    });
    assert.ok(height <= Math.ceil(fontSize * 1.08 * 2) + 1, `${word} at ${width}px uses more than two lines`);
    const renderedText = [...svg.matchAll(/<text\b[^>]*>(.*?)<\/text>/gu)].map(match => match[1]).join('');
    assert.equal(renderedText, word, `${word} remains complete across the rendered lines`);
    if (word === 'Sodalità') assert.equal(fontSize, preferred);
  }
});
