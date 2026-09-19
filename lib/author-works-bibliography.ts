import type { AuthorWork } from './author-works';

export type BibliographicSource = 'openlibrary' | 'googlebooks';

export type BibliographicWorkCandidate = AuthorWork & {
  authorNames: string[];
  source: BibliographicSource;
};

const NON_PRIMARY_WORK_TERMS = [
  'audiobook',
  'audio book',
  'critical essays',
  'critica',
  'guida alla lettura',
  'riassunto',
  'study guide',
  'summary',
];

export function normalizeBibliographicText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('it')
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizedAuthorVariants(value: string) {
  const normalized = normalizeBibliographicText(value);
  const commaParts = value.split(',').map((part) => normalizeBibliographicText(part)).filter(Boolean);
  return new Set([
    normalized,
    commaParts.length === 2 ? `${commaParts[1]} ${commaParts[0]}` : normalized,
  ]);
}

export function bibliographicAuthorsMatch(expected: string, actual: string) {
  const expectedVariants = normalizedAuthorVariants(expected);
  return [...normalizedAuthorVariants(actual)].some((variant) => expectedVariants.has(variant));
}

export function bibliographicTitleScore(expected: string, actual: string) {
  const expectedTitle = normalizeBibliographicText(expected);
  const actualTitle = normalizeBibliographicText(actual);
  if (!expectedTitle || !actualTitle) return 0;
  if (expectedTitle === actualTitle) return 1;

  const expectedTokens = new Set(expectedTitle.split(' '));
  const actualTokens = new Set(actualTitle.split(' '));
  const sharedTokens = [...expectedTokens].filter((token) => actualTokens.has(token)).length;
  const unionSize = new Set([...expectedTokens, ...actualTokens]).size;
  return unionSize > 0 ? sharedTokens / unionSize : 0;
}

export function isLikelyPrimaryWork(title: string) {
  const normalizedTitle = normalizeBibliographicText(title);
  return !NON_PRIMARY_WORK_TERMS.some((term) => normalizedTitle.includes(term));
}

function publicationYear(candidate: BibliographicWorkCandidate) {
  const parsed = Number.parseInt(candidate.year ?? '', 10);
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function candidateQuality(candidate: BibliographicWorkCandidate) {
  return (candidate.cover ? 2 : 0)
    + (candidate.description || candidate.sourceDescription ? 1 : 0)
    + (candidate.openLibraryWorkId || candidate.googleBooksId ? 1 : 0);
}

function enrichCandidate(
  primary: BibliographicWorkCandidate,
  supplement: BibliographicWorkCandidate,
): BibliographicWorkCandidate {
  return {
    ...primary,
    cover: primary.cover ?? supplement.cover,
    sourceDescription: primary.sourceDescription ?? supplement.sourceDescription,
    openLibraryCoverId: primary.openLibraryCoverId ?? supplement.openLibraryCoverId,
    isbn10: primary.isbn10 ?? supplement.isbn10,
    isbn13: primary.isbn13 ?? supplement.isbn13,
    googleBooksId: primary.googleBooksId ?? supplement.googleBooksId,
  };
}

export function deduplicateBibliographicWorks(candidates: BibliographicWorkCandidate[]) {
  const byTitle = new Map<string, BibliographicWorkCandidate>();

  for (const candidate of candidates) {
    const titleKey = normalizeBibliographicText(candidate.title);
    const previous = byTitle.get(titleKey);
    if (!previous) {
      byTitle.set(titleKey, candidate);
      continue;
    }

    const candidateYear = publicationYear(candidate);
    const previousYear = publicationYear(previous);
    if (
      candidateYear < previousYear
      || (candidateYear === previousYear && candidateQuality(candidate) > candidateQuality(previous))
    ) {
      byTitle.set(titleKey, enrichCandidate(candidate, previous));
    } else {
      byTitle.set(titleKey, enrichCandidate(previous, candidate));
    }
  }

  return [...byTitle.values()];
}

export function selectBestBibliographicMatch(
  targetTitle: string,
  targetAuthor: string,
  candidates: BibliographicWorkCandidate[],
) {
  return candidates
    .filter((candidate) => (
      isLikelyPrimaryWork(candidate.title)
      && candidate.authorNames.some((author) => bibliographicAuthorsMatch(targetAuthor, author))
      && bibliographicTitleScore(targetTitle, candidate.title) >= 0.8
    ))
    .sort((left, right) => {
      const titleDifference = bibliographicTitleScore(targetTitle, right.title)
        - bibliographicTitleScore(targetTitle, left.title);
      if (titleDifference !== 0) return titleDifference;
      const yearDifference = publicationYear(left) - publicationYear(right);
      if (yearDifference !== 0) return yearDifference;
      return candidateQuality(right) - candidateQuality(left);
    })[0];
}
