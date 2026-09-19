import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const editorSource = readFileSync(new URL('../app/editor/page.tsx', import.meta.url), 'utf8');
const shellSource = readFileSync(new URL('../app/editor/components/EditorShell.tsx', import.meta.url), 'utf8');
const contentSource = readFileSync(new URL('../app/editor/components/EditorContentPanel.tsx', import.meta.url), 'utf8');
const workspaceCss = readFileSync(new URL('../app/editor/editorWorkspace.module.css', import.meta.url), 'utf8');

test('editor exposes the five requested workspace areas with one active area at a time', () => {
  for (const label of ['Giornata', 'Contenuti', 'Media', 'Anteprima', 'Sistema']) {
    assert.match(shellSource, new RegExp(`label: '${label}'`));
  }
  for (const area of ['day', 'content', 'media', 'preview', 'system']) {
    assert.match(editorSource, new RegExp(`activeArea === '${area}'`));
  }
  assert.match(shellSource, /aria-current=/);
});

test('header reports day mode, selected date and global automation state', () => {
  assert.match(shellSource, /Day Atlas · Editor/);
  assert.match(shellSource, /AUTOMATICA/);
  assert.match(shellSource, /MANUALE/);
  assert.match(shellSource, /NON CREATA/);
  assert.match(shellSource, /Automazione/);
});

test('content workspace uses accessible single-section accordions and completeness states', () => {
  assert.match(contentSource, /aria-expanded=\{open\}/);
  assert.match(contentSource, /setOpenSection\(id\)/);
  assert.match(contentSource, /✓ completo/);
  assert.match(contentSource, /○ vuoto/);
  for (const label of ['Autore', 'Citazione', 'Avvenimenti', 'Parola', 'Santo', 'Bibbia', 'Poesia', 'Musica', 'Arte']) {
    assert.match(contentSource, new RegExp(`label: '${label}'`));
  }
});

test('manual editing includes unsaved state, compact save, dynamic events and saints', () => {
  assert.match(editorSource, /manualSavedSignature/);
  assert.match(contentSource, /Modifiche non salvate/);
  assert.match(contentSource, /Aggiungi avvenimento/);
  assert.match(contentSource, /Aggiungi santo/);
  assert.match(contentSource, /value\.santi\.length >= 4/);
  assert.match(contentSource, /'Salva'/);
});

test('system area keeps generation and maintenance toggles independent and accessible', () => {
  assert.match(editorSource, /handleGenerationAutomationChange/);
  assert.match(editorSource, /handleMaintenanceChange/);
  assert.match(editorSource, /role="switch"/);
  assert.match(editorSource, /aria-checked=\{generationAutomationEnabled === true\}/);
  assert.match(editorSource, /aria-checked=\{maintenanceEnabled === true\}/);
});

test('media, snapshot, forced-author generation and preview remain reachable', () => {
  assert.match(editorSource, /handleActivateAuthorArtwork/);
  assert.match(editorSource, /handleSaveMedia/);
  assert.match(editorSource, /TableCropField/);
  assert.match(editorSource, /Ripristina snapshot/);
  assert.match(editorSource, /Autore da forzare/);
  assert.match(editorSource, /previewFrame/);
});

test('administrative workspace uses the system font stack and compact sizing', () => {
  assert.match(workspaceCss, /-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif/);
  assert.match(workspaceCss, /font-size: 14px/);
  assert.match(workspaceCss, /grid-template-columns: 208px/);
  assert.doesNotMatch(editorSource, /IM_Fell_Double_Pica|garamond\.className/);
});
