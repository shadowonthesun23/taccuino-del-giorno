export const DAILY_TRACE_MEDIA_BUCKET = 'daily-trace-media';
export const DAILY_TRACE_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
export const DAILY_TRACE_OUTPUT_MAX_BYTES = 4 * 1024 * 1024;

export function dailyTraceStoragePath(dataIso: string, id: string): string {
  return `daily-trace/${dataIso}/${id}.webp`;
}

export function getDailyTraceStorageUrl(storagePath: string): string {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/u, '');
  if (!baseUrl || !/^daily-trace\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.webp$/u.test(storagePath)) return '';
  return `${baseUrl}/storage/v1/object/public/${DAILY_TRACE_MEDIA_BUCKET}/${storagePath}`;
}

export function isDailyTraceStorageUrl(value: string): boolean {
  const baseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!baseUrl) return false;
  try {
    const url = new URL(value);
    const configured = new URL(baseUrl);
    return url.origin === configured.origin
      && !url.username && !url.password && !url.search && !url.hash
      && /^\/storage\/v1\/object\/public\/daily-trace-media\/daily-trace\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.webp$/u.test(url.pathname);
  } catch {
    return false;
  }
}
