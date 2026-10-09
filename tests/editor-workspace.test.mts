import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const editorSource = readFileSync(new URL('../app/editor/page.tsx', import.meta.url), 'utf8');
const shellSource = readFileSync(new URL('../app/editor/components/EditorShell.tsx', import.meta.url), 'utf8');
const contentSource = readFileSync(new URL('../app/editor/components/EditorContentPanel.tsx', import.meta.url), 'utf8');
const mediaSource = readFileSync(new URL('../app/editor/components/EditorMediaPanel.tsx', import.meta.url), 'utf8');
const workspaceCss = readFileSync(new URL('../app/editor/editorWorkspace.module.css', import.meta.url), 'utf8');
const contentCss = readFileSync(new URL('../app/editor/editorContentPanel.module.css', import.meta.url), 'utf8');

test('editor exposes the seven requested workspace areas with one visible area at a time', () => {
  for (const label of ['Giornata', 'Contenuti', 'Media', 'Condivisioni', 'Stagioni', 'Anteprima', 'Sistema']) {
    assert.match(shellSource, new RegExp(`label: '${label}'`));
  }
  for (const area of ['day', 'content', 'media', 'share', 'seasons', 'preview', 'system']) {
    assert.match(editorSource, new RegExp(`activeArea (?:===|!==) '${area}'`));
  }
  assert.match(shellSource, /aria-current=/);
});

test('header reports day mode, selected date and global automation state', () => {
  assert.match(shellSource, />Day Atlas</);
  assert.match(shellSource, / · Editor/);
  assert.match(shellSource, /AUTOMATICA/);
  assert.match(shellSource, /MANUALE/);
  assert.match(shellSource, /NON CREATA/);
  assert.match(shellSource, /Automazione/);
});

test('content workspace uses accessible accordions and the shared editorial quality model', () => {
  assert.match(contentSource, /aria-expanded=\{open\}/);
  assert.match(contentSource, /setOpenSection\(id\)/);
  assert.match(contentSource, /EDITORIAL_SECTIONS\.map/u);
  assert.match(contentSource, /evaluateDailyEditorialQuality\(value,/u);
  assert.match(contentSource, /editorialQualityStateLabel\(sectionQuality\)/u);
  assert.match(contentSource, /Controllo editoriale/u);
  assert.match(contentSource, /Revisione editoriale/u);
  assert.match(mediaSource, /const MEDIA_FIELDS = EDITORIAL_MEDIA_FIELDS/u);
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
  assert.match(mediaSource, /TableCropField/);
  assert.match(editorSource, /Ripristina snapshot/);
  assert.match(editorSource, /Figura da forzare/);
  assert.match(editorSource, /previewFrame/);
});

test('seasonal workspace keeps the catalogue, period controls and real preview surfaces explicit', () => {
  const seasonalSource = readFileSync(new URL('../app/editor/components/SeasonalArtworkEditor.tsx', import.meta.url), 'utf8');
  const seasonalCss = readFileSync(new URL('../app/editor/components/SeasonalArtworkEditor.module.css', import.meta.url), 'utf8');
  assert.match(seasonalSource, /period\.label/);
  assert.match(seasonalSource, /late-autumn/);
  assert.match(seasonalSource, /Catalogo non assegnato/);
  assert.match(seasonalSource, /museumUrl/);
  assert.match(seasonalSource, /imageSourceUrl/);
  assert.match(seasonalSource, /Anteprima Biglietto/);
  assert.match(seasonalSource, /postcardPosition/);
  assert.match(seasonalSource, /editorSeasonalPreview=1/);
  assert.match(seasonalSource, /import \{ getSeason \} from '@\/lib\/date-utils'/);
  assert.match(seasonalSource, /getSeason\(rotationTestDate\)/);
  assert.match(seasonalSource, /getSeasonalArtwork\(rotationSeason, rotationTestDate, config\)/);
  assert.match(seasonalSource, /rotationSeasonLabel/);
  assert.match(seasonalCss, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(seasonalCss, /@media \(max-width: 520px\)/);
});

test('seasonal selected-artwork rotation dates use the reference year and can select the real rotation-test date', () => {
  const seasonalSource = readFileSync(new URL('../app/editor/components/SeasonalArtworkEditor.tsx', import.meta.url), 'utf8');
  assert.match(seasonalSource, /const rotationArtworkId = selectedArtwork\?\.id/);
  assert.match(seasonalSource, /getSeasonalArtworkDatesForYear\(rotationArtworkId, rotationYear, config\)/);
  assert.match(seasonalSource, /Giorno assegnato ·/);
  assert.match(seasonalSource, /aria-pressed=\{rotationTestDate === date\}/);
  assert.match(seasonalSource, /onClick=\{\(\) => setRotationTestDate\(date\)\}/);
  assert.match(seasonalSource, /Opera esclusa dalla rotazione/);
  assert.match(seasonalSource, /Opera non assegnata/);
  assert.match(seasonalSource, /Nessuna data prevista nel/);
});

test('editor uses Day Atlas typography without Segoe UI and keeps compact sizing', () => {
  assert.match(workspaceCss, /--font-instrument-sans/);
  assert.match(workspaceCss, /--font-im-fell-double-pica/);
  assert.match(contentCss, /--font-im-fell-double-pica/);
  assert.match(shellSource, /janeAust\.className/);
  assert.doesNotMatch(`${workspaceCss}\n${contentCss}\n${shellSource}`, /Segoe UI/);
  assert.match(workspaceCss, /font-size: 14px/);
  assert.match(workspaceCss, /grid-template-columns: 208px/);
});
