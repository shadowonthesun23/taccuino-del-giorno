export function normalizeAuthorWorkIsbn(value: unknown, kind: 'isbn10' | 'isbn13'): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim().toUpperCase();
  if (!/^[0-9X\s-]+$/u.test(raw)) return undefined;
  const isbn = raw.replace(/[\s-]/gu, '');
  if (kind === 'isbn10') {
    if (!/^\d{9}[\dX]$/u.test(isbn)) return undefined;
    const sum = [...isbn].reduce((total, digit, index) => (
      total + (digit === 'X' ? 10 : Number(digit)) * (10 - index)
    ), 0);
    return sum % 11 === 0 ? isbn : undefined;
  }
  if (!/^\d{13}$/u.test(isbn)) return undefined;
  const sum = [...isbn.slice(0, 12)].reduce((total, digit, index) => (
    total + Number(digit) * (index % 2 === 0 ? 1 : 3)
  ), 0);
  return (10 - sum % 10) % 10 === Number(isbn[12]) ? isbn : undefined;
}

export function hasInvalidAuthorWorkIsbn(works: readonly unknown[]) {
  return works.some((work) => {
    if (!work || typeof work !== 'object') return false;
    const entry = work as { isbn10?: unknown; isbn13?: unknown };
    return Boolean(typeof entry.isbn10 === 'string' && entry.isbn10.trim() && !normalizeAuthorWorkIsbn(entry.isbn10, 'isbn10'))
      || Boolean(typeof entry.isbn13 === 'string' && entry.isbn13.trim() && !normalizeAuthorWorkIsbn(entry.isbn13, 'isbn13'));
  });
}
