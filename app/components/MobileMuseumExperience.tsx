'use client';

import { useCallback, useEffect, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import ParallaxBackground from '@/components/ui/ParallaxBackground';
import { getPublicDayPath } from '@/lib/public-urls';
import type { SeasonId, SeasonalArtwork } from '@/lib/seasonal-artwork';
import type { SceneDraft } from '@/lib/scene-draft';
import { garamond } from '@/lib/fonts';
import { AudioProvider } from './AudioProvider';

/** Mount the existing room without fetching or preloading the desktop Home. */
export default function MobileMuseumExperience({ date, season, artwork, sceneDraft }: {
  date: string;
  season: SeasonId;
  artwork: SeasonalArtwork;
  sceneDraft?: SceneDraft;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const surface = useRef<HTMLDivElement>(null);
  const exitAnimation = useRef<Animation | null>(null);
  const homePath = getPublicDayPath(date);
  useEffect(() => { router.prefetch(homePath); }, [router, homePath]);
  useEffect(() => () => {
    const animation = exitAnimation.current;
    exitAnimation.current = null;
    animation?.cancel();
  }, []);
  const exit = useCallback(() => {
    if (exitAnimation.current) return;
    const navigate = () => startTransition(() => router.replace(homePath));
    const element = surface.current?.querySelector<HTMLElement>('.museum-gallery-room');
    if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      navigate();
      return;
    }
    const animation = element.animate([{ opacity: 1 }, { opacity: 0.15 }], {
      duration: 260,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    exitAnimation.current = animation;
    void animation.finished.then(() => {
      // Browser Back or unmount during the fade cancels this pending exit.
      if (exitAnimation.current === animation) navigate();
    }, () => {});
  }, [router, homePath]);

  return <AudioProvider><div ref={surface}><ParallaxBackground season={season} dataIso={date} seasonalArtworkOverride={artwork}
    sceneDraft={sceneDraft} captionClassName={garamond.className} initialMuseum onMuseumExit={exit}>
    {null}
  </ParallaxBackground></div></AudioProvider>;
}
