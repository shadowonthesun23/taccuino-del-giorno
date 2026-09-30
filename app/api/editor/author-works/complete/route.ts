import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { completeAuthorWorkFromCatalogs } from '@/lib/server/author-work-catalog-completion';
import { canCompleteAuthorWork } from '@/lib/author-work-catalog-completion';
import { sanitizeAuthorWork } from '@/lib/author-works';

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  const payload = await request.json().catch(() => null);
  const authorName = typeof payload?.authorName === 'string' ? payload.authorName.trim().slice(0, 240) : '';
  const work = sanitizeAuthorWork(payload?.work, true);
  if (!authorName || !work || !canCompleteAuthorWork(work)) return new Response('Autore o opera manuale non validi.', { status: 400 });
  const result = await completeAuthorWorkFromCatalogs(authorName, work);
  return NextResponse.json(result);
}
