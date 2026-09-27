import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('reading note label styling does not target the AnnotatedText span in Bible or poetry', async () => {
  const component = await readFile(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
  const css = await readFile(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(component, /reading-note-label[^\n]*Perché questa scelta/u);
  assert.match(component, /reading-note-label[^\n]*Il senso del passaggio/u);
  assert.match(component, /annotated\('poesia\.nota'/u);
  assert.match(component, /annotated\('bibbia\.nota'/u);
  assert.match(css, /\.reading-note-label\s*\{[^}]*font-style:\s*normal/u);
  assert.doesNotMatch(css, /\.reading-note\s*>\s*span/u);
});
