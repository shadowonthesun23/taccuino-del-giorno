'use client';

import { useCallback, useEffect, useState, type CSSProperties, type ComponentPropsWithoutRef } from 'react';
import './DailyCorrespondencesDesktop.css';
import { ArrowDown, Binoculars, BookOpen, Church, Eye, Feather, FileText, Flower2, Images, Moon, Music, Palette, PenLine, Pilcrow, Telescope } from 'lucide-react';
import type { ApodData, DailyTrace, DatiTaccuino, LanguageCode, ReadingMediaResult, SaintArtworkResult } from '@/lib/types';
import type { SeasonalArtwork } from '@/lib/seasonal-artwork';
import type { VisiblePlanet } from '@/lib/visible-planets';
import { getMoonPhase } from '@/lib/astronomy';
import { getTavolaMoonPhase } from '@/lib/tavola-moon-phase';
import { moonLabels } from '@/lib/moon-phase-labels';
import { formatBookmarkDate, formatExLibrisDate, getDayOfYearInfo, getInitials } from '@/lib/date-utils';
import { getImageLoadingProps } from '@/lib/browser-utils';
import { OPEN_EPHEMERIS_EVENT } from '@/lib/constants';
import { getCanonicalSiteLabel } from '@/lib/public-urls';
import { getAuthorTeaser, sanitizeAuthorDescription } from '@/lib/author-description';
import { getFirstSentence } from '@/lib/first-sentence';
import { getWordTitleMetrics, getWordTitleStyle } from '@/lib/word-title';
import { hasDailyTrace } from '@/lib/manual-day';
import { t } from '@/lib/translation';
import { normalizeGuidingTheme } from '@/lib/guiding-theme';
import { garamond, janeAust } from '@/lib/fonts';
import { MoonPhaseGlyph } from '@/components/ui/Doodles';
import { TypewriterText } from '@/components/ui/Typography';
import type { EditorialMediaCrops, EditorialMediaOverrides } from '@/lib/editorial-media';
import { DEFAULT_EDITORIAL_MEDIA_CROP, getEditorialAuthorImage, getEditorialMediaCropImageStyle, getRenderableImageUrl } from '@/lib/editorial-media';
import PlanetIcon from './PlanetIcon';
import TavolaSkyIllustration from './TavolaSkyIllustration';
import { useTavolaPhotoContrast } from './useTavolaPhotoContrast';
import { useSkyRegion } from './useSkyRegion';
import { TAVOLA_PHOTO_FOCUS_CONTRAST, TAVOLA_PHOTO_FOCUS_SATURATION } from '@/lib/tavola-photo-contrast';

const eagerImageProps = getImageLoadingProps(true);
/** Sample each desktop caption without changing mobile or exported cards. */
function TavolaPhotoButton({ immersive, photoSource, photoFocus = false, children, ...props }: ComponentPropsWithoutRef<'button'> & {
  immersive: boolean;
  photoSource?: string | null;
  photoFocus?: boolean;
}) {
  const ref = useTavolaPhotoContrast(immersive, photoSource, photoFocus);
  return (
    <button ref={immersive ? ref : undefined} {...props}>
      {children}
      {immersive && photoSource ? <canvas className="tavola-photo-tone" aria-hidden="true" /> : null}
    </button>
  );
}

/** Photography-only treatment for the desktop Tavola.
 * It is not rendered in the social/export folio. */
function TavolaProgressiveBlur({ imageUrl, imageStyle }: { imageUrl: string; imageStyle?: CSSProperties }) {
  return (
    <span className="tavola-photo-progressive" aria-hidden="true">
      {[0, 1].map(layer => (
        <span key={layer}>
          {/* eslint-disable-next-line @next/next/no-img-element -- cached copies isolate progressive photo blur from editorial text */}
          <img src={imageUrl} alt="" draggable={false} style={imageStyle} {...eagerImageProps} />
        </span>
      ))}
    </span>
  );
}

function getCorrespondenceExcerpt(text: string, maxLength: number) {
  const normalized = text.replace(/\s+/gu, ' ').trim();
  if (normalized.length <= maxLength) return normalized;

  const firstSentence = getFirstSentence(normalized);
  if (firstSentence.length >= maxLength * 0.55 && firstSentence.length <= maxLength) return firstSentence;

  const prefix = normalized.slice(0, maxLength);
  const clauseEnd = Math.max(prefix.lastIndexOf(', '), prefix.lastIndexOf('; '), prefix.lastIndexOf(': '), prefix.lastIndexOf(' — '));
  const end = clauseEnd >= maxLength * 0.55 ? clauseEnd : prefix.lastIndexOf(' ');
  return `${prefix.slice(0, end > 0 ? end : maxLength).replace(/[,:;\s]+$/u, '').trim()}…`;
}

function getExportAuthorDescription(text: string, author: string, lingua: LanguageCode) {
  const teaser = getFirstSentence(text).replace(/\s{2,}/g, ' ').trim();
  if (lingua !== 'IT') return getAuthorTeaser(teaser, Number.MAX_SAFE_INTEGER);

  const dateLead = teaser.match(/^(.+?\bnel\s+\d{3,4})[,.]/iu)?.[1]?.trim();
  if (!dateLead) return getAuthorTeaser(teaser, Number.MAX_SAFE_INTEGER);

  const escapedAuthor = author.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const rest = teaser
    .slice(dateLead.length)
    .replace(/^[,\s]+/u, '')
    .replace(new RegExp(`^${escapedAuthor}\\s+è\\s+stato\\s+`, 'iu'), '')
    .replace(/^un\s+/iu, '')
    .trim();

  if (!rest) return `${dateLead}.`;
  const exportRest = `${rest.charAt(0).toUpperCase()}${rest.slice(1)}`
    .replace(/^(Matematico,\s+fisico,)\s+/u, '$1\n');
  return `${dateLead}.\n${exportRest}`;
}

function getExportWordEtymology(text: string, lingua: LanguageCode) {
  const normalized = text.replace(/\s{2,}/g, ' ').trim();
  if (lingua !== 'IT') return getFirstSentence(normalized);

  const origin = normalized.match(/^(dal(?:la|le|lo|l'|l)?\s+[^,;]+?)(?:,|;)/iu)?.[1]
    ?.replace(/\s*\([^)]*\)/gu, '')
    .trim();
  const meaning = normalized.match(/(?:che\s+)?significa\s+["“]([^"”]+)["”]/iu)?.[1]?.trim();

  if (origin && meaning) {
    const conciseMeaning = /^senza\s+passaggio$/iu.test(meaning) ? 'assenza di passaggio' : meaning;
    return `${origin.charAt(0).toLowerCase()}${origin.slice(1)} — ${conciseMeaning}`;
  }

  return getFirstSentence(normalized);
}

function getExportSaintRole(text: string, lingua: LanguageCode) {
  if (lingua !== 'IT') return text;
  return text.replace(/,\s*martire\b/iu, '').trim();
}

function getExportPoemSource(text: string, author: string, lingua: LanguageCode) {
  if (lingua !== 'IT') return text;

  const escapedAuthor = author.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return text
    .replace(new RegExp(`^${escapedAuthor},\\s*`, 'iu'), '')
    .replace(/(\d{4})[–-](\d{4})/u, (_, start: string, end: string) => `${start}–${end.slice(-2)}`)
    .trim();
}

function TavolaCornerTab({ lingua }: { lingua: LanguageCode }) {
  return (
    <span className="tavola-corner-tab-clip" aria-hidden="true">
      <span className="tavola-corner-tab">{t('correspondenceOpen', lingua)}</span>
    </span>
  );
}

function ContinueReadingHint({ lingua, author = false, iconOnly = false, photoFocus = false }: { lingua: LanguageCode; author?: boolean; iconOnly?: boolean; photoFocus?: boolean }) {
  const cornerTab = <TavolaCornerTab lingua={lingua} />;
  if (photoFocus) {
    const label = t('correspondenceReadMore', lingua);
    return (
      <><span className="correspondence-read-more correspondence-read-more-text tavola-photo-focus-hint">
        <span className="sr-only">{label}</span>
        <span className="tavola-read-more-label" aria-hidden="true">{label}</span>
        <span className="tavola-read-more-arrow" aria-hidden="true">→</span>
      </span>{cornerTab}</>
    );
  }
  return (
    <><span className={`correspondence-read-more${iconOnly ? '' : ' correspondence-read-more-text'}`} aria-hidden="true">
      {iconOnly ? <BookOpen strokeWidth={1.45} /> : t(author ? 'correspondenceReadAuthor' : 'correspondenceReadMore', lingua)}
    </span>{cornerTab}</>
  );
}

export default function DailyCorrespondences({
  data,
  trace,
  dataIso,
  lingua,
  isDark,
  musicCover,
  sealColor,
  skyTargetId,
  seasonalArtwork,
  apod,
  saintArtwork,
  readingMedia,
  editorialMedia,
  editorialMediaCrops,
  presentation = 'home',
  onOpenStories,
}: {
  data: DatiTaccuino;
  trace: DailyTrace | null;
  dataIso: string;
  lingua: LanguageCode;
  isDark: boolean;
  musicCover: string | null;
  sealColor: string;
  skyTargetId: string;
  seasonalArtwork: SeasonalArtwork | null;
  apod: ApodData | null;
  saintArtwork: SaintArtworkResult | null;
  readingMedia: ReadingMediaResult;
  editorialMedia: EditorialMediaOverrides;
  editorialMediaCrops: EditorialMediaCrops;
  presentation?: 'home' | 'social';
  onOpenStories?: () => void;
}) {
  const [failedMedia, setFailedMedia] = useState<Set<string>>(() => new Set());
  const [planetResult, setPlanetResult] = useState<{ key: string; planets: VisiblePlanet[] } | null>(null);
  const [skyRegion, setSkyRegion] = useSkyRegion();
  const planetResultKey = `${dataIso}:${skyRegion}:${lingua}`;
  const visiblePlanets = planetResult?.key === planetResultKey ? planetResult.planets : null;
  const [completedAuthorIntro, setCompletedAuthorIntro] = useState<string | null>(null);
  const isSocialPresentation = presentation === 'social';
  const photoFocus = !isSocialPresentation;
  const photoClass = isSocialPresentation ? '' : ' tavola-photo-card';
  const markAuthorIntroComplete = useCallback(() => setCompletedAuthorIntro(data.autore_giorno), [data.autore_giorno]);
  const authorIntroHighlighted = completedAuthorIntro === data.autore_giorno;
  const guidingTheme = normalizeGuidingTheme(data.tema_guida);
  const moon = isSocialPresentation ? getMoonPhase(dataIso) : getTavolaMoonPhase(dataIso);
  const moonLabel = moonLabels[moon.phase]?.[lingua] ?? moonLabels[moon.phase]?.EN ?? t('moon', lingua);
  const { day: dayOfYear, total: totalDays } = getDayOfYearInfo(dataIso);
  const authorImageUrl = getRenderableImageUrl(getEditorialAuthorImage(editorialMedia, data.foto_autore_url));
  const traceImageUrl = getRenderableImageUrl(trace?.imageUrl);
  const authorImageAvailable = Boolean(authorImageUrl) && !failedMedia.has(authorImageUrl);
  const traceImageAvailable = Boolean(traceImageUrl) && !failedMedia.has(traceImageUrl);
  const traceCandidate = hasDailyTrace(trace) ? trace : null;
  const renderableTrace = traceCandidate && traceImageAvailable ? traceCandidate : null;
  const displayedTrace = renderableTrace ?? (!isSocialPresentation ? traceCandidate : null);
  const musicCoverUrl = getRenderableImageUrl(editorialMedia.musica || musicCover) || null;
  const availableMusicCover = musicCoverUrl && !failedMedia.has(musicCoverUrl)
    ? musicCoverUrl
    : null;
  const seasonalArtworkImageAvailable = Boolean(seasonalArtwork?.imageUrl && !failedMedia.has(seasonalArtwork.imageUrl));
  const apodImageUrl = getRenderableImageUrl(editorialMedia.apod) || getRenderableImageUrl(apod?.thumbnail_url || apod?.url);
  const saintArtworkImageUrl = getRenderableImageUrl(editorialMedia.santi) || getRenderableImageUrl(saintArtwork?.imageUrl);
  const poemImageUrl = getRenderableImageUrl(readingMedia.poesia?.imageUrl);
  const bibleImageUrl = getRenderableImageUrl(readingMedia.bibbia?.imageUrl);
  const authorImageCrop = editorialMediaCrops.tavola_autore
    ?? editorialMediaCrops.autore
    ?? DEFAULT_EDITORIAL_MEDIA_CROP;
  const saintImageCrop = editorialMediaCrops.tavola_santi ?? DEFAULT_EDITORIAL_MEDIA_CROP;
  const poetImageCrop = editorialMediaCrops.tavola_poesia ?? DEFAULT_EDITORIAL_MEDIA_CROP;
  const apodImageAvailable = Boolean(apodImageUrl) && !failedMedia.has(apodImageUrl);
  const saintArtworkImageAvailable = Boolean(saintArtworkImageUrl) && !failedMedia.has(saintArtworkImageUrl);
  const poemImageAvailable = Boolean(poemImageUrl) && !failedMedia.has(poemImageUrl);
  const bibleImageAvailable = Boolean(bibleImageUrl) && !failedMedia.has(bibleImageUrl);
  const saintOfTheDay = data.santi[0];
  const authorDescriptionText = sanitizeAuthorDescription(data.breve_descrizione);
  const authorDescription = getAuthorTeaser(authorDescriptionText, Number.MAX_SAFE_INTEGER);
  const exportAuthorDescription = getExportAuthorDescription(authorDescriptionText, data.autore_giorno, lingua);
  const exportWordEtymology = getExportWordEtymology(data.parola_giorno.etimologia, lingua);
  const exportSaintRole = saintOfTheDay ? getExportSaintRole(saintOfTheDay.ruolo, lingua) : '';
  const exportPoemSource = getExportPoemSource(data.poesia.fonte || getFirstSentence(data.poesia.testo), data.poesia.autore, lingua);
  const wordTypographyClass = getWordTitleMetrics(data.parola_giorno.parola).className;

  useEffect(() => {
    let cancelled = false;
    void import('@/lib/visible-planets').then(({ getVisiblePlanets }) => {
      if (!cancelled) setPlanetResult({ key: planetResultKey, planets: getVisiblePlanets(dataIso, skyRegion, lingua) });
    });

    return () => {
      cancelled = true;
    };
  }, [dataIso, lingua, skyRegion, planetResultKey]);

  const markMediaUnavailable = (url: string | null) => {
    if (!url) return;
    setFailedMedia((current) => {
      if (current.has(url)) return current;
      const next = new Set(current);
      next.add(url);
      return next;
    });
  };

  const scrollTo = useCallback((sectionId: string) => {
    const target = document.getElementById(sectionId);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const openSeasonalArtwork = useCallback(() => {
    window.dispatchEvent(new Event('open-artwork-solo'));
  }, []);

  const openEphemeris = useCallback(() => {
    if (window.matchMedia('(min-width: 1180px)').matches) {
      window.dispatchEvent(new Event(OPEN_EPHEMERIS_EVENT));
      return;
    }
    scrollTo(skyTargetId);
  }, [scrollTo, skyTargetId]);

  const authorEntry = (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={authorImageAvailable ? authorImageUrl : null} type="button" className={`correspondence-author${photoClass}`} onClick={() => scrollTo('autore')}>
      <span data-photo-ink={isSocialPresentation ? undefined : 'top'} className="correspondence-author-label">{isSocialPresentation ? <Feather aria-hidden="true" /> : <PenLine aria-hidden="true" />}{t('correspondenceAuthor', lingua)}</span>
      {authorImageAvailable ? (
        <span className="correspondence-author-image-frame">
          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic proxied media must remain usable by the DOM export */}
          <img
            draggable={false}
            src={authorImageUrl}
            alt=""
            onError={() => markMediaUnavailable(authorImageUrl)}
            {...eagerImageProps}
            style={getEditorialMediaCropImageStyle(authorImageCrop)}
          />
        </span>
      ) : (
        <span className="correspondence-author-image-frame correspondence-author-empty">{isSocialPresentation ? <Feather aria-hidden="true" /> : <PenLine aria-hidden="true" />}<small>{t('correspondencePortraitUnavailable', lingua)}</small></span>
      )}
      {!isSocialPresentation && authorImageAvailable ? <TavolaProgressiveBlur imageUrl={authorImageUrl} imageStyle={getEditorialMediaCropImageStyle(authorImageCrop)} /> : null}
      <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'} className="correspondence-author-caption">
        {isSocialPresentation ? <strong>{data.autore_giorno}</strong> : <strong className="tavola-author-name">{data.autore_giorno}</strong>}
        <em className="correspondence-author-full-description">{authorDescription}</em>
        <em className="correspondence-author-export-description">{exportAuthorDescription}</em>
      </span>
      <ContinueReadingHint lingua={lingua} author />
    </TavolaPhotoButton>
  );

  const wordEntry = (
    <button type="button" className="correspondence-entry correspondence-word" onClick={() => scrollTo('parola')}>
      <span className="correspondence-entry-label correspondence-word-label-full"><Pilcrow aria-hidden="true" />{t('correspondenceWord', lingua)}</span>
      <span className="correspondence-entry-label correspondence-word-label-export"><Feather aria-hidden="true" />{lingua === 'IT' ? 'Parola del giorno' : t('correspondenceWord', lingua)}</span>
      <span className="correspondence-word-content">
        <span className={wordTypographyClass ? 'correspondence-word-fit-container' : undefined}>
          <strong className={wordTypographyClass} style={getWordTitleStyle(data.parola_giorno.parola)}>{data.parola_giorno.parola}</strong>
          <em className="correspondence-word-full-etymology">{getCorrespondenceExcerpt(data.parola_giorno.etimologia, 96)}</em>
          <em className="correspondence-word-export-etymology">{exportWordEtymology}</em>
        </span>
      </span>
      <ContinueReadingHint lingua={lingua} />
    </button>
  );

  const saintEntry = saintOfTheDay ? (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={saintArtworkImageAvailable ? saintArtworkImageUrl : null} photoFocus={photoFocus} type="button" className={`correspondence-entry correspondence-saint${photoClass}`} onClick={() => scrollTo('santi')}>
      <span data-photo-ink={isSocialPresentation ? undefined : 'top'} className="correspondence-entry-label"><Church aria-hidden="true" />{t('correspondenceSaint', lingua)}</span>
      <span className="correspondence-entry-content">
        {saintArtworkImageAvailable ? (
          <span className="correspondence-media-frame correspondence-saint-image-frame">
            {/* eslint-disable-next-line @next/next/no-img-element -- dynamic proxied media must remain usable by the DOM export */}
            <img draggable={false} src={saintArtworkImageUrl} alt="" onError={() => markMediaUnavailable(saintArtworkImageUrl)} {...eagerImageProps} style={getEditorialMediaCropImageStyle(saintImageCrop)} />
          </span>
        ) : <span className="correspondence-saint-mark" aria-hidden="true"><Church /></span>}
        <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'}><strong>{saintOfTheDay.nome}</strong><em className="correspondence-entry-full-copy">{saintOfTheDay.ruolo}</em><em className="correspondence-entry-export-copy">{exportSaintRole}</em></span>
      </span>
      {!isSocialPresentation && saintArtworkImageAvailable ? <TavolaProgressiveBlur imageUrl={saintArtworkImageUrl} imageStyle={getEditorialMediaCropImageStyle(saintImageCrop)} /> : null}
      <ContinueReadingHint lingua={lingua} photoFocus={photoFocus && saintArtworkImageAvailable} />
    </TavolaPhotoButton>
  ) : null;

  const artworkEntry = displayedTrace ? (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={traceImageAvailable ? traceImageUrl : null} photoFocus={photoFocus} type="button" className={`correspondence-entry correspondence-artwork${photoClass}${!renderableTrace ? ' tavola-trace-fallback' : ''}`} onClick={() => scrollTo('traccia')}>
      <span data-photo-ink={isSocialPresentation ? undefined : 'top'} className="correspondence-entry-label"><FileText aria-hidden="true" />{t('correspondenceTrace', lingua)}</span>
      <span className="correspondence-entry-content">
        {traceImageAvailable ? (
          /* eslint-disable-next-line @next/next/no-img-element -- dynamic proxied media must remain usable by the DOM export */
          <img draggable={false} src={traceImageUrl} alt={displayedTrace.title} onError={() => markMediaUnavailable(traceImageUrl)} {...eagerImageProps} />
        ) : <span className="correspondence-missing-media" aria-hidden="true"><FileText /></span>}
        <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'}><strong aria-label={displayedTrace.title} title={displayedTrace.title}>{displayedTrace.title}</strong><em className="correspondence-entry-full-copy">{[displayedTrace.type, displayedTrace.source].filter(Boolean).join(' · ')}</em><em className="correspondence-entry-export-copy">{displayedTrace.dateLabel || displayedTrace.type || displayedTrace.source || ''}</em></span>
      </span>
      {!isSocialPresentation && traceImageAvailable ? <TavolaProgressiveBlur imageUrl={traceImageUrl} /> : null}
      <ContinueReadingHint lingua={lingua} photoFocus={photoFocus && traceImageAvailable} />
    </TavolaPhotoButton>
  ) : null;

  const musicEntry = (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={availableMusicCover} photoFocus={photoFocus} type="button" className={`correspondence-entry correspondence-music${photoClass}`} onClick={() => scrollTo('musica')}>
      <span data-photo-ink={isSocialPresentation ? undefined : 'top'} className="correspondence-entry-label"><Music aria-hidden="true" />{t('correspondenceMusic', lingua)}</span>
      <span className="correspondence-entry-content">
        {availableMusicCover ? (
          /* eslint-disable-next-line @next/next/no-img-element -- music cover is a runtime URL and is exported from the DOM */
          <img draggable={false} src={availableMusicCover} alt="" onError={() => markMediaUnavailable(availableMusicCover)} {...eagerImageProps} />
        ) : <span className="correspondence-missing-media" title={t('correspondenceMusicCoverUnavailable', lingua)}><Music aria-hidden="true" /></span>}
        <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'}><strong>{data.musica.brano}</strong><em>{data.musica.autore}</em></span>
      </span>
      {!isSocialPresentation && availableMusicCover ? <TavolaProgressiveBlur imageUrl={availableMusicCover} /> : null}
      <ContinueReadingHint lingua={lingua} photoFocus={photoFocus && Boolean(availableMusicCover)} />
    </TavolaPhotoButton>
  );

  const skyEntry = (
    <>
      {!isSocialPresentation ? <TavolaSkyIllustration key={dataIso} dateIso={dataIso} phase={moon.phase} illumination={moon.illumination} phaseLabel={moonLabel} phaseLabels={moonLabels} lingua={lingua} planets={visiblePlanets} region={skyRegion} onRegionChange={setSkyRegion} /> : null}
    <button type="button" className={`correspondence-entry correspondence-sky${isSocialPresentation ? '' : ' tavola-sky-legacy'}`} onClick={openEphemeris}>
      <span className="correspondence-entry-label"><Moon aria-hidden="true" />{t('correspondenceSky', lingua)}</span>
      <span className="correspondence-entry-content">
        <span className={`correspondence-moon phase-${moon.phase}`}><MoonPhaseGlyph phase={moon.phase} illumination={moon.illumination} /></span>
        <span><strong>{moonLabel}</strong><em>{moon.illumination}%</em></span>
      </span>
      {visiblePlanets?.length ? (
        <span className="correspondence-planets" aria-label={t('planets', lingua)}>
          <span className="correspondence-planets-heading"><Eye aria-hidden="true" />{t('visiblePlanetsInSky', lingua)}</span>
          {visiblePlanets.map((planet) => (
            <span key={planet.body} className="correspondence-planet-chip" title={`${planet.name} · ${planet.direction} · ${planet.bestTime} · ${t(planet.viewingAid === 'binoculars-recommended' ? 'binocularsRecommended' : 'nakedEye', lingua)}`}>
              <PlanetIcon body={planet.body} />
              <span className="correspondence-planet-aid" aria-label={t(planet.viewingAid === 'binoculars-recommended' ? 'binocularsRecommended' : 'nakedEye', lingua)}>
                {planet.viewingAid === 'binoculars-recommended' ? <Binoculars aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </span>
              <span><strong>{planet.name}</strong><em>{planet.direction} · {planet.bestTime}</em></span>
            </span>
          ))}
        </span>
      ) : null}
      <ContinueReadingHint lingua={lingua} />
    </button>
    </>
  );

  const poemEntry = data.poesia.testo.trim() ? (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={poemImageAvailable ? poemImageUrl : null} photoFocus={photoFocus} type="button" className={`correspondence-reading correspondence-poem${photoClass}`} onClick={() => scrollTo('poesia')}>
      <span data-photo-ink={isSocialPresentation ? undefined : 'top'} className="correspondence-reading-label"><Feather aria-hidden="true" />{t('correspondencePoem', lingua)}</span>
      <span className={`correspondence-reading-content${poemImageAvailable ? ' has-image' : ''}`}>
        {poemImageAvailable ? (
          <span className="correspondence-media-frame correspondence-poet-image-frame">
            {/* eslint-disable-next-line @next/next/no-img-element -- dynamic proxied media must remain usable by the DOM export */}
            <img draggable={false} src={poemImageUrl} alt="" onError={() => markMediaUnavailable(poemImageUrl)} {...eagerImageProps} style={getEditorialMediaCropImageStyle(poetImageCrop)} />
          </span>
        ) : null}
        <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'}><strong>{data.poesia.autore}</strong><em className="correspondence-entry-full-copy">{getCorrespondenceExcerpt(data.poesia.fonte || getFirstSentence(data.poesia.testo), 58)}</em><em className="correspondence-entry-export-copy">{exportPoemSource}</em></span>
      </span>
      {!isSocialPresentation && poemImageAvailable ? <TavolaProgressiveBlur imageUrl={poemImageUrl} imageStyle={getEditorialMediaCropImageStyle(poetImageCrop)} /> : null}
      <ContinueReadingHint lingua={lingua} photoFocus={photoFocus && poemImageAvailable} />
    </TavolaPhotoButton>
  ) : null;

  const bibleEntry = (
    <button type="button" className="correspondence-reading correspondence-bible" onClick={() => scrollTo('bibbia')}>
      <span className="correspondence-reading-label"><BookOpen aria-hidden="true" />{t('correspondenceBible', lingua)}</span>
      <span className={`correspondence-reading-content${bibleImageAvailable ? ' has-image' : ''}`}>
        {bibleImageAvailable ? (
          /* eslint-disable-next-line @next/next/no-img-element -- dynamic proxied media must remain usable by the DOM export */
          <img draggable={false} src={bibleImageUrl} alt="" onError={() => markMediaUnavailable(bibleImageUrl)} {...eagerImageProps} />
        ) : null}
        <span><strong>{data.bibbia.fonte}</strong><em className="correspondence-entry-full-copy">{getCorrespondenceExcerpt(getFirstSentence(data.bibbia.testo), 58)}</em>{!isSocialPresentation ? <em className="tavola-bible-excerpt">{getCorrespondenceExcerpt(data.bibbia.testo, 240)}</em> : null}<em className="correspondence-entry-export-copy">{getFirstSentence(data.bibbia.testo)}</em></span>
      </span>
      <ContinueReadingHint lingua={lingua} />
    </button>
  );

  const apodEntry = apod ? (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={apodImageAvailable ? apodImageUrl : null} photoFocus={photoFocus} type="button" className={`correspondence-entry correspondence-apod${photoClass}`} onClick={() => scrollTo('apod')}>
      <span data-photo-ink={isSocialPresentation ? undefined : 'top'} className="correspondence-entry-label"><Telescope aria-hidden="true" />{t('correspondenceApod', lingua)}</span>
      <span className="correspondence-entry-content">
        {apodImageAvailable ? (
          /* eslint-disable-next-line @next/next/no-img-element -- APOD is proxied dynamic editorial media and must remain available to the DOM export */
          <img draggable={false} src={apodImageUrl} alt="" onError={() => markMediaUnavailable(apodImageUrl)} {...eagerImageProps} />
        ) : <span className="correspondence-missing-media" aria-hidden="true"><Telescope /></span>}
        <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'}><strong>{lingua === 'IT' ? apod.title_it : apod.title_en}</strong><em>NASA APOD</em></span>
      </span>
      {!isSocialPresentation && apodImageAvailable ? <TavolaProgressiveBlur imageUrl={apodImageUrl} /> : null}
      <ContinueReadingHint lingua={lingua} photoFocus={photoFocus && apodImageAvailable} />
    </TavolaPhotoButton>
  ) : null;

  // One artwork, one navigation target. On phones this wrapper remains
  // transparent to the original grid; desktop places it in the closing triptych.
  const seasonalEntry = seasonalArtwork ? (
    <TavolaPhotoButton immersive={!isSocialPresentation} photoSource={seasonalArtworkImageAvailable ? seasonalArtwork.imageUrl : null} photoFocus={photoFocus} type="button" className={`daily-correspondences-seasonal${photoClass}${isSocialPresentation ? '' : ' tavola-seasonal-card'}`} onClick={openSeasonalArtwork}>
      <span className="daily-correspondences-seasonal-label daily-correspondences-seasonal-full-label">{t('seasonalArtwork', lingua)}</span>
      {!isSocialPresentation ? <span data-photo-ink="top" className="tavola-seasonal-label"><Palette aria-hidden="true" />{t('tavolaSeasonalArtwork', lingua)}</span> : null}
      <span className="daily-correspondences-seasonal-label daily-correspondences-seasonal-export-label">{lingua === 'IT' ? 'L’opera stagionale' : t('seasonalArtwork', lingua)}</span>
      <span className="daily-correspondences-seasonal-preview" aria-hidden="true">
        {seasonalArtworkImageAvailable ? (
          /* eslint-disable-next-line @next/next/no-img-element -- original seasonal media remains available to the DOM export */
          <img draggable={false} src={seasonalArtwork.imageUrl} alt="" onError={() => markMediaUnavailable(seasonalArtwork.imageUrl)} {...eagerImageProps} />
        ) : <Palette aria-hidden="true" />}
      </span>
      <span data-photo-ink={isSocialPresentation ? undefined : 'bottom'} className="daily-correspondences-seasonal-copy"><strong>{seasonalArtwork.title}</strong><em>{seasonalArtwork.artist}{seasonalArtwork.year ? ` · ${seasonalArtwork.year}` : ''}</em></span>
      <small className={photoFocus ? 'tavola-museum-invitation' : undefined}>{photoFocus ? <span>{t('seasonalArtworkOpen', lingua)}</span> : t('seasonalArtworkOpen', lingua)} <ArrowDown aria-hidden="true" strokeWidth={1.7} /></small>
      {!isSocialPresentation && seasonalArtworkImageAvailable ? <TavolaProgressiveBlur imageUrl={seasonalArtwork.imageUrl} /> : null}
      {!photoFocus ? <ContinueReadingHint lingua={lingua} iconOnly /> : null}
      {!isSocialPresentation ? <TavolaCornerTab lingua={lingua} /> : null}
    </TavolaPhotoButton>
  ) : null;

  return (
    <section
      id={isSocialPresentation ? undefined : 'corrispondenze'}
      className={`daily-correspondences ${isDark ? 'is-dark' : ''}${isSocialPresentation ? ' correspondence-export-frame social-story-export-root' : ''}`}
      data-social-story={isSocialPresentation ? 'all-in-one' : undefined}
      data-social-story-root={isSocialPresentation ? 'true' : undefined}
      aria-labelledby={isSocialPresentation ? 'social-correspondences-title' : 'correspondences-title'}
    >
      <article
        className={`daily-correspondences-sheet ${isDark ? 'is-dark' : ''}${isSocialPresentation ? ' daily-correspondences-export correspondence-complete-folio' : ' is-immersive-desktop'}`}
        data-seal-color={sealColor}
        style={!isSocialPresentation ? {
          '--tavola-section-font': garamond.style.fontFamily,
          '--tavola-photo-rest-saturation': TAVOLA_PHOTO_FOCUS_SATURATION,
          '--tavola-photo-rest-contrast': TAVOLA_PHOTO_FOCUS_CONTRAST,
        } as CSSProperties : undefined}
      >
        <header className="daily-correspondences-header">
          <span id={isSocialPresentation ? undefined : 'correspondences-title'} className="daily-correspondences-kicker">{t('correspondencesTitle', lingua)}</span>
          {presentation === 'home' ? (
            <time dateTime={dataIso} className={`daily-correspondences-home-date ${garamond.className}`}>
              {formatBookmarkDate(dataIso, lingua)}
            </time>
          ) : null}
          <span className={`${janeAust.className} jane-aust-wordmark daily-correspondences-export-title`}>{t('dayTitle', lingua)}</span>
          <span className="daily-correspondences-export-ornament" aria-hidden="true"><Flower2 strokeWidth={1.1} /></span>
          <span className="daily-correspondences-export-date">{formatExLibrisDate(dataIso)}</span>
          <span className="daily-correspondences-edition">{t('edition', lingua)} {dayOfYear}/{totalDays}</span>
        </header>

        {!isSocialPresentation ? (
          <div className="daily-correspondences-author-intro" aria-label={`${t('authorIntro', lingua)} ${data.autore_giorno}`}>
            <p className={`${janeAust.className} jane-aust-wordmark`}>{t('authorIntro', lingua)}</p>
            <h2>
              <span className={`daily-correspondences-author-intro-name${authorIntroHighlighted ? ' is-highlighted' : ''}`}>
                <TypewriterText text={data.autore_giorno} startDelay={360} onComplete={markAuthorIntroComplete} />
              </span>
            </h2>
            {guidingTheme ? <div className={`${garamond.className} daily-correspondences-guiding-theme`}>“{guidingTheme}”</div> : null}
          </div>
        ) : null}

        {isSocialPresentation ? (
          <div className="daily-correspondences-intro">
            <h2 id="social-correspondences-title" className="daily-correspondences-copy">{t('correspondencesCopy', lingua)}</h2>
          </div>
        ) : null}

        <div className="daily-correspondences-complete-body" data-has-trace={renderableTrace ? 'true' : 'false'} data-promote-apod="false">
          {isSocialPresentation ? (
            <>
              <div className="daily-correspondences-grid" data-has-trace={renderableTrace ? 'true' : 'false'}>
                {authorEntry}{wordEntry}{saintEntry}{artworkEntry}{musicEntry}
                <div className="daily-correspondences-sky-band">
                  {skyEntry}{apodEntry}
                </div>
              </div>
              <div className="daily-correspondences-readings">{poemEntry}{bibleEntry}</div>
              {seasonalEntry}
            </>
          ) : (
            <>
              {authorEntry}
              <div className="tavola-side-column tavola-left-column">{wordEntry}{poemEntry}{bibleEntry}</div>
              <div className="tavola-side-column tavola-right-column" data-has-trace={displayedTrace ? 'true' : 'false'}>{saintEntry}{artworkEntry}{musicEntry}</div>
              <div className="tavola-closing-band">
                <div className="daily-correspondences-sky-band">{skyEntry}{apodEntry}</div>
                {seasonalEntry}
              </div>
            </>
          )}

        </div>

        <div className="daily-correspondences-closure">
          <footer className="daily-correspondences-footer">
            <div className={`daily-wax-seal daily-correspondences-wax-seal seal-${sealColor}`} aria-label={`${t('waxSealAria', lingua)}: ${data.autore_giorno}`}>
              <div className="daily-wax-seal-inner">
                <span className="seal-initials">{getInitials(data.autore_giorno)}</span>
                <span className="seal-date">{formatExLibrisDate(dataIso)}</span>
                <span className="seal-edition">{t('edition', lingua)}<br />{`${t('number', lingua)} ${dayOfYear} ${t('of', lingua)} ${totalDays}`}</span>
              </div>
            </div>
          </footer>
          <div className="daily-correspondences-actions" data-export-ignore>
            <button type="button" className="daily-correspondences-follow notebook-action notebook-action-primary" onClick={() => scrollTo('autore')}>
              <span>{t('correspondencesFollow', lingua)}</span>
              <BookOpen aria-hidden="true" strokeWidth={1.7} />
            </button>
            {onOpenStories ? (
              <button type="button" className="daily-correspondences-download notebook-action notebook-action-secondary daily-correspondences-stories" onClick={onOpenStories}>
                <Images aria-hidden="true" strokeWidth={1.65} />
                <span>{t('socialStories', lingua)}</span>
              </button>
            ) : null}
          </div>
        </div>
      </article>
      {isSocialPresentation ? <span className="social-story-watermark">{getCanonicalSiteLabel()}</span> : null}
    </section>
  );
}
