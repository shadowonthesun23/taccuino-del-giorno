import { getEditorAuthorization } from '@/lib/editor-auth';
import { isValidIsoDate } from '@/lib/manual-day';
import { loadInstagramDay } from '@/lib/social/load-instagram-day';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await getEditorAuthorization(request);
  if (!auth.ok) return new Response(auth.message, { status: auth.status });
  const date = new URL(request.url).searchParams.get('data') || '';
  if (!isValidIsoDate(date)) return new Response('Data non valida.', { status: 400 });
  try {
    const day = await loadInstagramDay(date);
    if (!day) return new Response('Nessuna giornata salvata per questa data.', { status: 404 });
    return Response.json(day, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('[social] Lettura giornata non riuscita:', error);
    return new Response('Impossibile leggere la giornata. Riprova.', { status: 500 });
  }
}
