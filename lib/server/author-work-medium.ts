import 'server-only';

import {
  bibliographicAuthorsMatch,
  isLikelyPrimaryWork,
  normalizeBibliographicText,
  type BibliographicWorkCandidate,
} from '@/lib/author-works-bibliography';
import { normalizeAuthorWorkIsbn } from '@/lib/author-work-isbn';

const GOOGLE_BOOKS_API = 'https://www.googleapis.com/books/v1/volumes';
const MAX_WORKS = 6;
const MAX_CANDIDATES_PER_WORK = 3;
const REQUEST_TIMEOUT_MS = 5_000;

type GoogleVolume = {
  id?: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    language?: string;
    publisher?: string;
    publishedDate?: string;
    description?: string;
    categories?: string[];
    industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
  };
};

export type ItalianEditionSuggestion = {
  workId: string;
  openLibraryWorkId: string;
  originalTitle: string;
  title: string;
  publisher?: string;
  year?: string;
  isbn10?: string;
  isbn13?: string;
  googleBooksId: string;
  confidence: 'high' | 'medium';
  reason: string;
};

export type MediumItalianEditionSuggestion = ItalianEditionSuggestion & { confidence: 'medium' };

export function hasDirectOriginalTitleEvidence(suggestion: Pick<ItalianEditionSuggestion, 'originalTitle' | 'title'>) {
  const original = normalizeBibliographicText(suggestion.originalTitle);
  const edition = normalizeBibliographicText(suggestion.title);
  return original.length >= 10 && edition.startsWith(`${original} `);
}

function significantTitleWords(title: string) {
  const stop = new Set(['die', 'der', 'das', 'den', 'dem', 'des', 'vom', 'von', 'the', 'a', 'an']);
  return title.split(/\s+/u).filter((word) => !stop.has(normalizeBibliographicText(word))).join(' ');
}

function editDistance(left: string, right: string) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + Number(left[row - 1] !== right[column - 1]),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

export function hasPlausibleMediumTitleRelation(originalTitle: string, editionTitle: string, description = '') {
  const original = normalizeBibliographicText(originalTitle);
  if (original.length >= 4 && normalizeBibliographicText(description).includes(original)) return true;
  const stop = new Set(['die', 'der', 'das', 'vom', 'von', 'und', 'the', 'and', 'del', 'della', 'dei', 'gli', 'una', 'uno']);
  const sourceWords = original.split(' ').filter((word) => word.length >= 4 && !stop.has(word));
  const editionWords = normalizeBibliographicText(editionTitle).split(' ').filter((word) => word.length >= 4 && !stop.has(word));
  return sourceWords.some((source) => editionWords.some((edition) => (
    source === edition
    || (Math.min(source.length, edition.length) >= 5 && (source.startsWith(edition) || edition.startsWith(source))
      && Math.min(source.length, edition.length) / Math.max(source.length, edition.length) >= 0.55)
    || 1 - editDistance(source, edition) / Math.max(source.length, edition.length) >= 0.45
  )));
}

function identifiers(volume: GoogleVolume) {
  const items = volume.volumeInfo?.industryIdentifiers ?? [];
  return {
    isbn10: items.flatMap((item) => item.type === 'ISBN_10'
      ? [normalizeAuthorWorkIsbn(item.identifier, 'isbn10')].filter((value): value is string => Boolean(value)) : [])[0],
    isbn13: items.flatMap((item) => item.type === 'ISBN_13'
      ? [normalizeAuthorWorkIsbn(item.identifier, 'isbn13')].filter((value): value is string => Boolean(value)) : [])[0],
  };
}

function primaryItalianVolume(volume: GoogleVolume, authorName: string) {
  const info = volume.volumeInfo;
  if (!volume.id || !info?.title?.trim() || !['it', 'ita'].includes(info.language?.toLowerCase() ?? '')) return false;
  if (!info.authors?.some((author) => bibliographicAuthorsMatch(authorName, author))) return false;
  if (!isLikelyPrimaryWork(info.title)) return false;
  const secondary = normalizeBibliographicText([info.title, info.subtitle, ...(info.categories ?? [])].join(' '));
  if (/\b(audiolibro|audiobook|audio book|anthology|antologia|adattamento|adaptation|critica|criticism|saggio critico|edizione scolastica|lettura guidata|riassunto|raccolta|opere complete|opere scelte|romanzi brevi|selected works|study guide)\b/u.test(secondary)) return false;
  const { isbn10, isbn13 } = identifiers(volume);
  return Boolean(isbn10 || isbn13);
}

async function googleSearch(query: string, apiKey: string, maxResults = 20, italianOnly = true): Promise<GoogleVolume[]> {
  const url = new URL(GOOGLE_BOOKS_API);
  url.searchParams.set('q', query);
  url.searchParams.set('maxResults', String(maxResults));
  url.searchParams.set('printType', 'books');
  if (italianOnly) url.searchParams.set('langRestrict', 'it');
  url.searchParams.set('key', apiKey);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) return [];
    const data = await response.json() as { items?: GoogleVolume[] };
    return data.items ?? [];
  } catch {
    return [];
  }
}

export async function verifyMediumItalianEdition(
  suggestion: ItalianEditionSuggestion,
  authorName: string,
  apiKey: string,
): Promise<boolean> {
  const isbn = suggestion.isbn13 ?? suggestion.isbn10;
  if (!isbn || !normalizeAuthorWorkIsbn(isbn, suggestion.isbn13 ? 'isbn13' : 'isbn10')) return false;
  const volumes = await googleSearch(`isbn:${isbn}`, apiKey, 10, false);
  return volumes.some((volume) => {
    const found = identifiers(volume);
    return volume.id === suggestion.googleBooksId
      && primaryItalianVolume(volume, authorName)
      && normalizeBibliographicText(volume.volumeInfo?.title ?? '') === normalizeBibliographicText(suggestion.title)
      && (found.isbn13 === isbn || found.isbn10 === isbn);
  });
}

export async function discoverItalianEditionCandidates(
  works: BibliographicWorkCandidate[],
  authorName: string,
  apiKey: string | undefined = process.env.GOOGLE_BOOKS_API_KEY,
): Promise<ItalianEditionSuggestion[]> {
  if (!apiKey) return [];
  const canonicalWorks = works.filter((work) => work.source === 'openlibrary'
    && Boolean(work.openLibraryWorkId) && !work.localizedTitle).slice(0, MAX_WORKS);
  const discovered = await Promise.all(canonicalWorks.map(async (work) => {
    const originalTitle = work.originalTitle ?? work.title;
    const first = await googleSearch(`intitle:"${originalTitle}" inauthor:"${authorName}"`, apiKey);
    const firstEligible = first.filter((volume) => primaryItalianVolume(volume, authorName)
      && hasPlausibleMediumTitleRelation(originalTitle,
        [volume.volumeInfo?.title, volume.volumeInfo?.subtitle].filter(Boolean).join(' '),
        volume.volumeInfo?.description));
    const second = firstEligible.length < MAX_CANDIDATES_PER_WORK
      ? await googleSearch(`${significantTitleWords(originalTitle)} inauthor:"${authorName}"`, apiKey, 40)
      : [];
    const volumes = [...new Map([...first, ...second].flatMap((volume) => volume.id ? [[volume.id, volume] as const] : [])).values()];
    return volumes.filter((volume) => primaryItalianVolume(volume, authorName))
      .filter((volume) => normalizeBibliographicText(volume.volumeInfo?.title ?? '') !== normalizeBibliographicText(originalTitle))
      .filter((volume) => hasPlausibleMediumTitleRelation(originalTitle,
        [volume.volumeInfo?.title, volume.volumeInfo?.subtitle].filter(Boolean).join(' '),
        volume.volumeInfo?.description))
      .slice(0, MAX_CANDIDATES_PER_WORK)
      .map((volume): ItalianEditionSuggestion => {
        const isbn = identifiers(volume);
        const directRelation = hasDirectOriginalTitleEvidence({ originalTitle, title: volume.volumeInfo!.title! });
        return {
          workId: work.id,
          openLibraryWorkId: work.openLibraryWorkId!,
          originalTitle,
          title: volume.volumeInfo!.title!.trim(),
          publisher: volume.volumeInfo?.publisher?.trim(),
          year: volume.volumeInfo?.publishedDate?.match(/^\d{4}/u)?.[0],
          isbn10: isbn.isbn10,
          isbn13: isbn.isbn13,
          googleBooksId: volume.id!,
          confidence: directRelation ? 'high' : 'medium',
          reason: directRelation
            ? 'Il titolo dell’edizione contiene quello dell’opera canonica; autore, lingua e ISBN riverificati.'
            : 'Autore e lingua coerenti; l’ISBN conferma l’edizione. Il legame con l’opera originale richiede conferma editoriale.',
        };
      });
  }));
  const candidates = discovered.flat();
  const verified = await Promise.all(candidates.map(async (candidate) => (
    await verifyMediumItalianEdition(candidate, authorName, apiKey) ? candidate : null
  )));
  return verified.filter((candidate): candidate is ItalianEditionSuggestion => Boolean(candidate));
}
