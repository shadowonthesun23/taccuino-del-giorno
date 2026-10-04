import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { parseAuthorWorkCoverRequest } from '@/lib/author-work-cover-recovery';
import { recoverAuthorWorkCovers } from '@/lib/server/author-work-cover-recovery';

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  const payload = parseAuthorWorkCoverRequest(await request.json().catch(() => null));
  if (!payload) return new Response('Richiesta copertine non valida.', { status: 400 });
  return NextResponse.json(await recoverAuthorWorkCovers(payload));
}
