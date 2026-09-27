function normalize(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFKD').replace(/[\u0300-\u036f]/gu, '')
      .toLocaleLowerCase('it-IT').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    : '';
}

const INVALID_AUTHORS = new Set([
  'anonimo', 'anonima', 'anonymous', 'unknown', 'sconosciuto', 'sconosciuta',
  'autore sconosciuto', 'autrice sconosciuta', 'autore ignoto', 'autrice ignota',
  'tradizionale', 'tradizione popolare', 'tradizione orale', 'vari', 'varie',
  'autori vari', 'autrici varie', 'vari autori', 'anon',
]);
const LITURGICAL_TITLES = new Set([
  'padre nostro', 'pater noster', 'ave maria', 'credo', 'gloria', 'salve regina',
]);

export function isEligiblePoemIdentity(author: unknown, source: unknown): boolean {
  const authorKey = normalize(author);
  const sourceKey = normalize(source);
  return Boolean(authorKey && !INVALID_AUTHORS.has(authorKey) && !LITURGICAL_TITLES.has(sourceKey));
}
