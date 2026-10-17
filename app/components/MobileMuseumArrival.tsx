'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

// Retain only the preceding mobile destination, including browser Back/Forward.
let previous: { date: string; museum: boolean } | null = null;

export default function MobileMuseumArrival({ date, museum = false, children }: {
  date: string;
  museum?: boolean;
  children: ReactNode;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const arrival = useRef<{ key: string; fade: boolean } | null>(null);

  useLayoutEffect(() => {
    const key = `${date}:${museum}`;
    // Preserve the decision when Strict Mode replays the mount effect.
    const returning = !museum && previous?.museum && previous.date === date;
    if (arrival.current?.key !== key || returning) {
      arrival.current = { key, fade: museum || Boolean(previous?.museum && previous.date === date) };
      previous = { date, museum };
    }
    // Animate the visible fixed surface itself, including on mobile WebKit.
    const element = surface.current?.querySelector<HTMLElement>(museum
      ? '.museum-gallery-room' : '[data-prototype-theme]') ?? surface.current;
    if (!arrival.current.fade || !element?.animate
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // A full, gradual reveal rather than the previous near-instant ease-out.
    const animation = element.animate([{ opacity: 0.08 }, { opacity: 1 }], {
      duration: 600,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    });
    return () => animation.cancel();
  }, [date, museum]);

  return <div ref={surface}>{children}</div>;
}
