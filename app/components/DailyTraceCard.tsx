'use client';

import { useState } from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import type { DailyTrace, LanguageCode } from '@/lib/types';
import { getRenderableImageUrl } from '@/lib/editorial-media';
import { t } from '@/lib/translation';
import { janeAust } from '@/lib/fonts';
import type { DailyAnnotation } from '@/lib/annotations';
import Card from './Card';
import AnnotatedText from './AnnotatedText';
import { getDailyTraceLayout, getDailyTraceMediaState } from './daily-trace-media-state';

const imageDimensions = new Map<string, { width: number; height: number }>();

const FALLBACK_LINK_LABEL: Record<LanguageCode, string> = {
  IT: 'Apri il documento',
  EN: 'Open the document',
  FR: 'Ouvrir le document',
  DE: 'Dokument öffnen',
  ES: 'Abrir el documento',
  PT: 'Abrir o documento',
};

const MISSING_IMAGE_LABEL: Record<LanguageCode, string> = {
  IT: 'Immagine non disponibile',
  EN: 'Image unavailable',
  FR: 'Image indisponible',
  DE: 'Bild nicht verfügbar',
  ES: 'Imagen no disponible',
  PT: 'Imagem indisponível',
};

export default function DailyTraceCard({
  trace,
  dateIso,
  lingua,
  isDark,
  isSaved,
  onToggleSaved,
  annotations = [],
}: {
  trace: DailyTrace;
  dateIso: string;
  lingua: LanguageCode;
  isDark: boolean;
  isSaved: boolean;
  onToggleSaved: () => void;
  annotations?: DailyAnnotation[];
}) {
  const [failedImageUrl, setFailedImageUrl] = useState('');
  const imageUrl = getRenderableImageUrl(trace.imageUrl);
  const [loadedImage, setLoadedImage] = useState<{ url: string; width: number; height: number } | null>(null);
  const mediaState = getDailyTraceMediaState(trace, imageUrl, failedImageUrl);
  const hasImage = mediaState === 'image';
  const dimensions = loadedImage?.url === imageUrl ? loadedImage : imageDimensions.get(imageUrl);
  const layout = hasImage && dimensions ? getDailyTraceLayout(dimensions.width, dimensions.height, trace.description || '') : 'stacked';
  const metadata = [trace.dateLabel].filter(Boolean);

  if (mediaState === 'hidden') return null;

  return (
    <Card
      id="traccia"
      title={<span className={`${janeAust.className} home-section-script-title`}>{t('dailyTraceCard', lingua)}</span>}
      icon={FileText}
      isDark={isDark}
      className="daily-trace-card scroll-mt-28 md:col-span-2"
      isSaved={isSaved}
      onToggleSaved={onToggleSaved}
    >
      <div className="daily-trace-layout" data-layout={layout}>
        <figure className={`daily-trace-media${hasImage ? '' : ' is-empty'}`}>
          {hasImage ? (
            <img
              key={imageUrl}
              draggable={false}
              src={imageUrl}
              alt={trace.title}
              onLoad={(event) => {
                const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
                imageDimensions.set(imageUrl, { width, height });
                setLoadedImage({ url: imageUrl, width, height });
              }}
              onError={() => setFailedImageUrl(imageUrl)}
            />
          ) : (
            <div className="daily-trace-missing" role="img" aria-label={MISSING_IMAGE_LABEL[lingua]}>
              <FileText aria-hidden="true" />
              <span>{MISSING_IMAGE_LABEL[lingua]}</span>
            </div>
          )}
        </figure>

        <div className="daily-trace-copy">
          <div className="daily-trace-heading">
            {trace.type || trace.dateLabel || trace.source ? (
              <span className="daily-trace-eyebrow">{trace.type || trace.dateLabel || trace.source}</span>
            ) : null}
            <h3 className="daily-trace-title">{trace.title}</h3>
          </div>
          {metadata.length ? <p className="daily-trace-metadata">{metadata.join(' · ')}</p> : null}
          {trace.description ? <p className="daily-trace-description"><AnnotatedText target="traccia_giorno.description" text={trace.description} date={dateIso} annotations={annotations} /></p> : null}
          {trace.linkUrl ? (
            <a
              href={trace.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`editorial-link-button notebook-action notebook-action-secondary daily-trace-link ${isDark ? 'is-dark' : ''}`}
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span>{trace.linkLabel || FALLBACK_LINK_LABEL[lingua]}</span>
            </a>
          ) : null}
          {trace.source || trace.credit ? (
            <div className="daily-trace-attribution">
              {trace.source ? <span>{trace.source}</span> : null}
              {trace.credit ? <small className="daily-trace-credit">{trace.credit}</small> : null}
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
