import { useEffect, useRef } from 'react';

export function getMuseumObservationScrollPosition({ scrollTop, scrollHeight, clientHeight }: {
  scrollTop: number; scrollHeight: number; clientHeight: number;
}): 'none' | 'start' | 'middle' | 'end' {
  const tolerance = 2;
  if (clientHeight <= 0 || scrollHeight - clientHeight <= tolerance) return 'none';
  if (scrollTop <= tolerance) return 'start';
  return scrollHeight - clientHeight - scrollTop <= tolerance ? 'end' : 'middle';
}

export function useMuseumObservationScroll(active: boolean, contentKey: string, language: string) {
  const readingRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reading = readingRef.current;
    const page = reading?.parentElement;
    if (!active || !reading || !page) return;
    reading.scrollTop = 0;
    const refresh = () => {
      const position = getMuseumObservationScrollPosition(reading);
      if (page.dataset.scrollPosition !== position) page.dataset.scrollPosition = position;
    };
    const observer = new ResizeObserver(refresh);
    observer.observe(reading);
    if (reading.firstElementChild) observer.observe(reading.firstElementChild);
    reading.addEventListener('scroll', refresh, { passive: true });
    refresh();
    return () => {
      observer.disconnect();
      reading.removeEventListener('scroll', refresh);
      delete page.dataset.scrollPosition;
    };
  }, [active, contentKey, language]);
  return readingRef;
}
