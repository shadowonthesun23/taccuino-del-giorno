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
