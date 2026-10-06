export type PoemHistoryRecord = {
  data?: unknown;
  poesia?: {
    autore?: unknown;
    fonte?: unknown;
    testo?: unknown;
    nota?: unknown;
  } | null;
};

export const POEM_AUTHOR_COOLDOWN_DAYS = 14;
export const POEM_WORK_COOLDOWN_DAYS = 45;

function getText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function normalizePoemText(value: unknown): string {
  return getText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isRecentPoemRepeat(
  poemText: unknown,
  records: PoemHistoryRecord[] | null,
): boolean {
  const poemKey = normalizePoemText(poemText);
  if (!poemKey) return false;

  return (records ?? []).slice(0, POEM_WORK_COOLDOWN_DAYS).some((record) => (
    normalizePoemText(record.poesia?.testo) === poemKey
  ));
}

export function isRecentPoemAuthorRepeat(
  author: unknown,
  records: PoemHistoryRecord[] | null,
  window = POEM_AUTHOR_COOLDOWN_DAYS,
): boolean {
  const authorKey = normalizePoemText(author);
  if (!authorKey) return false;

  return (records ?? []).slice(0, window).some((record) => (
    normalizePoemText(record.poesia?.autore) === authorKey
  ));
}

export function isRecentPoemWorkRepeat(
  author: unknown,
  source: unknown,
  records: PoemHistoryRecord[] | null,
  window = POEM_WORK_COOLDOWN_DAYS,
): boolean {
  const authorKey = normalizePoemText(author);
  const sourceKey = normalizePoemText(source);
  if (!authorKey || !sourceKey) return false;

  return (records ?? []).slice(0, window).some((record) => (
    normalizePoemText(record.poesia?.autore) === authorKey
    && normalizePoemText(record.poesia?.fonte) === sourceKey
  ));
}

export function formatRecentPoemExclusions(records: PoemHistoryRecord[] | null): string {
  const recentAuthors = new Map<string, string>();
  for (const record of (records ?? []).slice(0, POEM_AUTHOR_COOLDOWN_DAYS)) {
    const author = getText(record.poesia?.autore);
    const key = normalizePoemText(author);
    if (key && author) recentAuthors.set(key, author);
  }

  const recentWorks = new Map<string, string>();
  for (const record of (records ?? []).slice(0, POEM_WORK_COOLDOWN_DAYS)) {
    const author = getText(record.poesia?.autore);
    const source = getText(record.poesia?.fonte);
    const text = getText(record.poesia?.testo);
    const workKey = normalizePoemText(`${author} ${source}`) || normalizePoemText(text);
    if (!workKey) continue;
    const excerpt = text.replace(/\s+/gu, ' ').slice(0, 100);
    const label = [author, source, excerpt ? `incipit: ${excerpt}` : '']
      .filter(Boolean)
      .join(' — ');
    recentWorks.set(workKey, label);
  }

  const lines: string[] = [];
  if (recentAuthors.size) {
    lines.push(`AUTORI USATI NEGLI ULTIMI ${POEM_AUTHOR_COOLDOWN_DAYS} GIORNI — evita di riproporli finché esistono alternative valide:`);
    lines.push(...[...recentAuthors.values()].map((author) => `- ${author}`));
  }
  if (recentWorks.size) {
    lines.push(`OPERE USATE NEGLI ULTIMI ${POEM_WORK_COOLDOWN_DAYS} GIORNI — non ripetere la stessa opera:`);
    lines.push(...[...recentWorks.values()].map((work) => `- ${work}`));
  }
  return lines.join('\n');
}
