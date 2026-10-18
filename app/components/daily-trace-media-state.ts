import type { DailyTrace } from '@/lib/types';

export function getDailyTraceLayout(width: number, height: number, description: string): 'stacked' | 'portrait' {
  if (!(width > 0 && height > 0)) return 'stacked';
  const ratio = width / height;
  if (ratio < 0.9) return 'portrait';
  if (ratio > 1.1) return 'stacked';
  return description.trim().length > 360 ? 'stacked' : 'portrait';
}

export function getDailyTraceMediaState(
  trace: Pick<DailyTrace, 'enabled' | 'title' | 'imageUrl'>,
  imageUrl: string,
  failedImageUrl: string,
): 'hidden' | 'image' | 'placeholder' {
  if (!trace.enabled || !trace.title.trim() || !trace.imageUrl?.trim()) return 'hidden';
  return imageUrl && failedImageUrl !== imageUrl ? 'image' : 'placeholder';
}
