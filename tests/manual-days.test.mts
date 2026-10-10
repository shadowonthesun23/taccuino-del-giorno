import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  evaluateGenerationGuard,
  generationAutomationSettingsWrite,
  generationModeWrite,
  isGenerationAutomationPayload,
  isGenerationMode,
  isGenerationModePayload,
} from '../lib/generation-control.ts';
import {
  buildManualDayUpdate,
  createManualDaySkeleton,
  getRenderableDailyTrace,
  MANUAL_DAY_MUTABLE_FIELDS,
  sanitizeDailyTrace,
  sanitizeManualDayContent,
} from '../lib/manual-day.ts';
import { isExplicitMaintenanceEnabled } from '../lib/maintenance.ts';

test('cron with global automation disabled skips before reading the day or starting generation', async () => {
  let modeReads = 0;
  let generationCalls = 0;
  const result = await evaluateGenerationGuard('cron', '2026-09-21', {
    readAutomationEnabled: async () => false,
    readGenerationMode: async () => {
      modeReads += 1;
      return 'automatic';
    },
  });
  if (result.action === 'proceed') generationCalls += 1;

  assert.deepEqual(result, {
    action: 'skip',
    reason: 'automation-disabled',
    message: 'Generazione automatica disattivata; cron ignorato per 2026-09-21.',
  });
  assert.equal(modeReads, 0);
  assert.equal(generationCalls, 0);
});

test('cron skips a manual day without starting generation', async () => {
  let generationCalls = 0;
  const result = await evaluateGenerationGuard('cron', '2026-09-21', {
    readAutomationEnabled: async () => true,
    readGenerationMode: async () => 'manual',
  });
  if (result.action === 'proceed') generationCalls += 1;

  assert.equal(result.action, 'skip');
  assert.equal(result.action === 'skip' ? result.reason : '', 'manual-day');
  assert.equal(generationCalls, 0);
});

test('cron proceeds normally when automation is on and the day is automatic', async () => {
  const result = await evaluateGenerationGuard('cron', '2026-09-21', {
    readAutomationEnabled: async () => true,
    readGenerationMode: async () => 'automatic',
  });
  assert.deepEqual(result, { action: 'proceed' });
});

test('editor generation returns a conflict for a protected manual day', async () => {
  let automationReads = 0;
  const result = await evaluateGenerationGuard('editor', '2026-09-21', {
    readAutomationEnabled: async () => {
      automationReads += 1;
      return false;
    },
    readGenerationMode: async () => 'manual',
  });

  assert.equal(result.action, 'conflict');
  assert.equal(automationReads, 0, 'global OFF must not gate authorized editor actions');
});

test('manual creation builds a complete safe skeleton and derives data_odierna server-side', () => {
  const skeleton = createManualDaySkeleton('2026-09-21');
  assert.equal(skeleton.generation_mode, 'manual');
  assert.equal(skeleton.data, '2026-09-21');
  assert.equal(skeleton.data_odierna, '21 settembre');
  assert.deepEqual(skeleton.citazione, { testo: '', autore: '', fonte: '' });
  assert.deepEqual(skeleton.avvenimenti, []);
  assert.deepEqual(skeleton.santi, []);
  assert.equal(skeleton.musica.chiave_ricerca, '');
});

test('automatic to manual and manual to automatic updates preserve existing content', () => {
  const existing = {
    autore_giorno: 'Autore preservato',
    opera_giorno: { titolo: 'Opera preservata' },
    foto_autore_url: 'https://example.com/author.jpg',
    generation_mode: 'automatic',
  };
  const manual = { ...existing, ...generationModeWrite('manual') };
  const automatic = { ...manual, ...generationModeWrite('automatic') };

  assert.equal(manual.autore_giorno, existing.autore_giorno);
  assert.deepEqual(manual.opera_giorno, existing.opera_giorno);
  assert.equal(automatic.foto_autore_url, existing.foto_autore_url);
  assert.equal(automatic.generation_mode, 'automatic');
});

test('manual save updates only the explicit editorial fields and preserves media and metadata', () => {
  const update = buildManualDayUpdate('2026-09-21', {
    autore_giorno: '  Autore  ',
    keyword_arte_en: '  quiet light  ',
    opera_giorno: { titolo: 'Non deve entrare' },
    foto_autore_url: 'https://example.com/not-written.jpg',
    editorial_media: { autore: 'not-written' },
  });

  assert.deepEqual(
    Object.keys(update).sort(),
    [...MANUAL_DAY_MUTABLE_FIELDS, 'generation_mode'].sort(),
  );
  assert.equal(update.autore_giorno, 'Autore');
  assert.equal(update.keyword_arte_en, 'quiet light');
  assert.equal('opera_giorno' in update, false);
  assert.equal('foto_autore_url' in update, false);
  assert.equal('editorial_media' in update, false);
});

test('manual save clears the cached artwork when the keyword changes', () => {
  const update = buildManualDayUpdate('2026-09-21', { keyword_arte_en: 'quiet light' }, 'old painting');

  assert.equal(update.keyword_arte_en, 'quiet light');
  assert.equal('opera_giorno' in update ? update.opera_giorno : undefined, null);
});

test('manual save preserves the cached artwork when the keyword is unchanged', () => {
  const update = buildManualDayUpdate('2026-09-21', { keyword_arte_en: 'quiet light' }, '  quiet light  ');

  assert.equal(update.keyword_arte_en, 'quiet light');
  assert.equal('opera_giorno' in update, false);
});

test('manual payload sanitization trims, caps lists, removes unknown fields and rejects client dates', () => {
  const content = sanitizeManualDayContent({
    data_odierna: 'testo client non attendibile',
    autore_giorno: `  ${'a'.repeat(300)}  `,
    avvenimenti: Array.from({ length: 20 }, (_, index) => `  evento ${index}  `),
    santi: Array.from({ length: 7 }, (_, index) => ({ nome: ` Santo ${index} ` })),
    citazione: { testo: '  «testo»  ', autore: 42, fonte: '  fonte  ', extra: 'no' },
  });

  assert.equal(content.autore_giorno.length, 240);
  assert.equal(content.avvenimenti.length, 12);
  assert.equal(content.santi.length, 4);
  assert.deepEqual(content.citazione, { testo: 'testo', autore: '', fonte: 'fonte' });
  assert.equal('data_odierna' in content, false);
  assert.equal('extra' in content.citazione, false);
});

test('daily trace sanitization fails closed for incomplete public values', () => {
  const trace = sanitizeDailyTrace({
    enabled: true,
    title: '  Documento  ',
    imageUrl: 'http://not-allowed.example/image.jpg',
    linkUrl: 'javascript:alert(1)',
    description: ` ${'a'.repeat(1_200)} `,
  });

  assert.deepEqual(trace, {
    enabled: true,
    title: 'Documento',
    type: '',
    dateLabel: '',
    source: '',
    description: 'a'.repeat(1_000),
    imageUrl: '',
    linkUrl: '',
    linkLabel: '',
    credit: '',
  });
  assert.equal(getRenderableDailyTrace({ enabled: true, title: 42 }), null);
  assert.equal(getRenderableDailyTrace({ enabled: false, title: 'Documento' }), null);
  assert.equal(sanitizeDailyTrace({ enabled: true, title: 'Documento', imageUrl: '//unsafe.example/image.jpg' }).imageUrl, '');
  assert.equal(getRenderableDailyTrace({ enabled: true, title: 'Documento' }), null);
  assert.equal(getRenderableDailyTrace({ enabled: true, title: 'Documento', imageUrl: 'https://example.com/document.jpg' })?.title, 'Documento');
});

test('generation_mode accepts only automatic or manual', () => {
  assert.equal(isGenerationMode('automatic'), true);
  assert.equal(isGenerationMode('manual'), true);
  assert.equal(isGenerationMode('locked'), false);
  assert.equal(isGenerationModePayload({ action: 'day-mode', data: '2026-09-21', mode: 'manual' }), true);
  assert.equal(isGenerationModePayload({ action: 'day-mode', data: '2026-09-21', mode: 'locked' }), false);
});

test('global automation payload is narrow and independent from maintenance', () => {
  assert.equal(isGenerationAutomationPayload({ action: 'automation', enabled: false }), true);
  assert.equal(isGenerationAutomationPayload({ action: 'automation', enabled: false, maintenance_enabled: true }), false);
  assert.deepEqual(generationAutomationSettingsWrite(false), {
    id: 'global',
    generation_automation_enabled: false,
  });
  assert.equal(isExplicitMaintenanceEnabled(true), true);
  assert.equal(isExplicitMaintenanceEnabled(false), false);
});

test('new generation-control and manual-day endpoints require the established editor authorization', () => {
  for (const path of [
    '../app/api/editor/generation-control/route.ts',
    '../app/api/editor/manual-day/route.ts',
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /getEditorAuthorization/);
    assert.match(source, /const authorization = await requireEditor\(request\)/);
    assert.ok(source.indexOf('requireEditor(request)') < source.indexOf('createAdminClient()'));
  }
});

test('manual endpoints do not consult the global automation switch', () => {
  const source = readFileSync(new URL('../app/api/editor/manual-day/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /generation_automation_enabled|evaluateGenerationGuard/);
});

test('generation guard executes before Gemini and external editorial retrieval', () => {
  const source = readFileSync(new URL('../app/api/generate/route.ts', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('async function handleGenerate'));
  assert.ok(handler.indexOf('evaluateGenerationGuard') < handler.indexOf('new GoogleGenerativeAI'));
  assert.ok(handler.indexOf('evaluateGenerationGuard') < handler.indexOf('fetchVaticanSaints('));
  assert.ok(handler.indexOf('evaluateGenerationGuard') < handler.indexOf('fetchWikiquoteCandidates('));
  assert.match(handler, /generation_mode: 'automatic'/);
  assert.match(handler, /const finalGenerationMode = await readGenerationMode\(\)/);
});


test('manual days ignore editorial content overrides in the public day API', () => {
  const source = readFileSync(new URL('../app/api/oggi/route.ts', import.meta.url), 'utf8');
  const resolver = readFileSync(new URL('../lib/editorial-day.ts', import.meta.url), 'utf8');
  assert.match(source, /resolvePublishedEditorialDay\(baseData/);
  assert.match(resolver, /row\.generation_mode === 'manual' \? row : applyEditorialContentOverrides\(row, content\)/);
  assert.match(resolver, /row\.generation_mode === 'manual' \? \{\} : content/);
});
