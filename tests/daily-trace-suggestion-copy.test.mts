import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  formatDailyTraceSuggestionDescription,
  formatDailyTraceSuggestionMetadata,
  formatDailyTraceSuggestionTitle,
  showDailyTraceRelevanceReason,
} from '../app/editor/components/daily-trace-suggestion-copy.ts';

test('the suggestion title loses only a final image extension', () => {
  assert.equal(formatDailyTraceSuggestionTitle('Babi Yar-06-194.jpg'), 'Babi Yar-06-194');
  assert.equal(formatDailyTraceSuggestionTitle('Babi%20Yar_06-194.TIFF'), 'Babi Yar 06-194');
});

test('archival ALL CAPS titles become readable while proper names stay capitalized', () => {
  assert.equal(
    formatDailyTraceSuggestionTitle("ARRIVAL OF BULGARIA'S WHITE FLAG OF SURRENDER AT A BRITISH HEADQUARTERS, 1918.png"),
    "Arrival of Bulgaria's White Flag of Surrender at a British Headquarters, 1918",
  );
});

test('an archival disclaimer is excluded without hiding a following caption', () => {
  const disclaimer = 'For documentary purposes the German Federal Archive often retained the original image captions, which may be erroneous, biased, obsolete or politically extreme.';
  assert.equal(formatDailyTraceSuggestionDescription(disclaimer), '');
  assert.equal(formatDailyTraceSuggestionDescription(`${disclaimer} Münchener Abkommen, Staatschefs.`), 'Münchener Abkommen, Staatschefs.');
});

test('suggestion metadata omits the provider already shown in the header', () => {
  assert.equal(formatDailyTraceSuggestionMetadata('Fotografia', '29 settembre 1938'), 'Fotografia · 29 settembre 1938');
  const component = readFileSync(new URL('../app/editor/components/DailyTraceSuggestions.tsx', import.meta.url), 'utf8');
  assert.match(component, /className=\{styles\.suggestionProvider\}/u);
  assert.match(component, /className=\{styles\.suggestionMeta\}>\{formatDailyTraceSuggestionMetadata\(candidate\.type, candidate\.dateLabel\)\}/u);
});

test('hides an exact-date reason already stated by the badge and selection reason', () => {
  assert.equal(showDailyTraceRelevanceReason(
    'Documento collegato direttamente al 29 settembre 1938',
    'exact-date',
    'Data esatta + evento',
  ), false);
  assert.equal(showDailyTraceRelevanceReason(
    'Documento collegato direttamente al 29 settembre 1938',
    'exact-date',
    'Documento collegato all’evento',
  ), true);
});
