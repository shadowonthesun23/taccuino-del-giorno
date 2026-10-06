import { Fragment, type ReactNode } from 'react';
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
        aria-label={accessibleText}
      >
        {caption}
      </a>
    );
  }

  return (
    <span className="saint-card-credit" role="note" aria-label={accessibleText}>
      {caption}
    </span>
  );
}
