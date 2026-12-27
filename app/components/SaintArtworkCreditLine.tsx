import { Fragment, type CSSProperties, type ReactNode } from 'react';
import type { SaintArtwork } from '@/lib/saint-artwork';
import type { EditorialMediaOverrides } from '@/lib/editorial-media';
import type { LanguageCode } from '@/lib/types';
import {
  buildSaintArtworkCredit,
  getSaintArtworkCreditAccessibleText,
} from '@/lib/saint-artwork-credit';

const LABELS: Record<LanguageCode, string> = {
  IT: 'Iconografia',
  EN: 'Artwork',
  FR: 'Iconographie',
  DE: 'Kunstwerk',
  ES: 'Iconografía',
  PT: 'Obra de arte',
};

// The credit sits absolutely at the card's bottom edge, so an unbounded
// caption grows upward over the saint photo. Clamp it to two lines; the
// full text stays available via title/aria-label and the source link.
// Its width also stops short of the mounted-slide polaroid anchored at
// the card's right edge (same reserve as the saints copy column), so the
// credit wraps in the free space instead of running under the polaroid
// and colliding with its handwritten caption. The 58% floor keeps it
// readable on narrow screens, where the polaroid sits in normal flow.
const CREDIT_CLAMP_STYLE: CSSProperties = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
  overflow: 'hidden',
  maxWidth: 'min(100%, max(58%, calc(100% - clamp(12.5rem, 22vw, 16rem))))',
};

export default function SaintArtworkCreditLine({
  artwork,
  overrides,
  lingua,
}: {
  artwork: SaintArtwork | null;
  overrides: EditorialMediaOverrides;
  lingua: LanguageCode;
}) {
  const credit = buildSaintArtworkCredit(artwork, overrides);
  if (!credit) return null;

  const label = LABELS[lingua] || 'Artwork';
  const accessibleText = getSaintArtworkCreditAccessibleText(credit, label);
  const work = credit.author && credit.title
    ? <>{credit.author} — <em>{credit.title}</em></>
    : credit.author || (credit.title ? <em>{credit.title}</em> : null);
  const segments: ReactNode[] = [];
  if (work) segments.push(work);
  if (credit.location) segments.push(credit.location);
  if (credit.sourceLabel) segments.push(credit.sourceLabel);
  if (credit.license) segments.push(credit.license);
  const caption = (
    <>
      {label}:{' '}
      {segments.map((segment, index) => (
        <Fragment key={index}>
          {index > 0 ? ' · ' : null}
          {segment}
        </Fragment>
      ))}
    </>
  );

  if (credit.href) {
    return (
      <a
        href={credit.href}
        target="_blank"
        rel="noopener noreferrer"
        className="saint-card-credit"
        style={CREDIT_CLAMP_STYLE}
        title={accessibleText}
        aria-label={accessibleText}
      >
        {caption}
      </a>
    );
  }

  return (
    <span
      className="saint-card-credit"
      style={CREDIT_CLAMP_STYLE}
      title={accessibleText}
      role="note"
      aria-label={accessibleText}
    >
      {caption}
    </span>
  );
}
