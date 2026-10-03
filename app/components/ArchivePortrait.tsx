'use client';

import { useState } from 'react';

// The caller keys this by source so a new portrait resets a failed load.
export default function ArchivePortrait({ source, initials, eager }: { source?: string | null; initials: string; eager: boolean }) {
  const [failed, setFailed] = useState(false);

  return (
    <span className="archive-entry-portrait" aria-hidden="true">
      {source && !failed ? (
        // Already resized WebP: completion never updates React state.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={source} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async"
          width={320} height={160} onError={() => setFailed(true)} />
      ) : <span className="archive-portrait-initials">{initials}</span>}
    </span>
  );
}
