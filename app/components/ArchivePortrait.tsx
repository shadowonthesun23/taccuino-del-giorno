'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { getRenderableImageUrl } from '@/lib/editorial-media';

// The caller keys this by source so a new portrait resets a failed load.
export default function ArchivePortrait({ source, initials, date, active }: { source?: string | null; initials: string; date: string; active: boolean }) {
  const [failed, setFailed] = useState(false);
  const [automaticSource, setAutomaticSource] = useState<string | null>(null);
  const portraitRef = useRef<HTMLSpanElement>(null);
  const requested = useRef(false);
  const url = getRenderableImageUrl(source || automaticSource);

  useEffect(() => {
    if (!active || source || automaticSource || requested.current || !portraitRef.current) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      requested.current = true;
      observer.disconnect();
      void fetch(`/api/archivio?portrait=${encodeURIComponent(date)}`, { signal: controller.signal })
        .then((response) => response.ok ? response.json() : null)
        .then((result) => {
          if (typeof result?.foto_autore_url === 'string') setAutomaticSource(result.foto_autore_url);
        })
        .catch(() => { /* Keep the intentional initials fallback. */ });
    });
    observer.observe(portraitRef.current);
    return () => {
      observer.disconnect();
      controller.abort();
      requested.current = false;
    };
  }, [active, automaticSource, date, source]);

  return (
    <span ref={portraitRef} className="archive-entry-portrait" aria-hidden="true">
      {url && !failed ? (
        url.startsWith('data:') || url.startsWith('blob:') ? (
          // Data and blob URLs cannot be fetched by Next's image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" loading="lazy" decoding="async" width={46} height={52} onError={() => setFailed(true)} />
        ) : (
          <Image
            src={url}
            alt=""
            width={46}
            height={52}
            sizes="46px"
            quality={60}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
          />
        )
      ) : <span className="archive-portrait-initials">{initials}</span>}
    </span>
  );
}
