import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import type { EditorDayIndexItem } from '@/lib/editor-day-navigation';

export async function GET(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });

  try {
    const supabase = createAdminClient();
    const days: EditorDayIndexItem[] = [];
    const pageSize = 500;
    const signal = AbortSignal.timeout(10_000);
    // Page through the lightweight index so the Data API row limit cannot hide older days.
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from('contenuti_giornalieri')
        .select('data, autore_giorno')
        .order('data', { ascending: false })
        .range(offset, offset + pageSize - 1)
        .abortSignal(signal);
      if (error) throw error;
      for (const row of data ?? []) {
        days.push({ data: row.data, autore_giorno: typeof row.autore_giorno === 'string' ? row.autore_giorno.trim() : '' });
      }
      if ((data?.length ?? 0) < pageSize) break;
    }
    return NextResponse.json(days, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Indice delle giornate non disponibile.' }, { status: 502, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
