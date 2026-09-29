import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { AUTHOR_WORKS_MAX_WORKS } from '@/lib/author-works';
import { suggestAuthorWorks } from '@/lib/server/author-works-bibliography';

export const maxDuration = 30;

type SearchPayload = {
  authorName?: unknown;
};

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) {
    return new Response(authorization.message, { status: authorization.status });
  }

  const payload = await request.json().catch(() => null) as SearchPayload | null;
  const authorName = typeof payload?.authorName === 'string'
    ? payload.authorName.trim().slice(0, 240)
    : '';
  if (!authorName) return new Response('Autore non valido.', { status: 400 });

  const result = await suggestAuthorWorks(authorName);
  return NextResponse.json({
    authorName: result.authorName,
    works: result.works.slice(0, AUTHOR_WORKS_MAX_WORKS),
    mediumSuggestions: result.mediumSuggestions,
    warnings: result.warnings,
    diagnostics: result.diagnostics,
  });
}
