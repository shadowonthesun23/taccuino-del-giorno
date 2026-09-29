import type { AuthorWork } from './author-works.ts';
import { AUTHOR_WORKS_MAX_WORKS } from './author-works.ts';

export type BibliographicSource = 'openlibrary' | 'googlebooks';

export type BibliographicWorkCandidate = AuthorWork & {
  authorNames: string[];
  source: BibliographicSource;
  localizationSource?: 'cache' | 'live' | 'none';
  wikidataWorkId?: string;
  identityIsbns?: string[];
  titleAliases?: string[];
  editionCount?: number;
  authorCount?: number;
};

export function hasItalianEdition(candidate: BibliographicWorkCandidate): boolean {
  return Boolean(candidate.localizedTitle?.trim());
}

export type OpenLibraryEditionEvidence = {
  key?: string;
  title?: string;
  language?: string[];
  cover_i?: number;
  isbn?: string[];
};

export type OpenLibraryWorkEvidence = {
  key?: string;
  title?: string;
  author_name?: string[];
  author_key?: string[];
  first_publish_year?: number;
  publish_year?: number[];
  publish_date?: string[];
  language?: string[];
  cover_i?: number;
  isbn?: string[];
  editions?: { docs?: OpenLibraryEditionEvidence[] };
  edition_count?: number;
};

export type OpenLibraryAuthorWorkEvidence = {
  key?: string;
  title?: string;
  first_publish_date?: string;
  covers?: number[];
  authors?: Array<{ author?: { key?: string } }>;
};

const NON_PRIMARY_WORK_TERMS = [
  'audiobook',
  'audio book',
  'annotated',
  'critical essays',
  'critical perspective',
  'critical study',
  'critica',
  ' complete',
  'guida alla lettura',
  'illustrated',
  'riassunto',
  'study guide',
  'summary',
  'sparknotes',
  'volume i',
  'volume ii',
  'volume iii',
];

const TITLE_IDENTITY_STOPWORDS = new Set([
  'a', 'an', 'the',
  'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una',
  'del', 'dello', 'della', 'dei', 'degli', 'delle', 'di',
]);

const ITALIAN_LANGUAGE_CODES = new Set(['it', 'ita']);
const OPEN_LIBRARY_COVERS = 'https://covers.openlibrary.org';

function titleCaseCatalogueTitle(value: string) {
  return value.split(/(\s+)/).map((word, index) => {
    if (!word.trim()) return word;
    const lower = word.toLocaleLowerCase('en');
    if (index > 0 && ['a', 'an', 'the', 'of', 'and', 'in', 'to'].includes(lower)) return lower;
    return `${word.charAt(0).toLocaleUpperCase('en')}${word.slice(1).toLocaleLowerCase('en')}`;
  }).join('');
}

export function canonicalizeBibliographicTitle(value: string, languageCodes: string[] = []) {
  const trimmed = value.trim().replace(/\\'/gu, '’').replace(/\s*\.{3,}$/u, '');
  const trailingArticle = trimmed.match(/^(.+),\s*(the|a|an)$/i);
  if (trailingArticle) {
    const article = trailingArticle[2].charAt(0).toLocaleUpperCase('en')
      + trailingArticle[2].slice(1).toLocaleLowerCase('en');
    return `${article} ${trailingArticle[1].trim()}`;
  }
  if (!languageCodes.includes('eng')) return trimmed;
  const words = trimmed.split(/\s+/);
  const hasUnexpectedUppercase = words.slice(1).some((word) => /[A-Z]/.test(word));
  return !hasUnexpectedUppercase && words.length > 1 ? titleCaseCatalogueTitle(trimmed) : trimmed;
}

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
  return !title.includes(';')
    && !NON_PRIMARY_WORK_TERMS.some((term) => normalizedTitle.includes(term));
}

export function isPlausiblePublicationYear(year: string | undefined, birthDate: string | undefined) {
  if (!year) return true;
  const publicationYear = Number.parseInt(year, 10);
  if (!Number.isFinite(publicationYear) || publicationYear > new Date().getFullYear()) return false;
  if (!birthDate) return publicationYear > 0;
  const birthYear = Number.parseInt(birthDate.match(/\d{4}/)?.[0] ?? '', 10);
  if (!Number.isFinite(birthYear)) return true;
  return publicationYear >= birthYear + 10;
}

function yearFromUnknown(value: unknown) {
  const match = String(value ?? '').match(/(?:^|\D)(\d{4})(?:\D|$)/);
  if (!match) return undefined;
  const year = Number.parseInt(match[1], 10);
  return Number.isFinite(year) ? year : undefined;
}

export function resolveOriginalPublicationYear({
  firstPublishYear,
  publishYears = [],
  publishDates = [],
  birthDate,
}: {
  firstPublishYear?: number;
  publishYears?: number[];
  publishDates?: string[];
  birthDate?: string;
}) {
  const plausible = (year: number | undefined): year is number => (
    year !== undefined && isPlausiblePublicationYear(String(year), birthDate)
  );
  const dateYears = publishDates.map(yearFromUnknown).filter(plausible);
  const aggregateYears = publishYears.map(yearFromUnknown).filter(plausible);
  const indexedYear = plausible(firstPublishYear) ? firstPublishYear : undefined;
  const allYears = [...dateYears, ...aggregateYears, ...(indexedYear ? [indexedYear] : [])];
  if (allYears.length === 0) return undefined;

  const earliest = Math.min(...allYears);
  const earlyWindowEnd = earliest + 2;
  const earlyDateCounts = new Map<number, number>();
  for (const year of dateYears) {
    if (year > earlyWindowEnd) continue;
    earlyDateCounts.set(year, (earlyDateCounts.get(year) ?? 0) + 1);
  }

  if (earlyDateCounts.size > 0) {
    return String([...earlyDateCounts.entries()].sort((left, right) => (
      right[1] - left[1] || left[0] - right[0]
    ))[0][0]);
  }
  if (indexedYear !== undefined) return String(indexedYear);
  return String(earliest);
}

function cleanOpenLibraryId(value: string | undefined) {
  return value?.replace(/^\/(?:authors|works|books)\//, '');
}

function normalizeIsbn(value: string) {
  return value.replace(/[^0-9X]/gi, '').toUpperCase();
}

function isbnPair(isbns: string[] = []) {
  const normalized = isbns.map(normalizeIsbn);
  return {
    isbn10: normalized.find((isbn) => /^[0-9X]{10}$/.test(isbn)),
    isbn13: normalized.find((isbn) => /^\d{13}$/.test(isbn)),
  };
}

function slugify(value: string) {
  return normalizeBibliographicText(value).replace(/\s+/g, '-');
}

function isItalianEdition(edition: OpenLibraryEditionEvidence) {
  return edition.language?.some((language) => ITALIAN_LANGUAGE_CODES.has(language.toLocaleLowerCase('en')));
}

function titlesAreMinorCatalogueVariants(left: string, right: string) {
  const normalizedLeft = normalizeBibliographicText(left);
  const normalizedRight = normalizeBibliographicText(right);
  return normalizedLeft === normalizedRight
    || normalizedLeft === `${normalizedRight}s`
    || normalizedRight === `${normalizedLeft}s`;
}

export function normalizeOpenLibraryWork(
  document: OpenLibraryWorkEvidence,
  birthDate?: string,
): BibliographicWorkCandidate | null {
  const catalogueTitle = document.title?.trim();
  const workId = cleanOpenLibraryId(document.key);
  const authorNames = document.author_name?.filter(Boolean) ?? [];
  if (!catalogueTitle || !workId || authorNames.length === 0) return null;

  const editions = document.editions?.docs ?? [];
  const italianEdition = editions.find((edition) => edition.title?.trim() && isItalianEdition(edition));
  const canonicalEditionTitle = editions.find((edition) => (
    edition.title?.trim()
    && !isItalianEdition(edition)
    && titlesAreMinorCatalogueVariants(catalogueTitle, edition.title)
  ))?.title?.trim();
  const originalLanguage = document.language
    ?? editions.find((edition) => edition.language?.length)?.language
    ?? [];
  const originalTitle = canonicalizeBibliographicTitle(
    canonicalEditionTitle ?? catalogueTitle,
    originalLanguage,
  );
  const localizedTitle = italianEdition?.title?.trim();
  const coverId = Number.isFinite(italianEdition?.cover_i)
    ? italianEdition?.cover_i
    : Number.isFinite(document.cover_i) ? document.cover_i : undefined;
  const identityIsbns = [...new Set([
    ...(document.isbn ?? []),
    ...editions.flatMap((edition) => edition.isbn ?? []),
  ].map(normalizeIsbn).filter(Boolean))];
  const preferredIsbns = [...(italianEdition?.isbn ?? []), ...(document.isbn ?? [])];

  return {
    id: `${slugify(originalTitle)}-${workId.toLocaleLowerCase('en')}`,
    title: localizedTitle ?? originalTitle,
    originalTitle,
    localizedTitle,
    year: resolveOriginalPublicationYear({
      firstPublishYear: document.first_publish_year,
      publishYears: document.publish_year,
      publishDates: document.publish_date,
      birthDate,
    }),
    cover: coverId
      ? `${OPEN_LIBRARY_COVERS}/b/id/${coverId}-L.jpg?default=false`
      : undefined,
    openLibraryWorkId: workId,
    openLibraryCoverId: coverId,
    ...isbnPair(preferredIsbns),
    authorNames,
    identityIsbns,
    titleAliases: [...new Set([
      originalTitle,
      ...editions.map((edition) => edition.title?.trim()).filter((title): title is string => Boolean(title)),
    ])],
    source: 'openlibrary',
    editionCount: document.edition_count,
    authorCount: document.author_key?.length,
  };
}

export function normalizeOpenLibraryAuthorWork(
  document: OpenLibraryAuthorWorkEvidence,
  authorName: string,
  birthDate?: string,
) {
  const year = document.first_publish_date?.match(/\b\d{4}\b/u)?.[0];
  return normalizeOpenLibraryWork({
    key: document.key,
    title: document.title,
    author_name: [authorName],
    first_publish_year: year ? Number(year) : undefined,
    cover_i: document.covers?.find((cover) => Number.isInteger(cover) && cover > 0),
    author_key: document.authors?.map((entry) => entry.author?.key?.replace('/authors/', '') ?? '').filter(Boolean),
  }, birthDate);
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
  const supplementIsExplicitLocalizedEdition = supplement.localizedTitle
    && normalizeBibliographicText(supplement.localizedTitle) === normalizeBibliographicText(supplement.originalTitle ?? '');
  const localizedTitle = supplementIsExplicitLocalizedEdition
    ? supplement.localizedTitle
    : primary.localizedTitle ?? supplement.localizedTitle;
  const originalTitle = primary.originalTitle ?? supplement.originalTitle;
  const supplementHasPreferredItalianEdition = Boolean(supplement.localizedTitle && !primary.localizedTitle);
  const authorCounts = [primary.authorCount, supplement.authorCount]
    .filter((count): count is number => typeof count === 'number' && Number.isFinite(count) && count > 0);
  return {
    ...primary,
    title: localizedTitle ?? originalTitle ?? primary.title,
    originalTitle,
    localizedTitle,
    cover: supplementHasPreferredItalianEdition ? supplement.cover ?? primary.cover : primary.cover ?? supplement.cover,
    sourceDescription: primary.sourceDescription ?? supplement.sourceDescription,
    openLibraryCoverId: primary.openLibraryCoverId ?? supplement.openLibraryCoverId,
    isbn10: supplementHasPreferredItalianEdition ? supplement.isbn10 ?? primary.isbn10 : primary.isbn10 ?? supplement.isbn10,
    isbn13: supplementHasPreferredItalianEdition ? supplement.isbn13 ?? primary.isbn13 : primary.isbn13 ?? supplement.isbn13,
    googleBooksId: primary.googleBooksId ?? supplement.googleBooksId,
    editionCount: Math.max(primary.editionCount ?? 0, supplement.editionCount ?? 0) || undefined,
    authorCount: authorCounts.length ? Math.min(...authorCounts) : undefined,
    identityIsbns: [...new Set([
      ...(primary.identityIsbns ?? []),
      ...(supplement.identityIsbns ?? []),
    ])],
    titleAliases: [...new Set([
      ...(primary.titleAliases ?? []),
      ...(supplement.titleAliases ?? []),
    ])],
  };
}

function identityTitle(value: string) {
  return normalizeBibliographicText(value)
    .split(' ')
    .filter((token) => !TITLE_IDENTITY_STOPWORDS.has(token))
    .map((token) => {
      if (token.endsWith('men') && token.length >= 3) return `${token.slice(0, -3)}man`;
      if (token.endsWith('s') && token.length > 4) return token.slice(0, -1);
      return token;
    })
    .join(' ');
}

function candidateTitles(candidate: BibliographicWorkCandidate) {
  return [...new Set([
    candidate.title,
    candidate.originalTitle,
    candidate.localizedTitle,
    ...(candidate.titleAliases ?? []),
  ].filter((title): title is string => Boolean(title)))];
}

function titlesRepresentSameWork(left: string, right: string) {
  const normalizedLeft = normalizeBibliographicText(left);
  const normalizedRight = normalizeBibliographicText(right);
  if (!normalizedLeft || !normalizedRight) return false;
  if (normalizedLeft === normalizedRight) return true;
  if (
    normalizedLeft.replaceAll(' ', '') === normalizedRight.replaceAll(' ', '')
    && normalizedLeft.replaceAll(' ', '').length >= 8
  ) return true;

  const identityLeft = identityTitle(left);
  const identityRight = identityTitle(right);
  return identityLeft === identityRight && identityLeft.split(' ').length >= 2;
}

function candidatesShareAuthor(left: BibliographicWorkCandidate, right: BibliographicWorkCandidate) {
  return left.authorNames.some((leftAuthor) => (
    right.authorNames.some((rightAuthor) => bibliographicAuthorsMatch(leftAuthor, rightAuthor))
  ));
}

function candidatesRepresentSameWork(
  left: BibliographicWorkCandidate,
  right: BibliographicWorkCandidate,
) {
  if (
    left.openLibraryWorkId
    && right.openLibraryWorkId
    && left.openLibraryWorkId.toLocaleLowerCase('en') === right.openLibraryWorkId.toLocaleLowerCase('en')
  ) return true;
  if (left.googleBooksId && left.googleBooksId === right.googleBooksId) return true;
  if (!candidatesShareAuthor(left, right)) return false;

  const leftIsbns = new Set((left.identityIsbns ?? [left.isbn10, left.isbn13])
    .filter((isbn): isbn is string => Boolean(isbn))
    .map(normalizeIsbn));
  const sharesIsbn = (right.identityIsbns ?? [right.isbn10, right.isbn13])
    .filter((isbn): isbn is string => Boolean(isbn))
    .map(normalizeIsbn)
    .some((isbn) => leftIsbns.has(isbn));
  if (sharesIsbn) return true;

  return candidateTitles(left).some((leftTitle) => (
    candidateTitles(right).some((rightTitle) => titlesRepresentSameWork(leftTitle, rightTitle))
  ));
}

export function deduplicateBibliographicWorks(candidates: BibliographicWorkCandidate[]) {
  const groups: BibliographicWorkCandidate[][] = [];
  for (const candidate of candidates) {
    const matchingGroups = groups.filter((group) => (
      group.some((member) => candidatesRepresentSameWork(member, candidate))
    ));
    if (matchingGroups.length === 0) {
      groups.push([candidate]);
      continue;
    }

    const primaryGroup = matchingGroups[0];
    primaryGroup.push(candidate);
    for (const extraGroup of matchingGroups.slice(1)) {
      primaryGroup.push(...extraGroup);
      groups.splice(groups.indexOf(extraGroup), 1);
    }
  }

  return groups.map((group) => {
    const [primary, ...supplements] = [...group].sort((left, right) => (
      irregularPluralPreference(right) - irregularPluralPreference(left)
      || publicationYear(left) - publicationYear(right)
      || candidateQuality(right) - candidateQuality(left)
    ));
    return supplements.reduce(
      (enriched, supplement) => enrichCandidate(enriched, supplement),
      primary,
    );
  });
}

function irregularPluralPreference(candidate: BibliographicWorkCandidate) {
  return candidateTitles(candidate).some((title) => (
    normalizeBibliographicText(title).split(' ').some((token) => token.endsWith('men'))
  )) ? 1 : 0;
}

function hasRedundantOmnibusTitle(candidate: BibliographicWorkCandidate) {
  return normalizeBibliographicText(candidate.originalTitle ?? candidate.title)
    .includes('to the ends of the earth');
}

export function removeRedundantOmnibusWorks(candidates: BibliographicWorkCandidate[]) {
  return candidates.filter((candidate) => {
    if (!hasRedundantOmnibusTitle(candidate) || !candidate.year) return true;
    const year = Number.parseInt(candidate.year, 10);
    const earlierWorks = candidates.filter((other) => {
      if (other === candidate || !other.year || !candidatesShareAuthor(candidate, other)) return false;
      const otherYear = Number.parseInt(other.year, 10);
      return Number.isFinite(otherYear) && otherYear < year && isLikelyPrimaryWork(other.title);
    });
    return earlierWorks.length < 3;
  });
}

export function rankBibliographicWorks(candidates: BibliographicWorkCandidate[], deathDate?: string) {
  // Bibliographic works survive without a cover, ISBN or reading resources.
  const unique = removeRedundantOmnibusWorks(deduplicateBibliographicWorks(
    candidates.filter((work) => isLikelyPrimaryWork(work.originalTitle ?? work.title)),
  ));
  const deathYear = Number.parseInt(deathDate?.match(/\d{4}/u)?.[0] ?? '', 10);
  const score = (work: BibliographicWorkCandidate) => (
    Math.log2(1 + Math.min(work.editionCount ?? 0, 30)) * 8
    + (work.year ? 6 : 0)
    - (work.year && Number.isFinite(deathYear) && Number(work.year) > deathYear + 5 ? 25 : 0)
    - ((work.authorCount ?? 1) > 1 ? 30 : 0)
    + (hasItalianEdition(work) ? 2 : 0)
    + (work.openLibraryWorkId ? 2 : 0)
    + (work.cover ? 0.25 : 0)
  );
  return unique.sort((left, right) => (
    score(right) - score(left)
    || publicationYear(left) - publicationYear(right)
    || left.title.localeCompare(right.title, 'it')
  )).slice(0, AUTHOR_WORKS_MAX_WORKS);
}

function candidateTitleScore(expected: string, candidate: BibliographicWorkCandidate) {
  return Math.max(...candidateTitles(candidate).map((title) => bibliographicTitleScore(expected, title)));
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
      && candidateTitleScore(targetTitle, candidate) >= 0.8
    ))
    .sort((left, right) => {
      const titleDifference = candidateTitleScore(targetTitle, right)
        - candidateTitleScore(targetTitle, left);
      if (titleDifference !== 0) return titleDifference;
      const yearDifference = publicationYear(left) - publicationYear(right);
      if (yearDifference !== 0) return yearDifference;
      return candidateQuality(right) - candidateQuality(left);
    })[0];
}
