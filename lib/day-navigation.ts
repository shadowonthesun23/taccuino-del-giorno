export interface DayAtlasLogoClickIntent {
  button: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export function shouldInterceptDayAtlasLogoClick(event: DayAtlasLogoClickIntent): boolean {
  return event.button === 0
    && !event.metaKey
    && !event.ctrlKey
    && !event.shiftKey
    && !event.altKey;
}

export function isDuplicatePendingDayRequest(pendingDate: string | null, nextDate: string): boolean {
  return pendingDate === nextDate;
}

/** Invoke after the day's React commit and loading/page-turn overlays have completed. */
export function scheduleDayArrival(
  anchor: string | undefined,
  onArrived: () => void = () => {},
  doc: Document = document,
  win: Window = window,
): () => void {
  let cancelled = false;
  let frame: number | undefined;
  void (doc.fonts?.ready ?? Promise.resolve()).then(() => {
    if (cancelled) return;
    frame = win.requestAnimationFrame(() => {
      frame = win.requestAnimationFrame(() => {
        if (cancelled) return;
        const behavior = win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
        if (anchor) doc.getElementById(anchor)?.scrollIntoView({ behavior, block: 'start' });
        else win.scrollTo({ top: 0, behavior });
        onArrived();
      });
    });
  });
  return () => {
    cancelled = true;
    if (frame !== undefined) win.cancelAnimationFrame(frame);
  };
}
