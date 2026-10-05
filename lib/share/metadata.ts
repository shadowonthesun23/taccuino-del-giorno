export function formatShareDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date) || !Number.isFinite(parsed.getTime())
    || parsed.toISOString().split('T')[0] !== date) {
    throw new Error('Data Share non valida.');
  }
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(parsed);
}

export function formatSharePage(index: number, total: number): string {
  return `${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
}
