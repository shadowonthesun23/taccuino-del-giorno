import { isValidIsoDay } from '../public-urls.ts';

export function formatShareDate(date: string): string {
  if (!isValidIsoDay(date)) {
    throw new Error('Data Share non valida.');
  }
  const parsed = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(parsed);
}

export function formatSharePage(index: number, total: number): string {
  return total > 1 ? `${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}` : '';
}
