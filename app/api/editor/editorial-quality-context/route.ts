import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { isValidIsoDate } from '@/lib/manual-day';
import { editorialQualityWindowStart } from '@/lib/editorial-quality';
import { buildEditorialQualityHistory, EDITORIAL_HISTORY_OVERRIDES_SELECT, EDITORIAL_HISTORY_SELECT } from '@/lib/editorial-quality-history';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status, headers });
  const date = new URL(request.url).searchParams.get('data')?.trim() ?? '';
  if (!isValidIsoDate(date)) return new Response('Data non valida.', { status: 400, headers });
  try {
    const admin = createAdminClient();
    const signal = AbortSignal.timeout(8_000);
    const start = editorialQualityWindowStart(date);
    const [days, overrides] = await Promise.all([
      admin.from('contenuti_giornalieri').select(EDITORIAL_HISTORY_SELECT),
      admin.from('editorial_content_overrides').select(EDITORIAL_HISTORY_OVERRIDES_SELECT),
    ].map((query) => query.gte('data', start).lt('data', date).order('data', { ascending: false }).limit(90).abortSignal(signal)));
    if (days.error || overrides.error) return new Response('Storico editoriale non disponibile.', { status: 502, headers });
    return NextResponse.json(buildEditorialQualityHistory(date, days.data ?? [], overrides.data ?? []), { headers });
  } catch {
    return new Response('Storico editoriale non disponibile.', { status: 502, headers });
  }
}
