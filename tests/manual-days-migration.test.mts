import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration = readFileSync(
  new URL('../supabase/migrations/20260919084101_add_manual_day_generation_controls.sql', import.meta.url),
  'utf8',
);

test('manual-day migration is idempotent and adds only the two requested controls', () => {
  assert.match(migration, /add column if not exists generation_automation_enabled boolean not null default true/);
  assert.match(migration, /add column if not exists generation_mode text not null default 'automatic'/);
  assert.match(migration, /check \(generation_mode in \('automatic', 'manual'\)\)/);
  assert.match(migration, /if not exists/);
  assert.doesNotMatch(migration, /create table|drop table|delete from|update public\./i);
});
