'use client';

import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './MuseumRoom.css';
import { clampMuseumCamera, getMuseumCameraPose, museumCameraTransform, RESTING_MUSEUM_CAMERA, type MuseumCameraPose } from '@/lib/museum-camera';
import SceneRenderer from '@/components/scene/SceneRenderer';
import type { SceneDraft, SceneViewport } from '@/lib/scene-draft';
import { getSeasonalArtwork, getLocalizedSeasonalArtwork, type SeasonId, type SeasonalArtwork } from '@/lib/seasonal-artwork';
import { useAudio } from '@/app/components/AudioProvider';
import { getCanonicalDayUrl, getCanonicalMuseumUrl, getCanonicalSiteLabel, getPublicDayPath, getPublicMuseumPath, isPublicMuseumPath } from '@/lib/public-urls';
import { FileDown, Share2 } from 'lucide-react';
import type { MuseumRoomExportFormat } from './museumRoomExport';
import { getMuseumRoomPreset } from '@/lib/museum-rooms';
import { getMuseumFrameCssVariables, resolveMuseumFrame } from '@/lib/museum-frames';
import { getMuseumGuidedObservation, type MuseumGuidedObservation } from '@/lib/museum-guided-observation';
import {
  createMuseumCuratorialRequestCache,
  getMuseumCuratorialObservationCacheKey,
  resolveMuseumCuratorialObservationPayload,
  type CachedMuseumObservation,
  type MuseumCuratorialObservationPayload,
} from '@/lib/museum-curatorial-prefetch';
import { t } from '@/lib/translation';
import { localizeMuseumCuratorialObservation } from '@/lib/museum-curatorial-translation';
import { garamond } from '@/lib/fonts';
import { MuseumObservationIris, MuseumObservationPanel } from './MuseumGuidedObservation';
import { MuseumMobileGuidedObservation } from './MuseumMobileGuidedObservation';
import { useMuseumGuidedObservation, type MuseumViewMode } from './useMuseumGuidedObservation';
import { useMuseumArtworkTooltip } from './useMuseumArtworkTooltip';

// Keep the line-only variant available for a one-line dark-mode swap.
const darkNotebookBackground = '/images/sfondo-taccuino-dark-paper.webp';

const CAPTION_TRANSLATIONS = {
  badge: {
    IT: 'OPERA STAGIONALE sullo sfondo',
    EN: 'SEASONAL ARTWORK in background',
    FR: 'ŒUVRE SAISONNIÈRE en arrière-plan',
    DE: 'SAISONALES KUNSTWERK im Hintergrund',
    ES: 'OBRA ESTACIONAL en el fondo',
    PT: 'OBRA SAZONAL no fundo',
  },
  hint: {
    IT: '(Muovi il cursore)',
    EN: '(Move cursor)',
    FR: '(Bougez le curseur)',
    DE: '(Maus bewegen)',
    ES: '(Mueve el cursor)',
    PT: '(Mova o cursor)',
  },
  clickToShowText: {
    IT: '← Torna alla Home',
    EN: '← Back to Home',
    FR: '← Retour à l’accueil',
    DE: '← Zurück zur Startseite',
    ES: '← Volver al inicio',
    PT: '← Voltar ao início',
  },
  accessibilityLabel: {
    IT: 'Opera stagionale in trasparenza',
    EN: 'Seasonal artwork revealed in the background',
    FR: 'Œuvre saisonnière révélée en arrière-plan',
    DE: 'Saisonales Kunstwerk im Hintergrund enthüllt',
    ES: 'Obra estacional revelada en el fondo',
    PT: 'Obra sazonal revelada no fundo',
  }
};

const MUSEUM_ROOM_TRANSLATIONS = {
  IT: 'SALA DEL GIORNO',
  EN: 'ROOM OF THE DAY',
  FR: 'SALLE DU JOUR',
  DE: 'SAAL DES TAGES',
  ES: 'SALA DEL DÍA',
  PT: 'SALA DO DIA',
} as const;

const MUSEUM_DATE_LOCALES = {
  IT: 'it-IT',
  EN: 'en-GB',
  FR: 'fr-FR',
  DE: 'de-DE',
  ES: 'es-ES',
  PT: 'pt-PT',
} as const;

const MUSEUM_DOWNLOAD_TRANSLATIONS = {
  IT: { action: 'Download', preparing: 'Preparazione…', menu: 'Scegli il formato', jpeg: 'JPEG · leggero', png: 'PNG · massima qualità', recommended: 'Consigliato', error: 'Non è stato possibile esportare la stanza. Riprova.' },
  EN: { action: 'Download', preparing: 'Preparing…', menu: 'Choose format', jpeg: 'JPEG · light', png: 'PNG · maximum quality', recommended: 'Recommended', error: 'The room could not be exported. Please try again.' },
  FR: { action: 'Télécharger', preparing: 'Préparation…', menu: 'Choisir le format', jpeg: 'JPEG · léger', png: 'PNG · qualité maximale', recommended: 'Recommandé', error: 'Impossible d’exporter la salle. Réessayez.' },
  DE: { action: 'Download', preparing: 'Vorbereitung…', menu: 'Format wählen', jpeg: 'JPEG · kompakt', png: 'PNG · höchste Qualität', recommended: 'Empfohlen', error: 'Der Raum konnte nicht exportiert werden. Bitte erneut versuchen.' },
  ES: { action: 'Descargar', preparing: 'Preparando…', menu: 'Elegir formato', jpeg: 'JPEG · ligero', png: 'PNG · máxima calidad', recommended: 'Recomendado', error: 'No se pudo exportar la sala. Inténtalo de nuevo.' },
  PT: { action: 'Transferir', preparing: 'A preparar…', menu: 'Escolher formato', jpeg: 'JPEG · leve', png: 'PNG · qualidade máxima', recommended: 'Recomendado', error: 'Não foi possível exportar a sala. Tente novamente.' },
} as const;

const MUSEUM_SHARE_TRANSLATIONS = {
  IT: { action: 'Condividi', copied: 'Link della Sala copiato.', error: 'Non è stato possibile copiare il link della Sala.' },
  EN: { action: 'Share', copied: 'Room link copied.', error: 'The room link could not be copied.' },
  FR: { action: 'Partager', copied: 'Lien de la salle copié.', error: 'Impossible de copier le lien de la salle.' },
  DE: { action: 'Teilen', copied: 'Link zum Saal kopiert.', error: 'Der Saal-Link konnte nicht kopiert werden.' },
  ES: { action: 'Compartir', copied: 'Enlace de la sala copiado.', error: 'No se pudo copiar el enlace de la sala.' },
  PT: { action: 'Partilhar', copied: 'Ligação da sala copiada.', error: 'Não foi possível copiar a ligação da sala.' },
} as const;

export default function ParallaxBackground({
  children,
  season,
  dataIso,
  showEspresso = false,
  captionClassName = '',
  language = 'IT',
  seasonalArtworkOverride,
  sceneDraft,
  sceneViewport,
  editorHideContent = false,
  museumPreview = false,
  homePaperSurface = false,
  initialMuseum = false,
  onMuseumExit,
  footerInView = false,
  footerHeight = 0,
}: {
  children: React.ReactNode;
  season?: SeasonId;
  dataIso?: string;
  showEspresso?: boolean;
  captionClassName?: string;
  language?: string;
  sealColor?: string;
  seasonalArtworkOverride?: SeasonalArtwork | null;
  sceneDraft?: SceneDraft;
  sceneViewport?: SceneViewport;
  forceSeasonalArtwork?: boolean;
  editorHideContent?: boolean;
  museumPreview?: boolean;
  homePaperSurface?: boolean;
  initialMuseum?: boolean;
  onMuseumExit?: () => void;
  footerInView?: boolean;
  footerHeight?: number;
}) {
  const rawArtwork = useMemo(() => seasonalArtworkOverride ?? (season ? getSeasonalArtwork(season, dataIso) : undefined), [dataIso, season, seasonalArtworkOverride]);
  const seasonalArtwork = useMemo(() => seasonalArtworkOverride ?? getLocalizedSeasonalArtwork(rawArtwork, language), [language, rawArtwork, seasonalArtworkOverride]);
  const museumRoom = getMuseumRoomPreset(dataIso, seasonalArtwork?.id);
  const museumFrame = useMemo(() => resolveMuseumFrame(museumRoom.frameId), [museumRoom.frameId]);
  const hasSeasonalReveal = Boolean(seasonalArtwork?.imageUrl);
  const langKey = (language as 'IT' | 'EN' | 'FR' | 'DE' | 'ES' | 'PT') || 'EN';
  const { setAmbience } = useAudio();
  const imageRef = useRef<HTMLDivElement>(null);
  const deskLayerRef = useRef<HTMLDivElement>(null);
  const lineArtRef = useRef<HTMLDivElement>(null);
  const seasonalRevealRef = useRef<HTMLDivElement>(null);
  const seasonalCaptionRef = useRef<HTMLElement>(null);
  const mainArtworkRef = useRef<HTMLDivElement>(null);
  const museumPaintingRef = useRef<HTMLImageElement>(null);
  const mainExhibitRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const museumRoomRef = useRef<HTMLDivElement>(null);
  const roomExitRef = useRef<HTMLButtonElement>(null);
  const roomTriggerRef = useRef<HTMLElement | null>(null);
  const [dark, setDark] = useState(false);
  const [isArtworkSolo, setIsArtworkSolo] = useState((museumPreview || initialMuseum) && hasSeasonalReveal);
  const [museumObservationCache] = useState(() => createMuseumCuratorialRequestCache<CachedMuseumObservation>(15_000));
  const [loadedMuseumObservation, setLoadedMuseumObservation] = useState<{ key: string; detail?: MuseumGuidedObservation; details?: MuseumGuidedObservation[] } | null>(
    () => museumPreview && seasonalArtwork ? { key: getMuseumCuratorialObservationCacheKey(seasonalArtwork.id, seasonalArtwork.imageUrl, langKey), detail: getMuseumGuidedObservation(seasonalArtwork.id, seasonalArtwork.imageUrl) } : null,
  );
  const [isExitingSolo, setIsExitingSolo] = useState(false);
  const [museumMode, setMuseumMode] = useState<MuseumViewMode>('room');
  const isArtworkZoomed = museumMode === 'manual';
  const [cameraPose, setCameraPose] = useState<MuseumCameraPose>(RESTING_MUSEUM_CAMERA);
  const [isMobileObservationCardExpanded, setIsMobileObservationCardExpanded] = useState(false);
  const [isDraggingCamera, setIsDraggingCamera] = useState(false);
  const [isExportingRoom, setIsExportingRoom] = useState(false);
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false);
  const [museumExportError, setMuseumExportError] = useState<string | null>(null);
  const [museumShareStatus, setMuseumShareStatus] = useState('');
  const roomExportInFlightRef = useRef(false);
  const cameraDragRef = useRef<{ pointerId: number; startX: number; startY: number; pose: MuseumCameraPose; moved: boolean } | null>(null);
  const suppressCameraClickRef = useRef(false);
  const prevSolo = useRef(isArtworkSolo);
  const prevSoloForTransition = useRef(isArtworkSolo);
  const museumHistoryState = useRef(isArtworkSolo);
  const observationPanelId = useId();
  const mobileObservationPanelId = `${observationPanelId}-mobile`;
  const observationArtworkId = seasonalArtwork?.id ?? '';
  const observationImageUrl = seasonalArtwork?.imageUrl ?? '';
  const observationKey = observationArtworkId && observationImageUrl
    ? getMuseumCuratorialObservationCacheKey(observationArtworkId, observationImageUrl, langKey)
    : '';
  const legacyObservation = getMuseumGuidedObservation(observationArtworkId, observationImageUrl);
  const cachedMuseumObservation = observationArtworkId && observationImageUrl
    ? museumObservationCache.get(observationArtworkId, observationImageUrl, langKey)
    : undefined;
  const activeLoadedMuseumObservation = loadedMuseumObservation?.key === observationKey
    ? loadedMuseumObservation
    : cachedMuseumObservation ? { key: observationKey, ...cachedMuseumObservation } : null;
  const primaryObservation = isArtworkSolo
    ? activeLoadedMuseumObservation?.detail
    : legacyObservation;
  const resetCameraInteraction = useCallback(() => {
    const pointerId = cameraDragRef.current?.pointerId;
    if (pointerId !== undefined && cameraRef.current?.hasPointerCapture(pointerId)) {
      cameraRef.current.releasePointerCapture(pointerId);
    }
    suppressCameraClickRef.current = false;
    setIsDraggingCamera(false);
    cameraDragRef.current = null;
  }, []);
  const {
    detail: observationDetail,
    index: observationIndex,
    count: observationCount,
    navigate: navigateObservation,
    available: canObserveDetail,
    mobileAvailable: canObserveMobileDetail,
    active: isGuidedObservationActive,
    mobileActive: isMobileGuidedObservationActive,
    mobileTransitioning: isMobileGuidedObservationTransitioning,
    presentation: observationPresentation,
    transitioning: isGuidedObservationTransitioning,
    pageTransition: observationPageTransition,
    triggerRef: observationTriggerRef,
    panelRef: observationPanelRef,
    headingRef: observationHeadingRef,
    mobileTriggerRef: mobileObservationTriggerRef,
    mobilePanelRef: mobileObservationPanelRef,
    mobileHeadingRef: mobileObservationHeadingRef,
    mobileStageRef: mobileObservationStageRef,
    refreshMobileCamera,
    begin: beginGuidedObservation,
    beginMobile: beginMobileGuidedObservation,
    close: closeGuidedObservation,
    reset: resetGuidedObservation,
  } = useMuseumGuidedObservation({
    detail: primaryObservation,
    details: activeLoadedMuseumObservation?.details,
    roomOpen: isArtworkSolo,
    roomRef: museumRoomRef,
    cameraRef,
    imageRef: museumPaintingRef,
    exitRef: roomExitRef,
    setCameraPose,
    setMode: setMuseumMode,
    resetInteraction: resetCameraInteraction,
    allowMobile: !museumPreview,
  });

  useEffect(() => {
    if (!observationArtworkId || !observationImageUrl || !observationKey
      || museumObservationCache.get(observationArtworkId, observationImageUrl, langKey)) return;

    let cancelled = false;
    const fallback = getMuseumGuidedObservation(observationArtworkId, observationImageUrl);
    const request = museumObservationCache.acquire(observationArtworkId, observationImageUrl, async signal => {
      const demo = process.env.NODE_ENV === 'development'
        && new URLSearchParams(window.location.search).get('museumObservationDemo') === '1';
      let observation: CachedMuseumObservation = { detail: fallback };
      try {
        const response = await fetch(`/api/museum/curatorial-detail?artworkId=${encodeURIComponent(observationArtworkId)}${demo ? '&museumObservationDemo=1' : ''}`, {
          cache: 'no-store', signal,
        });
        if (!response.ok) throw new Error('Archivio curatoriale non disponibile.');
        const payload = await response.json() as MuseumCuratorialObservationPayload;
        observation = resolveMuseumCuratorialObservationPayload(payload, observationArtworkId, observationImageUrl, fallback);
      } catch {
        // Keep the existing Italian fallback even if the curator archive is offline.
      }
      try {
        return await localizeMuseumCuratorialObservation(observation, langKey, fetch, signal);
      } catch {
        // A translation outage must never hide a saved curatorial journey.
        return observation;
      }
    }, langKey);
    void request.promise.then(result => {
      if (!cancelled) setLoadedMuseumObservation({ key: observationKey, ...result });
    }).catch(() => {
      if (!cancelled) setLoadedMuseumObservation({ key: observationKey, detail: fallback });
    });
    return () => {
      cancelled = true;
      request.release();
    };
  }, [museumObservationCache, observationArtworkId, observationImageUrl, observationKey, langKey]);

  useEffect(() => {
    if (!isArtworkSolo) return;
    roomTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    roomExitRef.current?.focus({ preventScroll: true });
    return () => roomTriggerRef.current?.focus({ preventScroll: true });
  }, [isArtworkSolo]);

  const closeArtworkZoom = useCallback(() => {
    resetGuidedObservation();
    resetCameraInteraction();
    setMuseumMode('room');
    setCameraPose(RESTING_MUSEUM_CAMERA);
  }, [resetGuidedObservation, resetCameraInteraction]);

  const closeMuseumRoom = useCallback(() => {
    // A route-owned mobile room stays visible until its Home is ready.
    if (onMuseumExit) {
      onMuseumExit();
      return;
    }
    closeArtworkZoom();
    setIsArtworkSolo(false);
    setMuseumShareStatus('');
    if (museumPreview || !dataIso || typeof window === 'undefined' || !isPublicMuseumPath(window.location.pathname)) return;
    if ((window.history.state as { dayAtlasMuseumEntry?: boolean } | null)?.dayAtlasMuseumEntry) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.pathname = getPublicDayPath(dataIso);
    url.searchParams.delete('data');
    url.hash = '';
    window.history.replaceState(window.history.state, '', url);
    document.title = 'Il giorno da custodire';
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', getCanonicalDayUrl(dataIso));
  }, [closeArtworkZoom, dataIso, museumPreview, onMuseumExit]);

  const shareMuseumRoom = useCallback(async () => {
    if (!dataIso || typeof window === 'undefined') return;
    const shareCopy = MUSEUM_SHARE_TRANSLATIONS[langKey] || MUSEUM_SHARE_TRANSLATIONS.EN;
    const url = getCanonicalMuseumUrl(dataIso);
    try {
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: seasonalArtwork?.title ?? 'Sala del giorno · Day Atlas', url });
          setMuseumShareStatus('');
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const input = document.createElement('textarea');
        input.value = url;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.append(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('clipboard_unavailable');
      }
      setMuseumShareStatus(shareCopy.copied);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setMuseumShareStatus(shareCopy.error);
    }
  }, [dataIso, langKey, seasonalArtwork?.title]);

  useEffect(() => {
    if (museumPreview && hasSeasonalReveal) setIsArtworkSolo(true);
    else if (!hasSeasonalReveal) setIsArtworkSolo(false);
  }, [hasSeasonalReveal, museumPreview]);

  useEffect(() => {
    if (!isArtworkSolo && prevSoloForTransition.current) {
      setIsExitingSolo(true);
      const timer = setTimeout(() => {
        setIsExitingSolo(false);
      }, 500);
      return () => clearTimeout(timer);
    }
    prevSoloForTransition.current = isArtworkSolo;
  }, [isArtworkSolo]);

  // Escape steps back before leaving the room.
  useEffect(() => {
    if (!isArtworkSolo) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (isGuidedObservationActive) {
          e.preventDefault();
          closeGuidedObservation();
        } else if (isGuidedObservationTransitioning && e.repeat) return;
        else if (isArtworkZoomed) closeArtworkZoom();
        else {
          closeArtworkZoom();
          setIsArtworkSolo(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeArtworkZoom, closeGuidedObservation, isArtworkSolo, isArtworkZoomed, isGuidedObservationActive, isGuidedObservationTransitioning]);

  // Resize close zoom
  useEffect(() => {
    if (!isArtworkZoomed) return;

    const handleResize = () => closeArtworkZoom();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [closeArtworkZoom, isArtworkZoomed]);

  const toggleZoom = () => {
    if (!isArtworkSolo || suppressCameraClickRef.current) return;
    if (isGuidedObservationActive) {
      closeGuidedObservation();
      return;
    }
    if (isArtworkZoomed) {
      closeArtworkZoom();
      return;
    }
    const frame = mainArtworkRef.current;
    const camera = cameraRef.current;
    if (!frame || !camera) return;
    resetGuidedObservation();
    const frameRect = frame.getBoundingClientRect();
    const cameraRect = camera.getBoundingClientRect();
    // Recover wall coordinates even if a previous approach is still reversing.
    const currentScale = cameraRect.width / camera.offsetWidth;
    setCameraPose(getMuseumCameraPose(camera.offsetWidth, camera.offsetHeight, {
      x: (frameRect.left - cameraRect.left) / currentScale,
      y: (frameRect.top - cameraRect.top) / currentScale,
      width: frameRect.width / currentScale,
      height: frameRect.height / currentScale,
    }));
    setMuseumMode('manual');
  };

  const startCameraDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((!isArtworkZoomed && !isGuidedObservationActive) || event.button !== 0 || (event.target as HTMLElement).closest('a, button')) return;
    const camera = event.currentTarget;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(camera).transform);
    const pose = { scale: matrix.a, x: matrix.m41, y: matrix.m42 };
    suppressCameraClickRef.current = false;
    cameraDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, pose, moved: false };
  };

  const moveCamera = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = cameraDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    suppressCameraClickRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDraggingCamera(true);
    setCameraPose(clampMuseumCamera({
      scale: drag.pose.scale, x: drag.pose.x + dx, y: drag.pose.y + dy,
    }, event.currentTarget.offsetWidth, event.currentTarget.offsetHeight));
  };

  const endCameraDrag = () => {
    cameraDragRef.current = null;
    setIsDraggingCamera(false);
  };

  const bgColor = dark ? '#171614' : homePaperSurface ? '#F3EDE3' : '#F8F6F0';
  const imageOpacity = dark ? 0.102 : 0.13;
  const imageFilter = dark
    ? 'brightness(0.52) saturate(0.42) contrast(0.72)'
    : 'saturate(0.72) brightness(1.04) contrast(0.94)';
  const { tooltipRef: artworkTooltipRef, enter: showArtworkTooltip, move: moveArtworkTooltip, hide: hideArtworkTooltip } = useMuseumArtworkTooltip(
    isArtworkSolo && !isGuidedObservationActive && !isGuidedObservationTransitioning && !isDraggingCamera, museumMode);
  const seasonalCaptionLabel = CAPTION_TRANSLATIONS.accessibilityLabel[langKey] || CAPTION_TRANSLATIONS.accessibilityLabel.EN;
  const seasonalCaptionHint = CAPTION_TRANSLATIONS.hint[langKey] || CAPTION_TRANSLATIONS.hint.EN;
  const seasonalBadgeText = CAPTION_TRANSLATIONS.badge[langKey] || CAPTION_TRANSLATIONS.badge.EN;
  const clickToShowText = CAPTION_TRANSLATIONS.clickToShowText[langKey] || CAPTION_TRANSLATIONS.clickToShowText.EN;
  const museumRoomTitle = MUSEUM_ROOM_TRANSLATIONS[langKey] || MUSEUM_ROOM_TRANSLATIONS.EN;
  const museumDownloadText = MUSEUM_DOWNLOAD_TRANSLATIONS[langKey] || MUSEUM_DOWNLOAD_TRANSLATIONS.EN;
  const museumDate = dataIso
    ? new Intl.DateTimeFormat(MUSEUM_DATE_LOCALES[langKey] || MUSEUM_DATE_LOCALES.EN, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(`${dataIso}T12:00:00`))
    : null;

  useEffect(() => {
    if (!isArtworkSolo || !mainExhibitRef.current || !mainArtworkRef.current) return;

    const exhibit = mainExhibitRef.current;
    const frame = mainArtworkRef.current;
    const label = exhibit.querySelector<HTMLElement>('.museum-wall-label');
    if (!label) return;

    let animationFrame: number | null = null;
    const placeLabel = () => {
      animationFrame = null;
      const exhibitRect = exhibit.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      const gap = Number.parseFloat(getComputedStyle(exhibit).getPropertyValue('--museum-label-gap')) || 32;
      exhibit.style.setProperty('--museum-label-height', `${label.offsetHeight}px`);
      const forceBelow = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
      const fitsOnRight = exhibitRect.right - frameRect.right >= label.offsetWidth + gap;

      if (!forceBelow && fitsOnRight) {
        exhibit.dataset.labelPlacement = 'right';
        exhibit.style.setProperty('--museum-label-left', `${frameRect.right - exhibitRect.left + gap}px`);
        exhibit.style.setProperty('--museum-label-top', `${frameRect.top - exhibitRect.top + frameRect.height / 2}px`);
        return;
      }

      exhibit.dataset.labelPlacement = 'below';
      exhibit.style.removeProperty('--museum-label-left');
      exhibit.style.removeProperty('--museum-label-top');
    };
    const schedulePlacement = () => {
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
      animationFrame = requestAnimationFrame(placeLabel);
    };
    const observer = new ResizeObserver(schedulePlacement);
    observer.observe(exhibit);
    observer.observe(frame);
    observer.observe(label);
    schedulePlacement();

    return () => {
      observer.disconnect();
      if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    };
  }, [isArtworkSolo, seasonalArtwork?.id]);

  useEffect(() => {
    // Legge la classe dark dall'elemento html per sincronizzarsi con il tema
    const update = () => {
      const root = document.documentElement;
      setDark(root.classList.contains('dark') || root.dataset.theme === 'dark');
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const resetMuseumDownload = () => {
      setIsDownloadMenuOpen(false);
      setMuseumExportError(null);
    };
    const handleToggle = () => {
      resetMuseumDownload();
      if (isArtworkSolo) closeMuseumRoom();
      else setIsArtworkSolo(true);
    };
    const handleOpen = () => {
      resetMuseumDownload();
      setIsArtworkSolo(true);
    };
    const handleClose = () => {
      resetMuseumDownload();
      closeMuseumRoom();
    };

    window.addEventListener('toggle-artwork-solo', handleToggle);
    window.addEventListener('open-artwork-solo', handleOpen);
    window.addEventListener('close-artwork-solo', handleClose);

    return () => {
      window.removeEventListener('toggle-artwork-solo', handleToggle);
      window.removeEventListener('open-artwork-solo', handleOpen);
      window.removeEventListener('close-artwork-solo', handleClose);
    };
  }, [closeArtworkZoom, closeMuseumRoom, isArtworkSolo]);

  useLayoutEffect(() => {
    // LoadingNotebook also mounts a background: only the open room owns this class.
    // Apply it before paint and never let an inactive preload remove it on unmount.
    if (!isArtworkSolo) return;
    document.body.classList.add('museum-room-open');
    return () => document.body.classList.remove('museum-room-open');
  }, [isArtworkSolo]);

  useEffect(() => {
    if (museumPreview || !dataIso) return;
    const currentIsMuseum = isPublicMuseumPath(window.location.pathname);
    if (isArtworkSolo && !museumHistoryState.current && !currentIsMuseum) {
      const url = new URL(window.location.href);
      url.pathname = getPublicMuseumPath(dataIso);
      url.searchParams.delete('data');
      url.hash = '';
      window.history.pushState({ ...(window.history.state ?? {}), dayAtlasMuseumEntry: true }, '', url);
      document.title = `${seasonalArtwork?.title ?? 'Sala del giorno'} · Sala del giorno | Day Atlas`;
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', getCanonicalMuseumUrl(dataIso));
    } else if (!isArtworkSolo && currentIsMuseum && !hasSeasonalReveal) {
      const url = new URL(window.location.href);
      url.pathname = getPublicDayPath(dataIso);
      url.searchParams.delete('data');
      url.hash = '';
      window.history.replaceState(window.history.state, '', url);
      document.title = 'Il giorno da custodire';
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', getCanonicalDayUrl(dataIso));
    }
    museumHistoryState.current = isArtworkSolo;
  }, [dataIso, hasSeasonalReveal, isArtworkSolo, museumPreview, seasonalArtwork?.title]);

  useEffect(() => {
    // Route-owned rooms leave Back/Forward to Next, which remounts mobile Home.
    if (museumPreview || !dataIso || onMuseumExit) return;
    const syncFromHistory = () => {
      const shouldOpen = isPublicMuseumPath(window.location.pathname);
      if (shouldOpen && !hasSeasonalReveal) {
        const url = new URL(window.location.href);
        url.pathname = getPublicDayPath(dataIso);
        url.searchParams.delete('data');
        url.hash = '';
        window.history.replaceState(window.history.state, '', url);
        document.title = 'Il giorno da custodire';
        document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', getCanonicalDayUrl(dataIso));
        museumHistoryState.current = false;
        setIsArtworkSolo(false);
        return;
      }
      museumHistoryState.current = shouldOpen;
      setIsArtworkSolo(shouldOpen);
      document.title = shouldOpen ? `${seasonalArtwork?.title ?? 'Sala del giorno'} · Sala del giorno | Day Atlas` : 'Il giorno da custodire';
      document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href', shouldOpen ? getCanonicalMuseumUrl(dataIso) : getCanonicalDayUrl(dataIso));
    };
    window.addEventListener('popstate', syncFromHistory);
    return () => window.removeEventListener('popstate', syncFromHistory);
  }, [dataIso, hasSeasonalReveal, museumPreview, seasonalArtwork?.title, onMuseumExit]);

  useEffect(() => {
    setAmbience(isArtworkSolo ? 'museum' : 'home');
  }, [isArtworkSolo, setAmbience]);

  useEffect(() => () => setAmbience('home'), [setAmbience]);

  const exportMuseumRoom = async (format: MuseumRoomExportFormat) => {
    if (roomExportInFlightRef.current || !museumRoomRef.current || !dataIso) return;
    roomExportInFlightRef.current = true;
    setIsDownloadMenuOpen(false);
    setMuseumExportError(null);
    setIsExportingRoom(true);
    try {
      const { downloadMuseumRoom } = await import('./museumRoomExport');
      await downloadMuseumRoom(museumRoomRef.current, dataIso, format);
    } catch (error) {
      console.error('Museum room export failed', error);
      setMuseumExportError(museumDownloadText.error);
    } finally {
      roomExportInFlightRef.current = false;
      setIsExportingRoom(false);
    }
  };

  useEffect(() => {
    let frame: number | null = null;
    let scrollIdleTimer: number | null = null;
    let maxScroll = 1;
    let travel = window.innerHeight * 0.5;
    let targetY = 0;
    let currentY = 0;
    let initialized = false;

    const paintParallax = () => {
      const image = imageRef.current;
      if (!image) {
        frame = null;
        return;
      }

      // Track the scroll position in one paint instead of chasing it with a
      // long-lived animation loop. The latter kept the page busy during fast
      // wheel/trackpad gestures and made sections appear late.
      currentY = targetY;

      const transform = `translate3d(0, ${currentY.toFixed(2)}px, 0)`;
      image.style.transform = transform;
      if (deskLayerRef.current) deskLayerRef.current.style.transform = transform;
      frame = null;
    };

    const updateTarget = (immediate = false) => {
      const scrollProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      targetY = -(scrollProgress * travel);
      if (!initialized || immediate) {
        currentY = targetY;
        initialized = true;
      }
      if (frame === null) frame = window.requestAnimationFrame(paintParallax);
    };

    const updateMetrics = () => {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      travel = window.innerHeight * 0.5;
      updateTarget(!initialized);
    };

    const handleScroll = () => {
      // The page has a handful of editorial entrance animations. If a wheel
      // gesture starts while one of them is still delayed, the card surface
      // can be painted before its text, which reads as a blank beige block.
      // Mark the document immediately so CSS can finish those animations in
      // the same frame as the first scroll event.
      const root = document.documentElement;
      root.classList.add('has-scrolled');
      root.classList.add('is-scrolling');
      if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(() => {
        scrollIdleTimer = null;
        root.classList.remove('is-scrolling');
      }, 180);
      updateTarget();
    };
    const resizeObserver = new ResizeObserver(updateMetrics);

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', updateMetrics);
    resizeObserver.observe(document.documentElement);
    updateMetrics();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', updateMetrics);
      resizeObserver.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
      document.documentElement.classList.remove('is-scrolling');
    };
  }, []);

  useEffect(() => {
    const reveal = seasonalRevealRef.current;
    const lineArt = lineArtRef.current;
    if (!reveal || !lineArt || !hasSeasonalReveal) return;
    const caption = seasonalCaptionRef.current;

    if (isArtworkSolo) {
      reveal.style.opacity = '1';
      caption?.classList.add('is-visible');
      return () => {
        reveal.style.opacity = '';
        caption?.classList.remove('is-visible');
      };
    }

    caption?.classList.remove('is-visible');

    const pointerQuery = window.matchMedia(
      '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)',
    );
    let frame: number | null = null;
    let hideTimer: number | null = null;
    let initialized = false;
    let targetX = 0;
    let targetY = 0;
    let headX = 0;
    let headY = 0;
    let wakeX = 0;
    let wakeY = 0;
    let tailX = 0;
    let tailY = 0;
    let previousTargetX = 0;
    let previousTargetY = 0;
    let velocity = 0;
    const readabilityZones = Array.from(
      document.querySelectorAll<HTMLElement>('[data-reveal-readability]'),
    );

    const setPaintVariable = (name: string, value: string) => {
      reveal.style.setProperty(name, value);
      lineArt.style.setProperty(name, value);
    };

    const getReadabilityProtection = (x: number, y: number) => {
      return readabilityZones.reduce((strongest, zone) => {
        const rect = zone.getBoundingClientRect();
        const distanceX = Math.max(rect.left - x, 0, x - rect.right);
        const distanceY = Math.max(rect.top - y, 0, y - rect.bottom);
        const distance = Math.hypot(distanceX, distanceY);
        const strength = Math.max(0, Math.min(1, 1 - distance / 150));
        return Math.max(strongest, strength);
      }, 0);
    };

    const paintFrame = (time: number) => {
      headX += (targetX - headX) * 0.3;
      headY += (targetY - headY) * 0.3;
      tailX += (headX - tailX) * 0.085;
      tailY += (headY - tailY) * 0.085;
      wakeX = (headX + tailX) / 2;
      wakeY = (headY + tailY) / 2;
      velocity *= 0.91;

      const pulse = Math.sin(time * 0.006) * 9;
      const trailDistance = Math.hypot(headX - tailX, headY - tailY);
      const headRadiusX = Math.min(215, 128 + velocity * 1.7 + pulse);
      const headRadiusY = Math.min(170, 108 + velocity * 0.72 - pulse * 0.35);
      const wakeRadius = Math.min(228, Math.max(94, trailDistance * 0.54 + 48));
      const tailRadius = Math.min(108, 72 + trailDistance * 0.09);

      setPaintVariable('--paint-head-x', `${headX}px`);
      setPaintVariable('--paint-head-y', `${headY}px`);
      setPaintVariable('--paint-wake-x', `${wakeX}px`);
      setPaintVariable('--paint-wake-y', `${wakeY}px`);
      setPaintVariable('--paint-tail-x', `${tailX}px`);
      setPaintVariable('--paint-tail-y', `${tailY}px`);
      setPaintVariable('--paint-head-rx', `${headRadiusX}px`);
      setPaintVariable('--paint-head-ry', `${headRadiusY}px`);
      setPaintVariable('--paint-wake-r', `${wakeRadius}px`);
      setPaintVariable('--paint-tail-r', `${tailRadius}px`);

      const distance =
        Math.abs(targetX - headX) +
        Math.abs(targetY - headY) +
        Math.abs(headX - wakeX) +
        Math.abs(headY - wakeY);

      if (distance > 0.8 || velocity > 0.3) {
        frame = window.requestAnimationFrame(paintFrame);
      } else {
        frame = null;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!pointerQuery.matches || event.pointerType === 'touch') return;

      targetX = event.clientX;
      targetY = event.clientY;
      if (!initialized) {
        headX = wakeX = tailX = targetX;
        headY = wakeY = tailY = targetY;
        previousTargetX = targetX;
        previousTargetY = targetY;
        initialized = true;
      }

      const pointerDistance = Math.hypot(
        targetX - previousTargetX,
        targetY - previousTargetY,
      );
      velocity = Math.min(52, velocity * 0.45 + pointerDistance * 0.55);
      previousTargetX = targetX;
      previousTargetY = targetY;
      const readabilityProtection = getReadabilityProtection(targetX, targetY);
      const regularOpacity = dark ? 0.82 : 0.82;
      const protectedOpacity = dark ? 0.44 : 0.36;
      const revealOpacity =
        regularOpacity - (regularOpacity - protectedOpacity) * readabilityProtection;

      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      reveal.style.opacity = revealOpacity.toFixed(3);
      lineArt.classList.add('is-disturbed');
      caption?.classList.add('is-visible');
      if (frame === null) frame = window.requestAnimationFrame(paintFrame);
    };

    const hideReveal = () => {
      reveal.style.opacity = '0';
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        lineArt.classList.remove('is-disturbed');
        hideTimer = null;
      }, 360);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', hideReveal);
    document.documentElement.addEventListener('pointerleave', hideReveal);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', hideReveal);
      document.documentElement.removeEventListener('pointerleave', hideReveal);
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      caption?.classList.remove('is-visible');
      reveal.style.opacity = '';
    };
  }, [dark, hasSeasonalReveal, season, isArtworkSolo]);

  useEffect(() => {
    if (!hasSeasonalReveal) return;

    if (prevSolo.current === isArtworkSolo) {
      return;
    }
    prevSolo.current = isArtworkSolo;

    if (isArtworkSolo) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }

    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [isArtworkSolo, hasSeasonalReveal]);



  const pageLayers = (
    <>
      {/* Sfondo solido che copre tutta la viewport incluse le barre Safari iOS */}
      <div
        className="safe-viewport-backdrop fixed z-0 pointer-events-none"
        style={{ backgroundColor: bgColor, transition: 'background-color 300ms' }}
      />

      {hasSeasonalReveal && seasonalArtwork && (
        <div
          ref={seasonalRevealRef}
          aria-hidden={true}
          className={[
            'seasonal-paint-reveal',
            `season-${season}`,
            `artwork-${seasonalArtwork.id}`,
            'safe-viewport-backdrop fixed z-0 pointer-events-none',
            dark ? 'is-dark' : '',
          ].join(' ')}
          style={{
            backgroundImage: `url('${seasonalArtwork.imageUrl}')`,
            backgroundPosition: seasonalArtwork.revealPosition,
            opacity: isArtworkSolo ? 0 : undefined,
            transition: 'opacity 400ms ease-in-out',
          }}
        />
      )}

      {hasSeasonalReveal && seasonalArtwork && (
        <div
          ref={museumRoomRef}
          data-museum-export-root
          data-museum-mode={museumMode}
          data-museum-room={museumRoom.id}
          data-museum-frame-requested={museumRoom.frameId}
          data-museum-frame={museumFrame.id}
          aria-hidden={!isArtworkSolo}
          className={`museum-gallery-room safe-viewport-backdrop fixed inset-0 z-20 overflow-hidden ${
            isArtworkSolo ? 'is-open pointer-events-auto' : 'pointer-events-none'
          } ${isExitingSolo ? 'is-exiting' : ''} ${isArtworkZoomed || isGuidedObservationActive ? 'is-close' : ''} ${isMobileGuidedObservationTransitioning ? 'is-mobile-guided-observation' : ''}`}
          style={{
            '--museum-room-image': `url("${museumRoom.imageUrl}")`,
            '--museum-room-color': museumRoom.wallColor,
            ...getMuseumFrameCssVariables(museumFrame),
            zIndex: isArtworkSolo ? 5 : isExitingSolo ? 20 : 5,
          } as React.CSSProperties}
          inert={!isArtworkSolo}
          onClick={isArtworkSolo && !museumPreview ? () => {
            closeMuseumRoom();
          } : undefined}
        >
          <div ref={artworkTooltipRef} className={`museum-artwork-tooltip ${garamond.variable}`} data-export-ignore aria-hidden="true">
            {t(isArtworkZoomed ? 'museumReduceArtworkZoom' : 'museumEnlargeArtwork', langKey)}
          </div>
          {!museumPreview ? (
            <button
              ref={roomExitRef}
              data-export-ignore
              type="button"
              className="museum-room-exit"
              onClick={(event) => {
                event.stopPropagation();
                closeMuseumRoom();
              }}
            >
              {clickToShowText}
            </button>
          ) : null}

          {!museumPreview ? (
            <div
              className="museum-room-actions"
              data-export-ignore
              onClick={(event) => event.stopPropagation()}
            >
              <div className="museum-room-download">
                <button
                  type="button"
                  className="museum-room-download-trigger"
                  aria-expanded={isDownloadMenuOpen}
                  aria-haspopup="menu"
                  aria-label={isExportingRoom ? museumDownloadText.preparing : museumDownloadText.action}
                  disabled={isExportingRoom}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (roomExportInFlightRef.current) return;
                    setMuseumExportError(null);
                    setIsDownloadMenuOpen((open) => !open);
                  }}
                >
                  <FileDown aria-hidden="true" size={15} strokeWidth={1.7} />
                  <span>{isExportingRoom ? museumDownloadText.preparing : museumDownloadText.action}</span>
                </button>
                {isDownloadMenuOpen && !isExportingRoom ? (
                  <div className="museum-room-download-menu" role="menu" aria-label={museumDownloadText.menu}>
                    <button type="button" role="menuitem" onClick={(event) => { event.stopPropagation(); void exportMuseumRoom('jpeg'); }}>
                      {museumDownloadText.jpeg}
                      <small>{museumDownloadText.recommended}</small>
                    </button>
                    <button type="button" role="menuitem" onClick={(event) => { event.stopPropagation(); void exportMuseumRoom('png'); }}>
                      {museumDownloadText.png}
                    </button>
                  </div>
                ) : null}
                {museumExportError ? <p className="museum-room-download-error" role="alert">{museumExportError}</p> : null}
              </div>
              <button type="button" className="museum-room-share" onClick={() => void shareMuseumRoom()} aria-label={(MUSEUM_SHARE_TRANSLATIONS[langKey] || MUSEUM_SHARE_TRANSLATIONS.EN).action}>
                <Share2 aria-hidden="true" size={15} strokeWidth={1.7} />
                <span>{(MUSEUM_SHARE_TRANSLATIONS[langKey] || MUSEUM_SHARE_TRANSLATIONS.EN).action}</span>
              </button>
              <span className="museum-room-share-status" role="status" aria-live="polite">{museumShareStatus}</span>
            </div>
          ) : null}

          {observationDetail ? (
            <MuseumObservationPanel
              detail={observationDetail}
              language={langKey}
              active={isGuidedObservationActive && observationPresentation === 'desktop'}
              panelId={observationPanelId}
              panelRef={observationPanelRef}
              headingRef={observationHeadingRef}
              onClose={() => closeGuidedObservation()}
              index={observationIndex}
              count={observationCount}
              navigationDisabled={observationPageTransition !== 'idle'}
              onPrevious={() => navigateObservation(-1)}
              onNext={() => navigateObservation(1)}
            />
          ) : null}

          {!museumPreview && observationDetail && canObserveMobileDetail ? (
            <button
              ref={mobileObservationTriggerRef}
              data-export-ignore
              type="button"
              className={`museum-mobile-observation-trigger ${garamond.variable}`}
              aria-controls={mobileObservationPanelId}
              aria-expanded={isMobileGuidedObservationActive}
              aria-label={t('museumObserveDetails', langKey)}
              tabIndex={isArtworkSolo && !isMobileGuidedObservationActive ? 0 : -1}
              onPointerDown={event => event.stopPropagation()}
              onClick={event => {
                event.stopPropagation();
                if (!isMobileGuidedObservationActive) {
                  setIsMobileObservationCardExpanded(false);
                  beginMobileGuidedObservation();
                }
              }}
            >
              <span className="museum-mobile-observation-trigger-mark" aria-hidden="true">◉</span>
              <span>{t('museumObserveDetails', langKey)}</span>
            </button>
          ) : null}

          {/* The wall, floor, frame and label share exactly one camera transform. */}
          <div
            ref={cameraRef}
            className={`museum-camera ${isGuidedObservationTransitioning ? 'is-guided-transition' : ''} ${isDraggingCamera ? 'is-dragging' : ''}`}
            inert={isMobileGuidedObservationTransitioning}
            style={{
              transform: museumCameraTransform(cameraPose),
              // Retain wall grain at every zoom: approximately 1 screen pixel.
              '--museum-guided-room-blur': `${1 / cameraPose.scale}px`,
            } as React.CSSProperties}
            onPointerDown={startCameraDrag}
            onPointerMove={moveCamera}
            onPointerUp={endCameraDrag}
            onPointerCancel={endCameraDrag}
            onClick={(event) => {
              event.stopPropagation();
              if (suppressCameraClickRef.current) {
                suppressCameraClickRef.current = false;
                return;
              }
              if (isGuidedObservationActive) closeGuidedObservation();
              else if (isArtworkZoomed) closeArtworkZoom();
            }}
          >
            <div className="museum-wall-backdrop absolute inset-0 z-0 pointer-events-none" aria-hidden="true" />
            {museumDate && (
              <aside className="museum-room-signage" aria-label={`${museumRoomTitle}, ${getCanonicalSiteLabel()}, ${museumDate}`}>
                <span className="museum-room-signage-title">{museumRoomTitle}</span>
                <span className="museum-room-signage-url">{getCanonicalSiteLabel()}</span>
                <time dateTime={dataIso}>{museumDate}</time>
              </aside>
            )}
            <div className="museum-frame-container">
              <div className="museum-artwork-wrapper relative">
                {/* The painting stays centred while the measured wall space determines label placement. */}
                <div ref={mainExhibitRef} className="museum-main-exhibit flex items-center relative z-10">
                  {/* Today's Main Artwork */}
                  <div
                    ref={mainArtworkRef}
                    onClick={(event) => { event.stopPropagation(); if (suppressCameraClickRef.current) { suppressCameraClickRef.current = false; return; } toggleZoom(); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleZoom();
                      }
                    }}
                    role="button"
                    tabIndex={isArtworkSolo ? 0 : -1}
                    aria-label={`${seasonalArtwork.title} — ${isGuidedObservationActive ? t('museumReturnToArtwork', langKey) : language === 'IT' ? (isArtworkZoomed ? 'Riduci' : 'Osserva da vicino') : (isArtworkZoomed ? 'Zoom out' : 'Look closer')}`}
                    aria-pressed={isArtworkZoomed || isGuidedObservationActive}
                    className={`museum-frame-inner relative outline-none focus-visible:ring-2 focus-visible:ring-[#DE6B58] frame-style-photographic`}
                  >
                    <div className="museum-painting-surface" onPointerEnter={showArtworkTooltip} onPointerMove={moveArtworkTooltip} onPointerLeave={hideArtworkTooltip} onPointerDown={hideArtworkTooltip}>
                      <img
                        ref={museumPaintingRef}
                        src={seasonalArtwork.imageUrl}
                        alt={seasonalArtwork.title}
                        className="museum-frame-image"
                        draggable={false}
                      />
                      {observationDetail ? <MuseumObservationIris detail={observationDetail} active={isGuidedObservationActive} /> : null}
                    </div>
                  </div>

                  {/* A smoked plexiglass museum plate remains on the wall during approach. */}
                  {seasonalArtwork.sourceUrl ? (
                    <a
                      onClick={(event) => event.stopPropagation()}
                      href={seasonalArtwork.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="museum-wall-label relative z-20"
                      title={language === 'IT' ? 'Vedi sul sito del museo / fonte' : 'View on museum / source website'}
                    >
                      <span className="museum-label-mount left" aria-hidden="true" />
                      <span className="museum-label-mount right" aria-hidden="true" />
                      <h4 className="museum-label-title">{seasonalArtwork.title}</h4>
                      <p className="museum-label-meta">
                        <span className="museum-label-artist">{seasonalArtwork.artist}</span>
                        {seasonalArtwork.year && (
                          <span className="museum-label-year"> · {seasonalArtwork.year}</span>
                        )}
                      </p>
                      <p className="museum-label-collection">{seasonalArtwork.collection}</p>
                      {seasonalArtwork.sourceLicenseStatus?.includes('CC BY') ? (
                        <p className="museum-label-collection">{seasonalArtwork.sourceLicenseStatus}</p>
                      ) : null}
                    </a>
                  ) : (
                    <div className="museum-wall-label relative z-20">
                      <span className="museum-label-mount left" aria-hidden="true" />
                      <span className="museum-label-mount right" aria-hidden="true" />
                      <h4 className="museum-label-title">{seasonalArtwork.title}</h4>
                      <p className="museum-label-meta">
                        <span className="museum-label-artist">{seasonalArtwork.artist}</span>
                        {seasonalArtwork.year && (
                          <span className="museum-label-year"> · {seasonalArtwork.year}</span>
                        )}
                      </p>
                      <p className="museum-label-collection">{seasonalArtwork.collection}</p>
                      {seasonalArtwork.sourceLicenseStatus?.includes('CC BY') ? (
                        <p className="museum-label-collection">{seasonalArtwork.sourceLicenseStatus}</p>
                      ) : null}
                    </div>
                  )}
                  {observationDetail ? (
                    <button
                      ref={observationTriggerRef}
                      data-export-ignore
                      type="button"
                      className={`museum-observation-trigger ${garamond.variable}`}
                      aria-controls={observationPanelId}
                      aria-expanded={isGuidedObservationActive}
                      aria-disabled={isGuidedObservationTransitioning || !canObserveDetail}
                      tabIndex={isArtworkSolo && !isGuidedObservationTransitioning && canObserveDetail ? 0 : -1}
                      onPointerDown={event => event.stopPropagation()}
                      onClick={event => {
                        event.stopPropagation();
                        if (isArtworkSolo && !isGuidedObservationTransitioning && canObserveDetail) beginGuidedObservation();
                      }}
                    >
                      <span className="museum-label-mount left" aria-hidden="true" />
                      <span className="museum-label-mount right" aria-hidden="true" />
                      <span className="museum-observation-heading">{t('museumGuidedObservation', langKey)}</span>
                      <span className="museum-observation-arrow" aria-hidden="true">←</span>
                      <span className="museum-observation-action">{t('museumObserveDetail', langKey)}</span>
                    </button>
                  ) : null}
                </div>

              </div>
            </div>

            <div className="museum-bench-foreground" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element -- static decorative foreground asset */}
              <img
                src="/museum/day-atlas-museum-bench.webp"
                alt=""
                aria-hidden="true"
                draggable={false}
              />
            </div>
          </div>
          {!museumPreview && observationDetail ? (
            <MuseumMobileGuidedObservation
              detail={observationDetail}
              language={langKey}
              active={isMobileGuidedObservationActive}
              transitioning={isMobileGuidedObservationTransitioning}
              panelId={mobileObservationPanelId}
              panelRef={mobileObservationPanelRef}
              headingRef={mobileObservationHeadingRef}
              stageRef={mobileObservationStageRef}
              onViewportChange={refreshMobileCamera}
              cardExpanded={isMobileObservationCardExpanded}
              onClose={() => {
                setIsMobileObservationCardExpanded(false);
                closeGuidedObservation();
              }}
              onCardExpandedChange={setIsMobileObservationCardExpanded}
              index={observationIndex}
              count={observationCount}
              navigationDisabled={observationPageTransition !== 'idle'}
              onPrevious={() => navigateObservation(-1)}
              onNext={() => navigateObservation(1)}
            />
          ) : null}
        </div>
      )}

      {!museumPreview && hasSeasonalReveal && seasonalArtwork ? (
        <aside
          ref={seasonalCaptionRef}
          className={`seasonal-artwork-caption ${captionClassName} ${dark ? 'is-dark' : ''} ${isArtworkSolo ? 'is-visible is-solo-mode' : ''} ${isArtworkZoomed ? 'is-zoomed-hidden' : ''} ${footerInView && !isArtworkSolo ? 'is-colophon-hidden' : ''}`}
          aria-hidden={footerInView && !isArtworkSolo ? true : undefined}
          inert={footerInView && !isArtworkSolo}
          aria-label={seasonalCaptionLabel}
          data-reveal-readability
          onClick={() => setIsArtworkSolo((previous) => {
            if (previous) closeArtworkZoom();
            return !previous;
          })}
        >
          {!isArtworkSolo && (
            <span className="seasonal-artwork-badge">{seasonalBadgeText}</span>
          )}
          <span className="seasonal-artwork-hint" style={isArtworkSolo ? { margin: 0 } : undefined}>
            {isArtworkSolo
              ? clickToShowText
              : seasonalCaptionHint}
          </span>
          {!isArtworkSolo && (
            <>
              <cite>{seasonalArtwork.title}</cite>, <time>{seasonalArtwork.year}</time>
              <span className="seasonal-artwork-artist">{seasonalArtwork.artist}</span>
              <span className="seasonal-artwork-collection">{seasonalArtwork.collection}</span>
              {seasonalArtwork.sourceLicenseStatus?.includes('CC BY') ? (
                <a
                  href={seasonalArtwork.imageSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="seasonal-artwork-collection"
                  onClick={(event) => event.stopPropagation()}
                >
                  {seasonalArtwork.sourceLicenseStatus}
                </a>
              ) : null}
            </>
          )}
        </aside>
      ) : null}

      {/* Immagine parallax sovrapposta */}
      <div
        ref={lineArtRef}
        className={`notebook-line-art safe-viewport-backdrop fixed z-0 pointer-events-none overflow-hidden ${
          hasSeasonalReveal ? 'seasonal-line-art' : ''
        }`}
          style={{
            filter: imageFilter,
            opacity: editorHideContent || isArtworkSolo ? 0 : imageOpacity,
            transition: 'opacity 700ms ease',
        }}
      >
        <div
          ref={imageRef}
          className="absolute top-0 left-0 w-full h-[150vh] will-change-transform"
          style={{
            backgroundImage: `url('${dark ? darkNotebookBackground : '/images/sfondo-taccuino.webp'}')`,
            backgroundSize: 'cover',
            backgroundPosition: 'center top',
            backfaceVisibility: 'hidden',
            contain: 'layout paint style',
            transform: 'translate3d(0, 0, 0)',
            willChange: 'transform',
          }}
        />
      </div>

      {homePaperSurface && footerHeight > 0 ? (
        <div
          className="home-illustration-ending"
          aria-hidden="true"
          style={{ height: footerHeight, opacity: editorHideContent || isArtworkSolo ? 0 : 1 }}
        />
      ) : null}

      {showEspresso ? (
        <div
          ref={deskLayerRef}
          aria-hidden="true"
          className={`safe-viewport-backdrop fixed ${homePaperSurface ? 'z-[2]' : 'z-0'} pointer-events-none overflow-hidden`}
          style={{
            backfaceVisibility: 'hidden',
            contain: 'layout paint style',
            willChange: 'transform',
          }}
        >
          <div
            className="desk-still-life-layer"
            style={{
              opacity: editorHideContent || isArtworkSolo ? 0 : 1,
              transform: isArtworkSolo ? 'translate3d(-18px, -14px, 0) scale(0.985)' : 'translate3d(0, 0, 0) scale(1)',
              transition: isArtworkSolo
                ? 'opacity 300ms ease-out, transform 460ms cubic-bezier(0.22, 1, 0.36, 1)'
                : 'opacity 360ms ease-out 220ms, transform 500ms cubic-bezier(0.22, 1, 0.36, 1) 220ms',
              willChange: 'transform, opacity',
            }}
          >
            <SceneRenderer season={season} isDark={dark} draft={sceneDraft} viewport={sceneViewport} />
          </div>
        </div>
      ) : null}

      {/* Contenuto */}
      <div 
        inert={isArtworkSolo || editorHideContent}
        className={`relative z-10 ${hasSeasonalReveal ? 'seasonal-reveal-content' : ''} ${isArtworkSolo ? 'is-artwork-solo' : ''}`}
        style={{
          pointerEvents: isArtworkSolo || editorHideContent ? 'none' : 'auto',
          opacity: editorHideContent ? 0 : undefined,
        }}
      >
        {museumPreview && hasSeasonalReveal ? null : children}
      </div>

      {hasSeasonalReveal && seasonalArtwork ? (
        <div
          aria-hidden="true"
          className={`museum-entry-light safe-viewport-backdrop fixed inset-0 z-30 pointer-events-none ${
            isArtworkSolo ? 'is-active' : ''
          }`}
        />
      ) : null}
    </>
  );

  // This untransformed containing block lets the flow-aligned illustration veil
  // sit below the physical scene. Fixed objects keep their viewport coordinates.
  return homePaperSurface ? (
    <div className="home-parallax-root" style={{
      '--home-ending-fade': '160px',
      '--home-paper-rgb': dark ? '23, 22, 20' : '243, 237, 227',
    } as React.CSSProperties}>
      {pageLayers}
    </div>
  ) : pageLayers;
}
