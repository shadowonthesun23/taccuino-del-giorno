import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { isValidIsoDate } from '@/lib/manual-day';
import { editorialQualityWindowStart, type RecentEditorialMusic } from '@/lib/editorial-quality';

export async function GET(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });
  const date = new URL(request.url).searchParams.get('data')?.trim() ?? '';
  if (!isValidIsoDate(date)) return new Response('Data non valida.', { status: 400 });
  const { data, error } = await createAdminClient()
    .from('contenuti_giornalieri')
    .select('data,musica')
    .gte('data', editorialQualityWindowStart(date))
    .lt('data', date)
    .order('data', { ascending: false })
    .limit(90)
    .abortSignal(AbortSignal.timeout(8_000));
  if (error) return new Response('Storico musicale non disponibile.', { status: 502 });
  const recentMusic: RecentEditorialMusic[] = (data ?? []).map((row) => {
    const music = row.musica as { brano?: unknown; autore?: unknown } | null;
    return { date: row.data as string,
      title: typeof music?.brano === 'string' ? music.brano.trim().slice(0, 500) : '',
      author: typeof music?.autore === 'string' ? music.autore.trim().slice(0, 240) : '' };
  });
  return NextResponse.json({ date, recentMusic }, { headers: { 'Cache-Control': 'private, no-store' } });
}
