import { NextResponse } from 'next/server';
import { getEditorAuthorization } from '@/lib/editor-auth';
import { isValidIsoDate } from '@/lib/manual-day';
import { DAILY_TRACE_MEDIA_BUCKET, dailyTraceStoragePath, getDailyTraceStorageUrl } from '@/lib/daily-trace-storage';
import { validateDailyTraceUpload } from '@/lib/daily-trace-upload';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authorization = await getEditorAuthorization(request);
  if (!authorization.ok) return new Response(authorization.message, { status: authorization.status });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ message: 'Modulo upload non valido.' }, { status: 400 });
  }
  const file = form.get('file');
  const dataIso = form.get('data');
  if (typeof dataIso !== 'string' || !isValidIsoDate(dataIso)) {
    return NextResponse.json({ message: 'Data non valida.' }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ message: 'File immagine mancante.' }, { status: 400 });
  }
  const validation = await validateDailyTraceUpload(file);
  if (!validation.ok) return NextResponse.json({ message: validation.error }, { status: 400 });

  const storagePath = dailyTraceStoragePath(dataIso, crypto.randomUUID());
  const supabase = createAdminClient();
  const { error } = await supabase.storage.from(DAILY_TRACE_MEDIA_BUCKET).upload(
    storagePath,
    validation.asset.buffer,
    { contentType: 'image/webp', cacheControl: '31536000', upsert: false },
  );
  if (error) {
    console.error('[editor/daily-trace-media] Upload non riuscito.', error);
    return NextResponse.json({ message: 'Upload immagine non riuscito.' }, { status: 500 });
  }
  return NextResponse.json({
    imageUrl: getDailyTraceStorageUrl(storagePath),
    storagePath,
    width: validation.asset.width,
    height: validation.asset.height,
  });
}
