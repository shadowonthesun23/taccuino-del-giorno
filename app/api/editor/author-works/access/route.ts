import { NextResponse } from 'next/server';
import type { AccessWork } from '@/lib/author-work-access';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { suggestAuthorWorkResources } from '@/lib/server/author-work-resources';

export const maxDuration = 30;

type AccessPayload = {
  authorName?: unknown;
  work?: Record<string, unknown>;
};

function optionalText(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) || undefined : undefined;
}

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) {
    return new Response(authorization.message, { status: authorization.status });
  }

  const payload = await request.json().catch(() => null) as AccessPayload | null;
  const authorName = optionalText(payload?.authorName, 240);
  const rawWork = payload?.work;
  const title = optionalText(rawWork?.title, 300);
  if (!authorName || !title) return new Response('Autore o opera non validi.', { status: 400 });

  const work: AccessWork = {
    title,
    originalTitle: optionalText(rawWork?.originalTitle, 300),
    localizedTitle: optionalText(rawWork?.localizedTitle, 300),
    isbn10: optionalText(rawWork?.isbn10, 20),
    isbn13: optionalText(rawWork?.isbn13, 20),
    openLibraryWorkId: optionalText(rawWork?.openLibraryWorkId, 80),
    googleBooksId: optionalText(rawWork?.googleBooksId, 160),
  };
  const result = await suggestAuthorWorkResources(authorName, work);
  return NextResponse.json(result);
}
