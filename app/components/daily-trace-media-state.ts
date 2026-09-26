import type { DailyTrace } from '@/lib/types';

export function getDailyTraceMediaState(
  trace: Pick<DailyTrace, 'enabled' | 'title' | 'imageUrl'>,
  imageUrl: string,
  failedImageUrl: string,
): 'hidden' | 'image' | 'placeholder' {
  if (!trace.enabled || !trace.title.trim() || !trace.imageUrl?.trim()) return 'hidden';
  return imageUrl && failedImageUrl !== imageUrl ? 'image' : 'placeholder';
}
