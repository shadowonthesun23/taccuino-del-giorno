import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { exportEditorialDossier, parseEditorialDossier, activateEditorialDossier } from '../lib/editorial-dossier.ts';

const date = '2026-10-02';
const input = () => ({ schemaVersion: 1, date, theme: 'Misericordia insondabile', content: {
  autore_giorno: ' Graham Greene ', citazione: { testo: '«Non puoi immaginare, figlia mia.»', autore: 'Graham Greene', fonte: 'Opera' },
  bibbia: { testo: 'Testo', fonte: 'Lc 15', nota: 'Nota' },
  traccia_giorno: { enabled: true, title: 'Traccia', imageUrl: 'https://example.org/image.jpg', linkUrl: 'https://example.org/page', linkLabel: 'Leggi', credit: 'Archivio' },
  editorial_media: { autore: 'secret' }, annotation: 'private', apiKey: 'secret',
} });
const parse = () => parseEditorialDossier(JSON.stringify(input()), date);

test('UI requires a separate confirmation before activation and reports active unsaved state', () => {
  const component = readFileSync(new URL('../app/editor/components/EditorialDossierPanel.tsx', import.meta.url), 'utf8');
  const confirmation = component.indexOf('if (!confirming) { setConfirming(true); return; }');
  assert.ok(confirmation > 0 && confirmation < component.indexOf('await onUse(pending)'));
  assert.match(component, /Attivare questo dossier per il/);
  assert.match(component, /Dossier attivo/);
  assert.match(component, /modifiche non salvate/);
  assert.match(component, /const activeState = active && !pending/);
  assert.match(component, /activeState \? <\>/);
  assert.match(component, /!active \? <div className=\{styles\.dossierActivation\}/);
  assert.match(component, /dossierCompactMetadata/);
  assert.doesNotMatch(component, />Salva<|handleSave/);
});

test('ready trace messaging uses renderability and collapses provider diagnostics', () => {
  const component = readFileSync(new URL('../app/editor/components/DailyTraceSuggestions.tsx', import.meta.url), 'utf8');
  assert.match(component, /Boolean\(getRenderableDailyTrace\(trace\)\)/);
  assert.match(component, /La Traccia selezionata è già pronta/);
  assert.match(component, /!\(hasApprovedTrace && status === 'ready' && candidates.length === 0\)/);
  assert.match(component, /<details[^>]+open=\{hasApprovedTrace \? undefined : true\}/);
});

test('V1 imports sanitized content, Bible and complete trace links without technical data', () => {
  const dossier = parse();
  assert.equal(dossier.content.autore_giorno, 'Graham Greene');
  assert.equal(dossier.content.citazione.testo, 'Non puoi immaginare, figlia mia.');
  assert.deepEqual(dossier.content.bibbia, input().content.bibbia);
  assert.equal(dossier.content.traccia_giorno?.imageUrl, input().content.traccia_giorno.imageUrl);
  assert.equal(dossier.content.traccia_giorno?.linkUrl, input().content.traccia_giorno.linkUrl);
  assert.equal(dossier.content.traccia_giorno?.credit, 'Archivio');
  assert.equal('editorial_media' in dossier.content, false);
  assert.equal('annotation' in dossier.content, false);
  assert.equal('apiKey' in dossier.content, false);
});
test('rejects invalid JSON, date mismatch, invalid date, schema and missing content', () => {
  assert.throws(() => parseEditorialDossier('{', date), /JSON/);
  assert.throws(() => parseEditorialDossier(JSON.stringify(input()), '2026-10-03'), /diversa/);
  for (const patch of [{ date: '2026-02-30' }, { schemaVersion: 2 }, { content: null }, { content: [] }]) {
    assert.throws(() => parseEditorialDossier(JSON.stringify({ ...input(), ...patch }), date));
  }
});
test('sanitizes unsafe trace images and content types', () => {
  const value = input();
  value.content.traccia_giorno.imageUrl = 'data:image/png;base64,AAAA';
  const dossier = parseEditorialDossier(JSON.stringify(value), date);
  assert.equal(dossier.content.traccia_giorno?.imageUrl, '');
});
test('export and reimport preserve all sanitized content and one top-level theme', () => {
  const dossier = parse();
  const json = exportEditorialDossier(date, dossier.content);
  assert.deepEqual(parseEditorialDossier(json, date), dossier);
  assert.equal(JSON.parse(json).content.tema_guida, undefined);
  assert.equal(dossier.content.tema_guida, dossier.theme);
  assert.equal(parseEditorialDossier(exportEditorialDossier(date, { ...dossier.content, tema_guida: null }), date).theme, '');
});

test('legacy V1 without theme imports without an invented title', () => {
  const legacy: Partial<ReturnType<typeof input>> = input();
  delete legacy.theme;
  const dossier = parseEditorialDossier(JSON.stringify(legacy), date);
  assert.equal(dossier.theme, '');
  assert.equal(dossier.content.tema_guida, null);
});

test('top-level theme wins over a conflicting content title, and edits drive export', () => {
  const dossier = parseEditorialDossier(JSON.stringify({ ...input(), theme: ' “Le radici e l’universale” ',
    content: { ...input().content, tema_guida: 'Titolo obsoleto' } }), date);
  assert.equal(dossier.content.tema_guida, 'Le radici e l’universale');
  const edited = { ...dossier.content, tema_guida: "L’arte di inventare il vero" };
  assert.equal(JSON.parse(exportEditorialDossier(date, edited)).theme, edited.tema_guida);
});
test('import is local: UI import handler only parses and sets preview; helper has no DB or mode writes', () => {
  const component = readFileSync(new URL('../app/editor/components/EditorialDossierPanel.tsx', import.meta.url), 'utf8');
  const handler = component.slice(component.indexOf('function importJson'), component.indexOf('function download'));
  assert.match(handler, /setPending\(parseEditorialDossier/);
  assert.doesNotMatch(handler, /fetch|onUse|setGenerationMode/);
  const helper = readFileSync(new URL('../lib/editorial-dossier.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(helper, /fetch\(|supabase|generation_mode/);
});
test('explicit use protects automatic day then applies draft, without saving', async () => {
  const calls: string[] = [];
  await activateEditorialDossier(parse(), date, false, async () => { calls.push('protect'); return true; }, content => {
    calls.push('draft'); assert.deepEqual(content, parse().content);
  });
  assert.deepEqual(calls, ['protect', 'draft']);
});
test('manual day skips protection; failed protection or mismatched date cannot apply draft', async () => {
  let applications = 0;
  await activateEditorialDossier(parse(), date, true, async () => { throw new Error('unexpected'); }, () => applications++);
  assert.equal(applications, 1);
  assert.equal(await activateEditorialDossier(parse(), date, false, async () => false, () => applications++), false);
  await assert.rejects(activateEditorialDossier(parse(), '2026-10-03', false, async () => true, () => applications++));
  assert.equal(applications, 1);
});
