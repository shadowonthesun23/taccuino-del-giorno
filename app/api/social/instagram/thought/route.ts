import { getEditorAuthorization } from '@/lib/editor-auth';
import { isValidIsoDate } from '@/lib/manual-day';
import { INSTAGRAM_STYLES } from '@/lib/social/instagram';
import { loadInstagramDay } from '@/lib/social/load-instagram-day';
import { generateInstagramThought, InstagramThoughtError } from '@/lib/social/generate-instagram-thought';

export const maxDuration = 60;

export async function POST(request: Request) {
  const auth = await getEditorAuthorization(request);
  if (!auth.ok) return new Response(auth.message, { status: auth.status });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.date !== 'string' || !isValidIsoDate(body.date)
    || !INSTAGRAM_STYLES.includes(body.style)) return new Response('Data o stile non validi.', { status: 400 });
  let stage: 'day' | 'generation' = 'day';
  try {
    const day = await loadInstagramDay(body.date);
    if (!day) return new Response('Nessuna giornata salvata per questa data.', { status: 404 });
    stage = 'generation';
    const thought = await generateInstagramThought(day, body.style);
    return Response.json({ thought }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    const failure = error instanceof InstagramThoughtError ? error
      : new InstagramThoughtError(stage === 'day' ? 'day_unavailable' : 'provider_error');
    console.warn('[social/thought] request', { success: false, stage, code: failure.code, providerStatus: failure.providerStatus });
    return Response.json({ code: failure.code, message: failure.message }, {
      status: failure.status, headers: { 'Cache-Control': 'private, no-store' },
    });
  }
}
