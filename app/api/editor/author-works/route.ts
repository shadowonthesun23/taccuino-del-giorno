import { NextResponse } from 'next/server';
import {
  normalizeAuthorWorksName,
  sanitizeAuthorWorksCollection,
} from '@/lib/author-works';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { hasInvalidAuthorWorkIsbn } from '@/lib/author-work-isbn';
import { createAdminClient } from '@/lib/supabase/admin';

type AuthorWorksPayload = {
  authorName?: unknown;
  collection?: unknown;
};

async function requireEditor(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  return authorization;
}

function validAuthorName(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, 240) : '';
}

export async function GET(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const authorName = validAuthorName(new URL(request.url).searchParams.get('author'));
  if (!authorName) return new Response('Autore non valido.', { status: 400 });

  const { data, error } = await createAdminClient()
    .from('author_works_collections')
    .select('collection, updated_at')
    .eq('author_key', normalizeAuthorWorksName(authorName))
    .maybeSingle();

  if (error) return new Response('Impossibile leggere la raccolta dell’autore.', { status: 500 });
  return NextResponse.json({
    collection: sanitizeAuthorWorksCollection(data?.collection, authorName),
    updatedAt: data?.updated_at ?? null,
  });
}

export async function PUT(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const payload = await request.json().catch(() => null) as AuthorWorksPayload | null;
  const authorName = validAuthorName(payload?.authorName);
  const submittedWorks = payload?.collection && typeof payload.collection === 'object'
    && 'works' in payload.collection ? payload.collection.works : undefined;
  if (Array.isArray(submittedWorks) && hasInvalidAuthorWorkIsbn(submittedWorks)) {
    return new Response('ISBN-10 o ISBN-13 non valido.', { status: 400 });
  }
  const collection = sanitizeAuthorWorksCollection(payload?.collection, authorName);
  if (!authorName || !collection) return new Response('Raccolta non valida.', { status: 400 });

  const updatedAt = new Date().toISOString();
  const { error } = await createAdminClient()
    .from('author_works_collections')
    .upsert({
      author_key: normalizeAuthorWorksName(authorName),
      author_name: collection.authorName,
      collection,
      updated_by: authorization.userId,
      updated_at: updatedAt,
    }, { onConflict: 'author_key' });

  if (error) return new Response('Impossibile salvare la raccolta dell’autore.', { status: 500 });
  return NextResponse.json({ collection, updatedAt });
}

export async function DELETE(request: Request) {
  const authorization = await requireEditor(request);
  if (authorization instanceof Response) return authorization;

  const authorName = validAuthorName(new URL(request.url).searchParams.get('author'));
  if (!authorName) return new Response('Autore non valido.', { status: 400 });

  const { error } = await createAdminClient()
    .from('author_works_collections')
    .delete()
    .eq('author_key', normalizeAuthorWorksName(authorName));

  if (error) return new Response('Impossibile rimuovere la raccolta dell’autore.', { status: 500 });
  return NextResponse.json({ ok: true });
}
