import { NextResponse } from 'next/server';
import { normalizeBibliographicText } from '@/lib/author-works-bibliography';
import { normalizeAuthorWorkIsbn } from '@/lib/author-work-isbn';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { saveOrGetAuthorWorkLocalization } from '@/lib/server/author-work-localization-cache';
import { verifyMediumItalianEdition, type MediumItalianEditionSuggestion } from '@/lib/server/author-work-medium';

export const maxDuration = 30;

type Payload = {
  authorName?: unknown;
  suggestion?: Partial<MediumItalianEditionSuggestion>;
};

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });

  const payload = await request.json().catch(() => null) as Payload | null;
  const authorName = typeof payload?.authorName === 'string' ? payload.authorName.trim().slice(0, 240) : '';
  const suggestion = payload?.suggestion;
  const isbn10 = normalizeAuthorWorkIsbn(suggestion?.isbn10, 'isbn10');
  const isbn13 = normalizeAuthorWorkIsbn(suggestion?.isbn13, 'isbn13');
  if (!authorName || !suggestion
    || typeof suggestion.workId !== 'string' || !suggestion.workId.trim() || suggestion.workId.length > 160
    || typeof suggestion.openLibraryWorkId !== 'string' || !/^OL\d+W$/u.test(suggestion.openLibraryWorkId)
    || typeof suggestion.originalTitle !== 'string' || !suggestion.originalTitle.trim() || suggestion.originalTitle.length > 300
    || typeof suggestion.title !== 'string' || !suggestion.title.trim() || suggestion.title.length > 300
    || typeof suggestion.googleBooksId !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/u.test(suggestion.googleBooksId)
    || suggestion.confidence !== 'medium' || (!isbn10 && !isbn13)) {
    return new Response('Candidato bibliografico non valido.', { status: 400 });
  }
  if (/[\u0000-\u001f\u007f<>]/u.test(suggestion.originalTitle + suggestion.title)) {
    return new Response('Titolo bibliografico non valido.', { status: 400 });
  }
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  if (!apiKey) return new Response('Google Books non configurato.', { status: 503 });

  try {
    const workResponse = await fetch(`https://openlibrary.org/works/${suggestion.openLibraryWorkId}.json`, {
      cache: 'no-store', signal: AbortSignal.timeout(5_000),
    });
    if (!workResponse.ok) return new Response('Opera canonica non verificabile.', { status: 502 });
    const canonical = await workResponse.json() as { title?: string };
    if (!canonical.title || normalizeBibliographicText(canonical.title) !== normalizeBibliographicText(suggestion.originalTitle)) {
      return new Response('Il candidato non corrisponde all’opera canonica indicata.', { status: 409 });
    }
    const candidate = { ...suggestion, isbn10, isbn13 } as MediumItalianEditionSuggestion;
    if (!await verifyMediumItalianEdition(candidate, authorName, apiKey)) {
      return new Response('L’ISBN e i metadati dell’edizione non sono più verificabili.', { status: 409 });
    }
    const saved = await saveOrGetAuthorWorkLocalization({
      openLibraryWorkId: candidate.openLibraryWorkId,
      originalTitle: canonical.title,
      localizedTitle: candidate.title.trim(),
      language: 'it',
      authorName,
      googleBooksId: candidate.googleBooksId,
      isbn10,
      isbn13,
      source: 'editor_google_books',
      confidence: 'editor_verified',
      verifiedAt: new Date().toISOString(),
      evidence: {
        canonicalWorkId: candidate.openLibraryWorkId,
        googleBooksId: candidate.googleBooksId,
        isbn10, isbn13,
        isbnVerified: true,
        editorConfirmed: true,
        confirmedBy: authorization.userId,
        reason: 'Relazione confermata esplicitamente nell’Editor dopo verifica ISBN Google Books.',
      },
    });
    if (saved.record.localizedTitle !== candidate.title.trim()
      || normalizeBibliographicText(saved.record.originalTitle) !== normalizeBibliographicText(canonical.title)) {
      return new Response('Esiste già una localizzazione verificata diversa per questa opera.', { status: 409 });
    }
    return NextResponse.json({
      workId: candidate.workId,
      openLibraryWorkId: saved.record.openLibraryWorkId,
      localizedTitle: saved.record.localizedTitle,
      googleBooksId: saved.record.googleBooksId,
      confidence: saved.record.confidence,
    });
  } catch {
    return new Response('Conferma bibliografica non riuscita.', { status: 502 });
  }
}
