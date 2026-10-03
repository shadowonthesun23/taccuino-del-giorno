export type EditorDayIndexItem = { data: string; autore_giorno: string };

export function isEditorNavigationDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function normalizeEditorAuthor(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('it').trim().replace(/\s+/gu, ' ');
}

export function searchEditorDays(days: EditorDayIndexItem[], query: string, limit = 8) {
  const normalized = normalizeEditorAuthor(query);
  if (!normalized) return [];
  return days.filter((day) => normalizeEditorAuthor(day.autore_giorno).includes(normalized))
    .sort((a, b) => b.data.localeCompare(a.data)).slice(0, limit);
}

export function editorDateLabel(date: string) {
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T12:00:00Z`));
}

export function editorMonthLabel(month: string) {
  return new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T12:00:00Z`));
}

export function editorMonthDays(month: string) {
  const first = new Date(`${month}-01T12:00:00Z`);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return {
    offset: (first.getUTCDay() + 6) % 7,
    days: Array.from({ length: last.getUTCDate() }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`),
  };
}

export function moveEditorDay(date: string, amount: number) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + amount);
  if (next.getUTCFullYear() < 1) return '0001-01-01';
  if (next.getUTCFullYear() > 9999) return '9999-12-31';
  return next.toISOString().slice(0, 10);
}

export function moveEditorMonth(date: string, amount: number) {
  const next = new Date(`${date}T12:00:00Z`);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + amount);
  if (next.getUTCFullYear() < 1) return '0001-01-01';
  if (next.getUTCFullYear() > 9999) return '9999-12-31';
  const month = next.toISOString().slice(0, 7);
  return `${month}-${String(Math.min(day, editorMonthDays(month).days.length)).padStart(2, '0')}`;
}
