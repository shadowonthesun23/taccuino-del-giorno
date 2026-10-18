'use client';

import { useState } from 'react';
import { getArchivePortraitImageStyle, resolveArchivePortraitPosition, type ArchivePortraitPosition } from '@/lib/archive-portrait-position';

// The caller keys this by source so a new portrait resets a failed load.
export default function ArchivePortrait({ source, initials, eager, position, onDimensions }: { source?: string | null; initials: string; eager: boolean; position?: ArchivePortraitPosition; onDimensions?: (size: { width: number; height: number }) => void }) {
  const [failed, setFailed] = useState(false);
  function applyPosition(image: HTMLImageElement) {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    Object.assign(image.style, getArchivePortraitImageStyle(resolveArchivePortraitPosition(position, size).position), { visibility: 'visible' });
  }

  return (
    <span className="archive-entry-portrait" aria-hidden="true">
      {source && !failed ? (
        // Resolve legacy geometry on the existing image load: no fetch, observer or React update in the public list.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={source} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async"
          draggable={false} style={{ ...getArchivePortraitImageStyle(position), visibility: position && position.version !== 2 ? 'hidden' : undefined }}
          ref={(image) => { if (image?.complete) applyPosition(image); }}
          onLoad={(event) => {
            const image = event.currentTarget;
            const size = { width: image.naturalWidth, height: image.naturalHeight };
            applyPosition(image);
            onDimensions?.(size);
          }}
          width={68} height={92} onError={() => setFailed(true)} />
      ) : <span className="archive-portrait-initials">{initials}</span>}
    </span>
  );
}
