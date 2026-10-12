'use client';

import { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo, type MouseEvent as ReactMouseEvent } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Settings, Languages, CalendarDays, BookmarkCheck, Bookmark, Sun, Moon, Monitor, SlidersHorizontal, ChevronLeft, ChevronRight, X, Search, Feather, Quote, Type, Church, Music, Telescope, ExternalLink, FileDown, ChevronDown, Sparkles, BookOpen, Mail } from 'lucide-react';

// Custom components
import AuthorExportCard from './AuthorExportCard';
import SaintArtworkCreditLine from './SaintArtworkCreditLine';
import ReadingExportCard, { type ReadingExportCardHandle } from './ReadingExportCard';
import Card from './Card';
import { ShareButton } from '@/components/share/ShareButton';
import ParallaxBackground from '@/components/ui/ParallaxBackground';
import SeasonalBookmark from './SeasonalBookmark';
import DailyPostcard from './DailyPostcard';
import DailySurfaceSelector from './DailySurfaceSelector';
import DailyCorrespondences from './DailyCorrespondences';
import AnnotatedText from './AnnotatedText';
import DailyTraceCard from './DailyTraceCard';
import { SocialStoriesModal } from './SocialStories';
import LoadingNotebook from './LoadingNotebook';
import NotebookQuickNav from './NotebookQuickNav';
import MobileReadingThread from './MobileReadingThread';
import GuestbookModal from './GuestbookModal';
import AuthorWorksDialog from './AuthorWorksDialog';
import { TypewriterText, DecorativeInitialText, EditorialQuoteText } from '@/components/ui/Typography';
import { XIcon, InstagramIcon, CoffeeIcon, SpotifyIcon, YouTubeIcon } from '@/components/ui/Icons';
import WatercolorDivider from '@/components/ui/WatercolorDivider';
import GlobalAudioControl, { HomeMusicButton } from './GlobalAudioControl';
import { useHomePanelPosition } from './useHomePanelPosition';
import { AudioProvider, HomeMusicSync } from './AudioProvider';

// Library utilities & types
import type { SaintArtwork } from '@/lib/saint-artwork';
import type { LanguageCode, SaintArtworkResult, ApodData, DatiTaccuino, DailyTrace, ArchivioItem, SavedSectionId, SavedCardItem, ReadingMedia, ReadingMediaResult } from '@/lib/types';
import { DAILY_SEAL_COLORS, TICKET_DOWNLOAD_EVENT, VISITED_ARCHIVE_STORAGE_KEY, DEFAULT_DAILY_ACCENT, SEAL_COLOR_MAP, notebookNavItems, SHOW_LEGACY_QUOTE_IMAGE_EXPORT } from '@/lib/constants';
import { t } from '@/lib/translation';
import { formatDataItaliana, formatDataMultilingua, formatUtcDate, getRomeDateIso, getSavedVisitedDates, getMonthNumber, getDisplayDate, getDayOfYearInfo, getInitials, getSeason, formatExLibrisDate, isSeasonId, getMarginalia, normalizeArchiveText, parseIsoUtc } from '@/lib/date-utils';
import { getAmbientLightStyle, runWhenIdle, getImageLoadingProps, proxiedImageUrl, type ThemeMode } from '@/lib/browser-utils';
import { getCanonicalBaseUrl, getCanonicalDayUrl, getCanonicalMuseumUrl, getHomeDayEntry, getHomeDayNavigationUrl, parsePublicDayPath, type PublicDayLocation } from '@/lib/public-urls';
import { isDuplicatePendingDayRequest, scheduleDayArrival, shouldInterceptDayAtlasLogoClick } from '@/lib/day-navigation';
import { getSavedCards, persistSavedCards, groupByMonth, getArchiveMonthMood, getArchiveRenderGroups, getPublicArchiveItems, getArchiveGuidingTheme, filterArchiveItems, getArchiveSelectionRestorePlan, getArchiveCenteredScrollTop } from '@/lib/archive-utils';
import ArchivePortrait from './ArchivePortrait';
import ArchiveAuthorName from './ArchiveAuthorName';
import { extractTranslatableText, rebuildTranslatedData } from '@/lib/daily-translation';
import { sanitizeAuthorDescription } from '@/lib/author-description';
import { activeAnnotations } from '@/lib/annotations';
import { sanitizeAuthorWorksCollection } from '@/lib/author-works';
import { isValidApodData } from '@/lib/apod';
import { getRenderableDailyTrace, hasDailyTrace } from '@/lib/manual-day';
import { garamond, caveat, janeAust, masterSignature } from '@/lib/fonts';
import {
  EMPTY_SEASONAL_ARTWORK_CONFIG,
  getLocalizedSeasonalArtwork,
  getSeasonalArtwork,
  getSeasonalArtworkById,
  sanitizeSeasonalArtworkPreview,
  type SeasonalArtworkConfig,
} from '@/lib/seasonal-artwork';
import { getWordSocialCardLayout } from '@/app/lib/wordCardDesign';
import { getWordTitleMetrics, getWordTitleStyle } from '@/lib/word-title';
import { normalizeBibleReference } from '@/app/lib/readingCardDesign';
import { getApodOriginalResolutionUrl } from '@/lib/apod';
import { useTheme } from './ThemeProvider';
import type { EditorialMediaCrops, EditorialMediaOverrides } from '@/lib/editorial-media';
import { sanitizeEditorialShareReveals } from '@/lib/share/reveal';
import { sanitizeEditorialShareStyles } from '@/lib/share/card-style';
import { sanitizeQuotePortraitConfig } from '@/lib/share/quote-portrait';
import type { SceneDraft, SceneViewport } from '@/lib/scene-draft';
import {
  DEFAULT_EDITORIAL_MEDIA_CROP,
  getEditorialAuthorImage,
  getEditorialPoemMedia,
  getRenderableImageUrl,
  getEditorialMediaCropImageStyle,
  getEditorialMediaDocument,
  sanitizeEditorialMediaCrops,
  sanitizeEditorialMediaOverrides,
} from '@/lib/editorial-media';

const eagerImageProps = getImageLoadingProps(true);
const lazyImageProps = getImageLoadingProps();
const PRELOAD_EXIT_DURATION = 820;
const ARCHIVE_POPOVER_MAX_HEIGHT = 480;
const ARCHIVE_BATCH_SIZE = 45;
const ARCHIVE_POPOVER_WIDTH = 440;
const ARCHIVE_POPOVER_VIEWPORT_MARGIN = 16;
const ARCHIVE_POPOVER_GAP = 10;
let latestDayRequestId = 0;

class DayNotFoundError extends Error {
  constructor() {
    super('Requested day was not found');
    this.name = 'DayNotFoundError';
  }
}

const DAILY_TRACE_PREVIEW: DailyTrace = {
  enabled: true,
  title: 'La Breccia di Porta Pia',
  type: 'Xilografia storica',
  dateLabel: '20 settembre 1870',
  source: 'L’Illustrazione popolare',
  description: 'All’alba del 20 settembre 1870 l’artiglieria italiana aprì una breccia nelle Mura Aureliane presso Porta Pia. Poche ore dopo le truppe entrarono a Roma: uno degli ultimi atti del Risorgimento e la fine del potere temporale dello Stato Pontificio.',
  imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/c/c9/La_Breccia_di_Porta_Pia_%E2%80%93_20_settembre_1870.jpg',
  linkUrl: 'https://commons.wikimedia.org/wiki/File:La_Breccia_di_Porta_Pia_%E2%80%93_20_settembre_1870.jpg',
  linkLabel: 'Apri il documento',
  credit: 'Edoardo Matania, incisione di B. Console · Wikimedia Commons',
};

function getHomeDailyTrace(value: unknown, previewEnabled: boolean): DailyTrace | null {
  return hasDailyTrace(value) ? getRenderableDailyTrace(value) : (previewEnabled ? DAILY_TRACE_PREVIEW : null);
}

interface ScrollRevealBadgeProps {
  className: string;
  children: React.ReactNode;
  resetTrigger?: string | null;
  as?: 'div' | 'h3';
}

function ScrollRevealBadge({
  className,
  children,
  as: Component = 'div',
}: ScrollRevealBadgeProps) {
  return (
    <Component className={className}>
      {children}
    </Component>
  );
}

function getReadingMediaCreditLabel(
  lingua: LanguageCode,
  media: ReadingMedia,
) {
  const labels = { IT: 'Ritratto', EN: 'Portrait', FR: 'Portrait', DE: 'Porträt', ES: 'Retrato', PT: 'Retrato' } as const;
  const source = media.source === 'editorial' ? media.credit ?? '' : media.source === 'wikimedia' ? 'Wikimedia Commons' : 'Wikipedia';
  return [labels[lingua], source].filter(Boolean).join(' · ');
}

function getBibleReferenceParts(reference: string) {
  const value = reference.trim();
  const sourceMatch = value.match(/\s*(?:\(\s*(CEI\s*2008)\s*\)|[—–-]\s*(CEI\s*2008))\s*$/i);
  const normalized = normalizeBibleReference(value);
  const match = normalized.match(/^(.*?)(\d+)\s*[,.:]\s*(\d+(?:\s*[-–]\s*\d+)?)\s*$/);

  return {
    book: match?.[1]?.trim() || normalized,
    coordinates: match ? `${match[2]} · ${match[3].replace(/\s*[-–]\s*/, '–')}` : '',
    source: sourceMatch?.[1] || sourceMatch?.[2] || '',
  };
}

function getMusicTitleLengthClass(title: string) {
  const normalized = title.trim();
  const words = normalized ? normalized.split(/\s+/) : [];
  const hasVeryLongWord = words.some((word) => word.length > 18);

  if (hasVeryLongWord || normalized.length > 58 || words.length > 9) return 'is-extra-long-title';
  if (normalized.length > 38 || words.length > 6) return 'is-long-title';
  if (normalized.length > 16 || words.length > 3) return 'is-medium-title';
  return 'is-short-title';
}

interface LanguageConfig {
  code: LanguageCode;
  name: string;
  flag: React.ReactNode;
}

type DailySurfaceMode = 'postcard' | 'ticket';

const THEME_MODE_COPY: Record<LanguageCode, {
  label: string;
  light: string;
  dark: string;
  system: string;
}> = {
  IT: { label: 'Tema', light: 'Chiaro', dark: 'Scuro', system: 'Sistema' },
  EN: { label: 'Theme', light: 'Light', dark: 'Dark', system: 'System' },
  FR: { label: 'Thème', light: 'Clair', dark: 'Sombre', system: 'Système' },
  DE: { label: 'Thema', light: 'Hell', dark: 'Dunkel', system: 'System' },
  ES: { label: 'Tema', light: 'Claro', dark: 'Oscuro', system: 'Sistema' },
  PT: { label: 'Tema', light: 'Claro', dark: 'Escuro', system: 'Sistema' },
};

const SYSTEM_THEME_DESCRIPTION: Record<LanguageCode, string> = {
  IT: 'Sistema: segui il tema del dispositivo',
  EN: 'System: follow the device theme',
  FR: 'Système : suivre le thème de l’appareil',
  DE: 'System: dem Gerätedesign folgen',
  ES: 'Sistema: seguir el tema del dispositivo',
  PT: 'Sistema: seguir o tema do dispositivo',
};

const THEME_MODES: ThemeMode[] = ['light', 'dark', 'system'];

const LANGUAGES: LanguageConfig[] = [
  {
    code: 'IT',
    name: 'Italiano',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="10" height="20" fill="#4B634E" />
        <rect x="10" width="10" height="20" fill="#FBF8F2" />
        <rect x="20" width="10" height="20" fill="#AD4A3F" />
      </svg>
    ),
  },
  {
    code: 'EN',
    name: 'English',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="30" height="20" fill="#2B3A54" />
        <path d="M0,0 L30,20 M30,0 L0,20" stroke="#FBF8F2" strokeWidth="3" />
        <path d="M0,0 L30,20 M30,0 L0,20" stroke="#AD4A3F" strokeWidth="1" />
        <path d="M15,0 L15,20 M0,10 L30,10" stroke="#FBF8F2" strokeWidth="5" />
        <path d="M15,0 L15,20 M0,10 L30,10" stroke="#AD4A3F" strokeWidth="3" />
      </svg>
    ),
  },
  {
    code: 'FR',
    name: 'Français',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="10" height="20" fill="#2B3A54" />
        <rect x="10" width="10" height="20" fill="#FBF8F2" />
        <rect x="20" width="10" height="20" fill="#AD4A3F" />
      </svg>
    ),
  },
  {
    code: 'DE',
    name: 'Deutsch',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="30" height="6.6" fill="#2A2A2A" />
        <rect y="6.6" width="30" height="6.8" fill="#AD4A3F" />
        <rect y="13.4" width="30" height="6.6" fill="#C99B49" />
      </svg>
    ),
  },
  {
    code: 'ES',
    name: 'Español',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="30" height="5" fill="#AD4A3F" />
        <rect y="5" width="30" height="10" fill="#C99B49" />
        <rect y="15" width="30" height="5" fill="#AD4A3F" />
        <circle cx="8" cy="10" r="1.8" fill="#AD4A3F" />
      </svg>
    ),
  },
  {
    code: 'PT',
    name: 'Português',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="12" height="20" fill="#4B634E" />
        <rect x="12" width="18" height="20" fill="#AD4A3F" />
        <circle cx="12" cy="10" r="2" fill="#C99B49" />
      </svg>
    ),
  },
];

const PREFERENCES_COPY = {
  IT: { title: 'Preferenze', language: 'Lingua', appearance: 'Aspetto' },
  EN: { title: 'Preferences', language: 'Language', appearance: 'Appearance' },
  FR: { title: 'Préférences', language: 'Langue', appearance: 'Apparence' },
  DE: { title: 'Einstellungen', language: 'Sprache', appearance: 'Darstellung' },
  ES: { title: 'Preferencias', language: 'Idioma', appearance: 'Aspecto' },
  PT: { title: 'Preferências', language: 'Idioma', appearance: 'Aparência' },
} as const;

function ThemeModeIcon({ mode, className }: { mode: ThemeMode; className?: string }) {
  if (mode === 'light') return <Sun className={className} aria-hidden="true" />;
  if (mode === 'dark') return <Moon className={className} aria-hidden="true" />;
  return <Monitor className={className} aria-hidden="true" />;
}

function PreferencesPanel({ lingua, mode, disabled, open, onLanguage, onTheme, onClose, triggerRef }: {
  lingua: LanguageCode; mode: ThemeMode; disabled: boolean; open: boolean;
  onLanguage: (code: LanguageCode) => void; onTheme: (mode: ThemeMode) => void; onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const position = useHomePanelPosition(open, triggerRef);
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      if (document.body.classList.contains('museum-room-open')) return;
      const selected = panelRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]:not(:disabled)');
      (selected ?? panelRef.current?.querySelector('button'))?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);
  if (!open) return null;
  const copy = PREFERENCES_COPY[lingua];
  return (
    <section ref={panelRef} id="home-preferences-panel" role="dialog" aria-modal="false" aria-label={copy.title}
      data-home-panel="preferences" data-scene-safe="interactive"
      className={`home-control-popover home-preferences-panel ${garamond.className}`} style={position}>
      <header className="home-panel-heading">
        <h2>{copy.title}</h2>
        <button type="button" className="global-audio-action" onClick={onClose} aria-label={t('close', lingua)}><X aria-hidden="true" /></button>
      </header>
      <fieldset className="home-preferences-section">
        <legend>{copy.language}</legend>
        <div className="home-preferences-languages">
          {LANGUAGES.map((lang) => (
            <button key={lang.code} type="button" className="home-panel-option" disabled={disabled}
              aria-pressed={lingua === lang.code} onClick={() => onLanguage(lang.code)}>
              {lang.flag}<span>{lang.name}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="home-preferences-section">
        <legend>{copy.appearance}</legend>
        <div className="home-preferences-appearance">
          {THEME_MODES.map((nextMode) => (
            <button key={nextMode} type="button" className="home-panel-option"
              aria-label={nextMode === 'system' ? SYSTEM_THEME_DESCRIPTION[lingua] : undefined}
              aria-pressed={mode === nextMode} onClick={() => onTheme(nextMode)}>
              <ThemeModeIcon mode={nextMode} className="h-4 w-4" /><span>{THEME_MODE_COPY[lingua][nextMode]}</span>
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

type HomePanel = 'archive' | 'saved' | 'music' | 'preferences' | null;

interface NotebookHomeProps {
  initialDay?: PublicDayLocation;
  initialLang?: LanguageCode;
  sceneDraft?: SceneDraft;
  sceneViewport?: SceneViewport;
  seasonalArtworkConfig?: SeasonalArtworkConfig;
}

function NotebookHomeContent({
  initialDay,
  initialLang = 'IT',
  sceneDraft,
  sceneViewport,
  seasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
}: NotebookHomeProps) {
  const { themeMode, isDark, setThemeMode } = useTheme();
  const [data, setData] = useState<DatiTaccuino | null>(null);
  const [dataOriginale, setDataOriginale] = useState<DatiTaccuino | null>(null);
  const [translationsCache, setTranslationsCache] = useState<Record<string, DatiTaccuino>>({});
  const [apod, setApod] = useState<ApodData | null>(null);
  const [apodLoading, setApodLoading] = useState(false);
  const [isApodExpanded, setIsApodExpanded] = useState(false);
  const [saintArtwork, setSaintArtwork] = useState<SaintArtworkResult | null>(null);
  const [readingMedia, setReadingMedia] = useState<ReadingMediaResult>({ poesia: null, bibbia: null });
  const [failedPoemImage, setFailedPoemImage] = useState<{ date: string; url: string } | null>(null);
  const [musicCover, setMusicCover] = useState<string | null>(null);
  const [editorialMedia, setEditorialMedia] = useState<EditorialMediaOverrides>({});
  const [editorialMediaCrops, setEditorialMediaCrops] = useState<EditorialMediaCrops>({});
  const [error, setError] = useState<'not-found' | 'unavailable' | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPreloadExiting, setIsPreloadExiting] = useState(false);
  const [dailySurfaceMode, setDailySurfaceMode] = useState<DailySurfaceMode>('postcard');
  const [activeHomePanel, setActiveHomePanel] = useState<HomePanel>(null);
  const popoverOpen = activeHomePanel === 'archive';
  const savedDrawerOpen = activeHomePanel === 'saved';
  // Retain the archive's internal open/close call sites and restoration logic.
  const setPopoverOpen = useCallback((value: boolean | ((open: boolean) => boolean)) => {
    setActiveHomePanel((current) => {
      const next = typeof value === 'function' ? value(current === 'archive') : value;
      return next ? 'archive' : current === 'archive' ? null : current;
    });
  }, []);
  const setSavedDrawerOpen = useCallback((value: boolean | ((open: boolean) => boolean)) => {
    setActiveHomePanel((current) => {
      const next = typeof value === 'function' ? value(current === 'saved') : value;
      return next ? 'saved' : current === 'saved' ? null : current;
    });
  }, []);
  const [savedCards, setSavedCards] = useState<SavedCardItem[]>(getSavedCards);
  const [popoverPos, setPopoverPos] = useState({ top: 0, right: 16 });
  const [archivePopoverMaxHeight, setArchivePopoverMaxHeight] = useState(ARCHIVE_POPOVER_MAX_HEIGHT);
  const [archivio, setArchivio] = useState<ArchivioItem[]>([]);
  const [archivioLoading, setArchivioLoading] = useState(true);
  const [visitedArchiveDates, setVisitedArchiveDates] = useState<Set<string>>(getSavedVisitedDates);
  const [archivioQuery, setArchivioQuery] = useState('');
  const [archiveHasOpened, setArchiveHasOpened] = useState(false);
  const [archiveVisibleCount, setArchiveVisibleCount] = useState(ARCHIVE_BATCH_SIZE);
  const [dataSelezionata, setDataSelezionata] = useState<string | null>(null);
  const [requestedDate, setRequestedDate] = useState<string | null | undefined>(initialDay?.date);
  const [lingua, setLingua] = useState<LanguageCode>(initialLang);
  const [traducendo, setTraducendo] = useState(false);
  const [erroreTraduzioni, setErroreTraduzioni] = useState<string | null>(null);
  const [archivioHasScroll, setArchivioHasScroll] = useState(false);
  const [archivioAtBottom, setArchivioAtBottom] = useState(false);
  const [archivioAtTop, setArchivioAtTop] = useState(true);
  const [showExportCard, setShowExportCard] = useState(false);
  const [socialStoriesOpen, setSocialStoriesOpen] = useState(false);
  const [guestbookOpen, setGuestbookOpen] = useState(false);
  const [isTurningPage, setIsTurningPage] = useState(false);
  const [pageTurnPhase, setPageTurnPhase] = useState<'idle' | 'covering' | 'revealing'>('idle');
  const [contentKey, setContentKey] = useState(0);
  const [isMounted, setIsMounted] = useState(false);
  const pendingDayArrival = useRef<{ requestId: number; anchor?: string } | null>(null);
  const activeDayRequest = useRef<{ requestId: number; date: string } | null>(null);
  const [editorArtworkPreview, setEditorArtworkPreview] = useState<ReturnType<typeof sanitizeSeasonalArtworkPreview>>(undefined);
  const [editorTavolaContentsHidden, setEditorTavolaContentsHidden] = useState(false);
  const tracePreviewEnabled = process.env.NODE_ENV === 'development'
    && isMounted
    && new URLSearchParams(window.location.search).get('previewTrace') === '1';
  const [activeSection, setActiveSection] = useState('autore');
  const [readingComplete, setReadingComplete] = useState(false);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileReadingVisible, setMobileReadingVisible] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobileMenuTab, setMobileMenuTab] = useState<'main' | 'lang' | 'theme'>('main');
  const [footerInView, setFooterInView] = useState(false);
  const [ambientLightStyle, setAmbientLightStyle] = useState<CSSProperties>(() => getAmbientLightStyle(new Date(), false));
  const popoverRef = useRef<HTMLDivElement>(null);
  const savedDrawerRef = useRef<HTMLDivElement>(null);
  const desktopArchiveTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileArchiveTriggerRef = useRef<HTMLButtonElement>(null);
  const desktopSavedTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileSavedTriggerRef = useRef<HTMLButtonElement>(null);
  const lastArchiveTriggerRef = useRef<HTMLButtonElement | null>(null);
  const mobileToolsRef = useRef<HTMLDivElement>(null);
  const mobileToolsTriggerRef = useRef<HTMLButtonElement>(null);
  const archivioScrollRef = useRef<HTMLDivElement>(null);
  const archiveSentinelRef = useRef<HTMLDivElement>(null);
  const archiveSearchRef = useRef<HTMLInputElement>(null);
  const archiveNavigationDateRef = useRef<string | null>(initialDay?.date ?? null);
  const archiveRestoreDateRef = useRef<string | null | undefined>(undefined);
  const lastHomePanelTriggerRef = useRef<HTMLButtonElement | null>(null);
  const savedPanelPosition = useHomePanelPosition(savedDrawerOpen, lastHomePanelTriggerRef);
  const closeHomePanel = useCallback(() => {
    setActiveHomePanel(null);
    if (document.body.classList.contains('museum-room-open')) return;
    setControlsHidden(false);
    const trigger = lastHomePanelTriggerRef.current;
    (trigger?.getClientRects().length && !trigger.closest('[inert]') ? trigger : mobileToolsTriggerRef.current)?.focus({ preventScroll: true });
  }, []);
  const dismissHomePanel = useCallback(() => setActiveHomePanel(null), []);
  const toggleHomePanel = (panel: HomePanel, trigger: HTMLButtonElement) => {
    lastHomePanelTriggerRef.current = trigger;
    setMobileToolsOpen(false);
    setMobileNavOpen(false);
    setActiveHomePanel((current) => current === panel ? null : panel);
  };
  const footerRef = useRef<HTMLElement>(null);
  const journalMaterialRef = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const container = element.parentElement;
    let frame: number | null = null;

    const measurePaperOverflow = () => {
      frame = null;
      // The museum's transformed container also contains the fixed paper layers.
      // Measure only its resting pose, without changing the museum transition.
      const transform = container ? getComputedStyle(container).transform : 'none';
      if (transform === 'none') {
        // Without a transformed ancestor the fixed layers already cover the viewport.
        if (element.style.getPropertyValue('--journal-material-overscan') !== '0px') {
          element.style.setProperty('--journal-material-overscan', '0px');
        }
        return;
      }
      if (!new DOMMatrix(transform).isIdentity) return;

      // Cover only the exposed viewport, never extending the existing scroll area.
      const bottom = element.getBoundingClientRect().bottom;
      const visibleOverflow = Math.max(0, window.innerHeight - bottom);
      const overscan = visibleOverflow > 0
        ? Math.min(visibleOverflow, Math.max(0, document.documentElement.scrollHeight - bottom - window.scrollY))
        : 0;
      const value = `${overscan}px`;
      if (element.style.getPropertyValue('--journal-material-overscan') !== value) {
        element.style.setProperty('--journal-material-overscan', value);
      }
    };
    const scheduleMeasurement = () => {
      if (frame === null) frame = window.requestAnimationFrame(measurePaperOverflow);
    };
    const handlePaperScroll = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      // Update before paint so a newly exposed edge never waits another frame.
      measurePaperOverflow();
    };
    const handleContainerTransition = (event: TransitionEvent) => {
      if (event.target === container && event.propertyName === 'transform') scheduleMeasurement();
    };
    const resizeObserver = new ResizeObserver(scheduleMeasurement);
    resizeObserver.observe(element);
    const contentObserver = new MutationObserver(scheduleMeasurement);
    contentObserver.observe(element, { childList: true, subtree: true, characterData: true });
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion.addEventListener('change', scheduleMeasurement);
    window.addEventListener('resize', scheduleMeasurement);
    window.addEventListener('scroll', handlePaperScroll, { passive: true });
    element.addEventListener('load', scheduleMeasurement, true);
    container?.addEventListener('transitionend', handleContainerTransition);
    scheduleMeasurement();

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      contentObserver.disconnect();
      reducedMotion.removeEventListener('change', scheduleMeasurement);
      window.removeEventListener('resize', scheduleMeasurement);
      window.removeEventListener('scroll', handlePaperScroll);
      element.removeEventListener('load', scheduleMeasurement, true);
      container?.removeEventListener('transitionend', handleContainerTransition);
    };
  }, []);
  const poemExportCardRef = useRef<ReadingExportCardHandle>(null);
  const bibleExportCardRef = useRef<ReadingExportCardHandle>(null);

  useEffect(() => {
    if (!isMounted) return undefined;
    const params = new URLSearchParams(window.location.search);
    if (params.get('editorSeasonalPreview') !== '1') return undefined;

    function handleEditorArtworkPreview(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.data?.type !== 'day-atlas-seasonal-artwork-preview') return;
      setEditorArtworkPreview(sanitizeSeasonalArtworkPreview(event.data.artwork));
      if (typeof event.data.hideContent === 'boolean') setEditorTavolaContentsHidden(event.data.hideContent);
    }

    window.addEventListener('message', handleEditorArtworkPreview);
    return () => window.removeEventListener('message', handleEditorArtworkPreview);
  }, [isMounted]);

  const oggi = getRomeDateIso();

  const rememberVisitedDate = useCallback((dataIso: string) => {
    setVisitedArchiveDates((current) => {
      if (current.has(dataIso)) return current;
      const next = new Set(current);
      next.add(dataIso);
      window.localStorage.setItem(VISITED_ARCHIVE_STORAGE_KEY, JSON.stringify(Array.from(next).slice(-120)));
      return next;
    });
  }, []);

  const toggleSavedCard = useCallback((item: Omit<SavedCardItem, 'id' | 'savedAt'>) => {
    const id = `${item.date}:${item.section}`;
    setSavedCards((current) => {
      const exists = current.some((saved) => saved.id === id);
      const next = exists
        ? current.filter((saved) => saved.id !== id)
        : [{ ...item, id, savedAt: Date.now() }, ...current].slice(0, 80);
      persistSavedCards(next);
      return next;
    });
  }, []);

  const removeSavedCard = useCallback((id: string) => {
    setSavedCards((current) => {
      const next = current.filter((saved) => saved.id !== id);
      persistSavedCards(next);
      return next;
    });
  }, []);

  const checkArchivioScroll = useCallback(() => {
    const el = archivioScrollRef.current;
    if (!el) return;
    setArchivioHasScroll(el.scrollHeight > el.clientHeight + 4);
    setArchivioAtTop(el.scrollTop <= 4);
    setArchivioAtBottom(el.scrollTop + el.clientHeight >= el.scrollHeight - 8);
  }, []);

  useEffect(() => {
    if (!popoverOpen || !archivioScrollRef.current) return;
    const frame = window.requestAnimationFrame(checkArchivioScroll);
    const observer = new ResizeObserver(checkArchivioScroll);
    observer.observe(archivioScrollRef.current);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [popoverOpen, archivio, archivioQuery, lingua, archiveVisibleCount, checkArchivioScroll]);

  useEffect(() => {
    if (!popoverOpen) return;
    const mobile = window.matchMedia('(max-width: 760px)');
    let unlock: (() => void) | undefined;
    const syncScrollLock = () => {
      if (!mobile.matches) {
        unlock?.();
        unlock = undefined;
        return;
      }
      if (unlock) return;
      const body = document.body;
      const { position, top, left, width, overflow } = body.style;
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      body.style.position = 'fixed';
      body.style.top = `-${scrollY}px`;
      body.style.left = `-${scrollX}px`;
      body.style.width = '100%';
      body.style.overflow = 'hidden';
      unlock = () => {
        Object.assign(body.style, { position, top, left, width, overflow });
        window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
      };
    };
    syncScrollLock();
    mobile.addEventListener('change', syncScrollLock);
    return () => {
      mobile.removeEventListener('change', syncScrollLock);
      unlock?.();
    };
  }, [popoverOpen]);

  useEffect(() => {
    if (popoverOpen) {
      const focusTimer = window.setTimeout(() => archiveSearchRef.current?.focus({ preventScroll: true }), 80);
      return () => window.clearTimeout(focusTimer);
    }
  }, [popoverOpen]);

  useEffect(() => {
    const isPanelTarget = (target: Element) => Boolean(target.closest('[data-home-panel], [data-home-panel-trigger]'));
    const handleOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!isPanelTarget(target)) setActiveHomePanel(null);
      if (!mobileToolsRef.current?.contains(target)) setMobileToolsOpen(false);
    };
    const handleFocus = (event: FocusEvent) => {
      if (event.target instanceof Element && !isPanelTarget(event.target)) setActiveHomePanel(null);
    };
    if (activeHomePanel || mobileToolsOpen) {
      document.addEventListener('pointerdown', handleOutside);
      document.addEventListener('focusin', handleFocus);
    }
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('focusin', handleFocus);
    };
  }, [activeHomePanel, mobileToolsOpen]);

  useEffect(() => {
    const dismissInMuseum = () => {
      if (!document.body.classList.contains('museum-room-open')) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.closest('[data-home-panel], .top-control-panel, .mobile-tools')) active.blur();
      setActiveHomePanel(null);
      setMobileToolsOpen(false);
    };
    const observer = new MutationObserver(dismissInMuseum);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    dismissInMuseum();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mobileToolsOpen) {
      const timer = setTimeout(() => {
        setMobileMenuTab('main');
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [mobileToolsOpen]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (activeHomePanel) {
        e.preventDefault();
        closeHomePanel();
      } else if (mobileToolsOpen) {
        e.preventDefault();
        setMobileToolsOpen(false);
        mobileToolsTriggerRef.current?.focus({ preventScroll: true });
      }
      setGuestbookOpen(false);
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeHomePanel, mobileToolsOpen, closeHomePanel]);

  useEffect(() => {
    if (!data) return;

    const sectionIds = notebookNavItems.map(({ id }) => id)
      .filter((id) => {
        if (id === 'traccia') return Boolean(getHomeDailyTrace(data?.traccia_giorno, tracePreviewEnabled));
        if (id === 'apod') return Boolean(apod);
        return true;
      });
    const sections = sectionIds
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => Boolean(section));

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActiveSection(visible.target.id);
      },
      { rootMargin: '-28% 0px -55% 0px', threshold: [0.08, 0.2, 0.36] }
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [data, apod, tracePreviewEnabled]);

  useEffect(() => {
    if (!data) return;

    let frame: number | null = null;
    let lastScrollY = window.scrollY;
    let scrollableHeight = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const progressEl1 = document.querySelector<HTMLElement>('.notebook-quick-nav-progress');
    const progressEl2 = document.querySelector<HTMLElement>('.mobile-reading-thread-progress > span');

    const updateScrollMetrics = () => {
      scrollableHeight = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    };

    const updateReadingProgress = () => {
      const nextProgress = scrollableHeight <= 0
        ? 100
        : Math.min(100, Math.max(0, (window.scrollY / scrollableHeight) * 100));
      const nextComplete = nextProgress >= 96;
      const scrollDelta = window.scrollY - lastScrollY;
      const correspondenceSection = document.getElementById('corrispondenze');
      const nextMobileReadingVisible = correspondenceSection
        ? correspondenceSection.getBoundingClientRect().bottom <= 0
        : false;

      const scale = nextProgress / 100;
      if (progressEl1) progressEl1.style.transform = `translateX(-50%) scaleY(${scale})`;
      if (progressEl2) progressEl2.style.transform = `scaleX(${scale})`;
      setReadingComplete((current) => current === nextComplete ? current : nextComplete);
      setMobileReadingVisible((current) => {
        return current === nextMobileReadingVisible ? current : nextMobileReadingVisible;
      });
      if (!nextMobileReadingVisible) {
        setMobileNavOpen((current) => current ? false : current);
      }
      if (window.scrollY < 120 || scrollDelta < -8) {
        setControlsHidden((prev) => {
          if (!prev) return prev;
          return false;
        });
      } else if (scrollDelta > 8) {
        setControlsHidden((prev) => {
          if (prev) return prev;
          return true;
        });
        setMobileNavOpen((prev) => {
          if (!prev) return prev;
          return false;
        });
        setMobileToolsOpen((prev) => {
          if (!prev) return prev;
          return false;
        });
      }
      lastScrollY = window.scrollY;
      frame = null;
    };
    const handleScroll = () => {
      if (frame === null) frame = window.requestAnimationFrame(updateReadingProgress);
    };
    const handleResize = () => {
      updateScrollMetrics();
      handleScroll();
    };
    const resizeObserver = new ResizeObserver(updateScrollMetrics);

    resizeObserver.observe(document.documentElement);
    updateScrollMetrics();
    updateReadingProgress();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [data, contentKey]);

  useEffect(() => {
    const footer = footerRef.current;
    if (!footer) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setFooterInView(entry.isIntersecting);
        if (entry.isIntersecting) setMobileNavOpen(false);
      },
      { rootMargin: '0px 0px -80px 0px', threshold: 0.01 }
    );

    observer.observe(footer);
    return () => observer.disconnect();
  }, [data, contentKey]);

  useEffect(() => {
    const updateAmbientLight = () => setAmbientLightStyle(getAmbientLightStyle(new Date(), isDark));
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') updateAmbientLight();
    };

    updateAmbientLight();
    const interval = window.setInterval(updateAmbientLight, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isDark]);

  const caricaGiorno = (dataIso: string | null, usePageTurn = false, targetSection?: string) => {
    const todayIso = getRomeDateIso();
    const requestDate = dataIso ?? todayIso;
    if (activeDayRequest.current && isDuplicatePendingDayRequest(activeDayRequest.current.date, requestDate)) return;
    const requestId = ++latestDayRequestId;
    activeDayRequest.current = { requestId, date: requestDate };
    pendingDayArrival.current = { requestId, anchor: targetSection };
    archiveNavigationDateRef.current = dataIso;
    setRequestedDate(dataIso);
    if (usePageTurn) {
      setIsPreloadExiting(false);
      setIsTurningPage(true);
      setPageTurnPhase('covering');
    } else {
      setLoading(true);
      setIsPreloadExiting(false);
    }
    setError(null); setActiveHomePanel(null); setTranslationsCache({}); setErroreTraduzioni(null); setTraducendo(false); setShowExportCard(false); setSocialStoriesOpen(false); setSaintArtwork(null); setReadingMedia({ poesia: null, bibbia: null }); setFailedPoemImage(null); setMusicCover(null); setEditorialMedia({}); setEditorialMediaCrops({}); setApod(null); setApodLoading(false); setIsApodExpanded(false);
    document.documentElement.style.setProperty('--reading-progress-scale', '0'); setReadingComplete(false);
    const url = dataIso ? `/api/oggi?data=${dataIso}` : '/api/oggi';
    const minimumTurnDelay = usePageTurn
      ? new Promise(resolve => window.setTimeout(resolve, 760))
      : Promise.resolve();
    Promise.all([
      fetch(url, { cache: 'no-store' }).then(res => {
        if (res.status === 404) throw new DayNotFoundError();
        if (!res.ok) throw new Error('Day request failed');
        return res.json();
      }),
      minimumTurnDelay,
    ])
      .then(([dati]) => {
        if (requestId !== latestDayRequestId) return;
        const resolvedDate = dataIso ?? (typeof dati.data === 'string' ? dati.data : todayIso);
        const remoteEditorialMedia = sanitizeEditorialMediaOverrides(dati.editorial_media);
        const remoteEditorialMediaCrops = sanitizeEditorialMediaCrops(dati.editorial_media_crops);
        const remoteShareReveals = sanitizeEditorialShareReveals(dati.editorial_share_reveals);
        const remoteShareStyles = sanitizeEditorialShareStyles(dati.editorial_share_styles);
        const remoteQuotePortrait = sanitizeQuotePortraitConfig(dati.editorial_quote_portrait);
        const localEditorialMediaDocument = getEditorialMediaDocument(resolvedDate);
        const hasRemoteEditorialMedia = Object.keys(remoteEditorialMedia).length > 0
          || Object.keys(remoteEditorialMediaCrops).length > 0 || Object.keys(remoteShareReveals).length > 0 || Object.keys(remoteShareStyles).length > 0 || Object.keys(remoteQuotePortrait).length > 0;
        const editorialMediaForDay = hasRemoteEditorialMedia
          ? remoteEditorialMedia
          : localEditorialMediaDocument.overrides;
        const editorialMediaCropsForDay = hasRemoteEditorialMedia
          ? remoteEditorialMediaCrops
          : localEditorialMediaDocument.crops;
        const resolvedAuthorImage = getEditorialAuthorImage(
          editorialMediaForDay,
          dati.foto_autore_url,
        );
        const nextData = { ...dati,
          ...(resolvedAuthorImage ? { foto_autore_url: resolvedAuthorImage } : {}),
          editorial_share_reveals: hasRemoteEditorialMedia ? remoteShareReveals : localEditorialMediaDocument.shareReveals ?? {},
          editorial_share_styles: hasRemoteEditorialMedia ? remoteShareStyles : localEditorialMediaDocument.shareStyles ?? {},
          editorial_quote_portrait: hasRemoteEditorialMedia ? remoteQuotePortrait : localEditorialMediaDocument.quotePortrait ?? {},
        };
        setData(nextData); setDataOriginale(nextData); setEditorialMedia(editorialMediaForDay); setEditorialMediaCrops(editorialMediaCropsForDay); setDataSelezionata(dataIso); setLoading(false); setActiveSection(targetSection ?? 'autore'); setContentKey(k => k + 1);
        if (!usePageTurn) {
          setIsPreloadExiting(true);
          window.setTimeout(() => {
            if (requestId === latestDayRequestId) setIsPreloadExiting(false);
          }, PRELOAD_EXIT_DURATION);
        }
        const navigationUrl = getHomeDayNavigationUrl(window.location.href, dataIso, targetSection, resolvedDate);
        const nextUrl = !dataIso
          ? (() => { const url = new URL(navigationUrl); url.hash = ''; return url.href; })()
          : navigationUrl;
        window.history.replaceState(window.history.state, '', nextUrl);
        const publicDay = parsePublicDayPath(new URL(nextUrl).pathname);
        const canonical = publicDay?.date ?? dataIso;
        document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.setAttribute('href',
          canonical ? (publicDay?.section === 'museo' ? getCanonicalMuseumUrl(canonical) : getCanonicalDayUrl(canonical)) : `${getCanonicalBaseUrl()}/`);

        // Caricamento asincrono in background dell'APOD
        setApodLoading(true);
        const apodUrl = dataIso ? `/api/apod?data=${encodeURIComponent(dataIso)}` : '/api/apod';
        const fetchValidApod = async (url: string): Promise<ApodData | null> => {
          try {
            const response = await fetch(url, { cache: 'no-store' });
            if (!response.ok || response.status === 204) return null;
            const payload: unknown = await response.json();
            return isValidApodData(payload) ? payload : null;
          } catch {
            return null;
          }
        };

        void (async () => {
          let validApod = await fetchValidApod(apodUrl);
          if (!validApod) {
            const retryUrl = new URL(apodUrl, window.location.origin);
            retryUrl.searchParams.set('refresh', '1');
            validApod = await fetchValidApod(retryUrl.toString());
          }
          if (requestId === latestDayRequestId) setApod(validApod);
        })()
          .finally(() => {
            if (requestId === latestDayRequestId) setApodLoading(false);
          });
        rememberVisitedDate(resolvedDate);
        if (usePageTurn) {
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              if (requestId === latestDayRequestId) setPageTurnPhase('revealing');
            });
          });
          window.setTimeout(() => {
            if (requestId !== latestDayRequestId) return;
            if (activeDayRequest.current?.requestId === requestId) activeDayRequest.current = null;
            setIsTurningPage(false);
            setPageTurnPhase('idle');
          }, 820);
        } else {
          if (activeDayRequest.current?.requestId === requestId) activeDayRequest.current = null;
          setIsTurningPage(false);
          setPageTurnPhase('idle');
        }
        const leadSaintName = nextData.santi[0]?.nome?.trim() ?? '';
        if (leadSaintName) {
          if (editorialMediaForDay.santi) {
            setSaintArtwork({
              imageUrl: editorialMediaForDay.santi,
              sourceUrl: '',
              title: '',
              author: '',
              license: '',
              licenseUrl: '',
              source: 'manual',
              saintName: leadSaintName,
            });
          } else {
            runWhenIdle(() => {
              fetch(`/api/santo-immagine?nome=${encodeURIComponent(leadSaintName)}`)
                .then((response) => {
                  if (response.status === 204) return null;
                  return response.ok ? response.json() as Promise<SaintArtwork> : null;
                })
                .then((artwork) => {
                  if (requestId === latestDayRequestId && artwork) setSaintArtwork({ ...artwork, saintName: leadSaintName });
                })
                .catch(() => {
                  if (requestId === latestDayRequestId) setSaintArtwork(null);
                });
            });
          }
        }
        const poemAuthor = nextData.poesia.autore.trim();
        setReadingMedia({ poesia: getEditorialPoemMedia(editorialMediaForDay, null), bibbia: null });
        runWhenIdle(() => {
          if (requestId !== latestDayRequestId) return;
          fetch(`/api/reading-media?autore=${encodeURIComponent(poemAuthor)}`)
            .then((response) => response.ok ? response.json() as Promise<ReadingMediaResult> : null)
            .then((media) => {
              if (requestId === latestDayRequestId) setReadingMedia({ poesia: getEditorialPoemMedia(editorialMediaForDay, media?.poesia ?? null), bibbia: media?.bibbia ?? null });
            })
            .catch(() => {
              if (requestId === latestDayRequestId) setReadingMedia({ poesia: getEditorialPoemMedia(editorialMediaForDay, null), bibbia: null });
            });
        });
        if (editorialMediaForDay.musica) {
          setMusicCover(editorialMediaForDay.musica);
        } else {
          runWhenIdle(() => {
            const coverParams = new URLSearchParams({
              title: nextData.musica.brano,
              artist: nextData.musica.autore,
            });
            if (nextData.musica.chiave_ricerca) {
              coverParams.set('query', nextData.musica.chiave_ricerca);
            }
            fetch(`/api/music-cover?${coverParams.toString()}`)
              .then((response) => response.status === 204 ? null : response.ok ? response.json() : null)
              .then((cover) => {
                if (requestId === latestDayRequestId) {
                  const nextMusicCover = proxiedImageUrl(cover?.imageUrl).trim();
                  setMusicCover(nextMusicCover || null);
                }
              })
              .catch(() => {
                if (requestId === latestDayRequestId) setMusicCover(null);
              });
          });
        }
      })
      .catch((err: unknown) => {
        if (requestId !== latestDayRequestId) return;
        activeDayRequest.current = null;
        setError(err instanceof DayNotFoundError ? 'not-found' : 'unavailable');
        setLoading(false); setIsPreloadExiting(false); setIsTurningPage(false); setPageTurnPhase('idle');
      });
  };

  const handleDayAtlasLogoClick = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (!shouldInterceptDayAtlasLogoClick(event)) return;
    event.preventDefault();
    caricaGiorno(null, true);
  };

  const cambiaLingua = useCallback(async (targetLang: LanguageCode) => {
    if (targetLang === 'IT') {
      setLingua('IT');
      setData(dataOriginale);
      return;
    }
    if (!dataOriginale) return;
    const dateKey = dataOriginale.data || dataSelezionata || 'oggi';
    const cacheKey = `${targetLang}:${dateKey}`;
    const cached = translationsCache[cacheKey];
    if (cached) {
      setLingua(targetLang);
      setData(cached);
      return;
    }
    const dayRequestId = latestDayRequestId;
    setTraducendo(true);
    setErroreTraduzioni(null);
    try {
      const testi = extractTranslatableText(dataOriginale);
      const res = await fetch('/api/traduci', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ testi, targetLang }) });
      if (!res.ok) throw new Error('Errore nella traduzione.');
      const { traduzioni } = await res.json();
      if (dayRequestId !== latestDayRequestId) return;
      const tradotta = rebuildTranslatedData(dataOriginale, traduzioni);
      setTranslationsCache(prev => ({ ...prev, [cacheKey]: tradotta }));
      setData(tradotta);
      setLingua(targetLang);
    } catch (e: unknown) {
      if (dayRequestId === latestDayRequestId) setErroreTraduzioni(e instanceof Error ? e.message : 'Traduzione non disponibile.');
    } finally {
      if (dayRequestId === latestDayRequestId) setTraducendo(false);
    }
  }, [dataOriginale, dataSelezionata, translationsCache]);

  useEffect(() => {
    const arrival = pendingDayArrival.current;
    if (!isMounted || loading || isPreloadExiting || isTurningPage || !data || !arrival) return;
    if (arrival.requestId !== latestDayRequestId) return;
    return scheduleDayArrival(arrival.anchor, () => {
      if (pendingDayArrival.current === arrival) pendingDayArrival.current = null;
    });
  }, [isMounted, loading, isPreloadExiting, isTurningPage, data, contentKey]);

  useEffect(() => {
    let mountedTimer: number | undefined;
    const entry = getHomeDayEntry(window.location.href, initialDay);
    setRequestedDate(entry.date);
    if (typeof window !== 'undefined') {
      mountedTimer = window.setTimeout(() => {
        setIsMounted(true);
      }, 0);
    }
    const loadTimer = window.setTimeout(() => {
      caricaGiorno(entry.date, false, entry.anchor);
      fetch('/api/archivio')
        .then(res => res.ok ? res.json() : [])
        .then(setArchivio)
        .catch(() => setArchivio([]))
        .finally(() => setArchivioLoading(false));
    }, 0);
    return () => {
      if (mountedTimer !== undefined) window.clearTimeout(mountedTimer);
      window.clearTimeout(loadTimer);
    };
    // The initial request must run once only; later date changes use the explicit controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sincronizza le traduzioni all'avvio o al cambio data dell'archivio se la lingua non è IT
  useEffect(() => {
    if (dataOriginale && lingua !== 'IT') {
      const dateKey = dataOriginale.data || dataSelezionata || 'oggi';
      const cacheKey = `${lingua}:${dateKey}`;
      const cached = translationsCache[cacheKey];
      if (cached) {
        window.setTimeout(() => {
          setData(cached);
        }, 0);
      } else {
        window.setTimeout(() => {
          void cambiaLingua(lingua);
        }, 0);
      }
    }
  }, [dataOriginale, lingua, cambiaLingua, translationsCache, dataSelezionata]);

  const positionArchivePopover = useCallback((trigger: HTMLButtonElement | null) => {
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const anchorBottom = trigger.closest<HTMLElement>('.top-control-panel')?.getBoundingClientRect().bottom ?? rect.bottom;
    // Fixed panels use the layout viewport, excluding classic scrollbars.
    const viewportWidth = document.documentElement.clientWidth;
    const availableAbove = Math.max(
      0,
      rect.top - ARCHIVE_POPOVER_VIEWPORT_MARGIN - ARCHIVE_POPOVER_GAP,
    );
    const availableBelow = Math.max(
      0,
      window.innerHeight - anchorBottom - ARCHIVE_POPOVER_VIEWPORT_MARGIN - ARCHIVE_POPOVER_GAP,
    );
    const preferredHeight = Math.min(
      ARCHIVE_POPOVER_MAX_HEIGHT,
      Math.max(1, window.innerHeight - ARCHIVE_POPOVER_VIEWPORT_MARGIN * 2),
    );
    const opensAbove = availableBelow < preferredHeight && availableAbove > availableBelow;
    const availableHeight = opensAbove ? availableAbove : availableBelow;
    const maxHeight = Math.min(preferredHeight, Math.max(1, availableHeight));
    const top = opensAbove
      ? Math.max(
        ARCHIVE_POPOVER_VIEWPORT_MARGIN,
        rect.top - ARCHIVE_POPOVER_GAP - maxHeight,
      )
      : Math.max(
        ARCHIVE_POPOVER_VIEWPORT_MARGIN,
        Math.min(
          anchorBottom + ARCHIVE_POPOVER_GAP,
          window.innerHeight - ARCHIVE_POPOVER_VIEWPORT_MARGIN - maxHeight,
        ),
      );
    const panelWidth = Math.min(
      ARCHIVE_POPOVER_WIDTH,
      Math.max(1, viewportWidth - ARCHIVE_POPOVER_VIEWPORT_MARGIN * 2),
    );
    const desiredRight = viewportWidth - rect.right;
    const maxRight = Math.max(
      ARCHIVE_POPOVER_VIEWPORT_MARGIN,
      viewportWidth - ARCHIVE_POPOVER_VIEWPORT_MARGIN - panelWidth,
    );

    setArchivePopoverMaxHeight(maxHeight);
    const right = Math.min(
      maxRight,
      Math.max(ARCHIVE_POPOVER_VIEWPORT_MARGIN, desiredRight),
    );
    setPopoverPos((current) => current.top === top && current.right === right ? current : { top, right });
  }, []);

  const toggleArchive = (trigger: HTMLButtonElement) => {
    lastArchiveTriggerRef.current = trigger;
    lastHomePanelTriggerRef.current = trigger;
    setMobileToolsOpen(false);
    setMobileNavOpen(false);
    if (!popoverOpen) {
      setArchiveHasOpened(true);
      archiveRestoreDateRef.current = archiveNavigationDateRef.current;
      positionArchivePopover(trigger);
    }
    setPopoverOpen((current) => !current);
  };

  const toggleSavedDrawer = (trigger: HTMLButtonElement) => {
    toggleHomePanel('saved', trigger);
  };

  useEffect(() => {
    if (!savedDrawerOpen) return;
    const frame = window.requestAnimationFrame(() => savedDrawerRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [savedDrawerOpen]);

  useEffect(() => {
    if (!popoverOpen) return;

    let frame: number | null = null;
    const reposition = (event: Event) => {
      if (event.target instanceof Node && popoverRef.current?.contains(event.target)) return;
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        positionArchivePopover(lastArchiveTriggerRef.current);
      });
    };

    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [popoverOpen, positionArchivePopover]);

  const themeClasses = {
    bg: isDark ? 'bg-[#171614]' : 'bg-[#F8F6F0]',
    text: isDark ? 'text-[#D2C9B9]' : 'text-[#2A2522]',
    textMuted: isDark ? 'text-[#9B9285]' : 'text-[#8A817C]',
    border: isDark ? 'border-white/10' : 'border-[#EBE5DB]',
    highlightBg: isDark ? 'bg-[#2A2A2A]/80' : 'bg-[#F4F0E6]/60',
    selection: isDark ? 'selection:bg-[#DE6B58] selection:text-[#1E1E1E]' : 'selection:bg-[#DE6B58] selection:text-[#FDFCF8]',
    popoverBg: isDark ? '#1C1C1C' : '#F4F0E6',
    popoverBgClass: isDark ? 'bg-[#1C1C1C]' : 'bg-[#F4F0E6]',
    popoverBorder: isDark ? 'border-white/10' : 'border-[#D4CABC]',
    popoverArrowFill: isDark ? '#1C1C1C' : '#F4F0E6',
    popoverArrowStroke: isDark ? 'rgba(255,255,255,0.1)' : '#D4CABC',
    fadeGradient: isDark ? 'linear-gradient(to bottom, transparent 0%, #1C1C1C 100%)' : 'linear-gradient(to bottom, transparent 0%, #F4F0E6 100%)',
    photoBg: isDark ? 'rgba(253,252,248,0.94)' : '#FDFCF8',
    photoBorder: isDark ? 'rgba(255,255,255,0.12)' : '#EBE5DB',
  };

  const archivioQueryPulita = normalizeArchiveText(archivioQuery.trim());
  const archivioPubblico = useMemo(() => getPublicArchiveItems(archivio, oggi), [archivio, oggi]);
  const archivioFiltrato = useMemo(() => filterArchiveItems(
    archivioPubblico, archivioQueryPulita, formatDataItaliana,
  ), [archivioPubblico, archivioQueryPulita]);
  const groupedArchivio = useMemo(() => groupByMonth(archivioFiltrato, lingua), [archivioFiltrato, lingua]);
  const archiveRenderGroups = useMemo(() => getArchiveRenderGroups(groupedArchivio,
    archiveHasOpened ? (archivioQueryPulita ? Infinity : archiveVisibleCount) : 0),
  [groupedArchivio, archiveHasOpened, archivioQueryPulita, archiveVisibleCount]);
  const archiveHasMore = !archivioQueryPulita && archiveVisibleCount < archivioFiltrato.length;
  useLayoutEffect(() => {
    if (!popoverOpen || archiveRestoreDateRef.current === undefined || archivioLoading) return;
    const selectedDate = archiveRestoreDateRef.current ?? oggi;
    const plan = getArchiveSelectionRestorePlan(archivioFiltrato, selectedDate, archiveVisibleCount, ARCHIVE_BATCH_SIZE);
    if (!plan) {
      archiveRestoreDateRef.current = undefined;
      return;
    }
    if (!archivioQueryPulita && plan.visibleCount > archiveVisibleCount) {
      setArchiveVisibleCount(plan.visibleCount);
      return;
    }

    const container = archivioScrollRef.current;
    const target = container?.querySelector<HTMLElement>(`[data-archive-date="${selectedDate}"]`);
    if (!container || !target) {
      archiveRestoreDateRef.current = undefined;
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
    container.scrollTop = getArchiveCenteredScrollTop({
      currentScrollTop: container.scrollTop,
      containerTop: containerRect.top,
      entryTop: targetRect.top,
      containerHeight: container.clientHeight,
      entryHeight: targetRect.height,
      maxScrollTop,
    });
    archiveRestoreDateRef.current = undefined;
    checkArchivioScroll();
  }, [popoverOpen, archivioLoading, archivioFiltrato, archiveVisibleCount, archiveRenderGroups, archivioQueryPulita, oggi, checkArchivioScroll]);
  const archiveDateFormatter = useMemo(() => new Intl.DateTimeFormat(
    ({ IT: 'it', EN: 'en-GB', FR: 'fr', DE: 'de', ES: 'es', PT: 'pt' }[lingua]),
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }), [lingua]);

  useEffect(() => {
    if (!popoverOpen || !archiveHasMore || !archiveSentinelRef.current || !archivioScrollRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setArchiveVisibleCount((count) => Math.min(archivioFiltrato.length, count + ARCHIVE_BATCH_SIZE));
    }, { root: archivioScrollRef.current, rootMargin: '0px 0px 240px 0px' });
    observer.observe(archiveSentinelRef.current);
    return () => observer.disconnect();
  }, [popoverOpen, archiveHasMore, archiveVisibleCount, archivioFiltrato.length]);
  const dataExLibris = dataSelezionata ?? oggi;
  const dailyTrace = getHomeDailyTrace(data?.traccia_giorno, tracePreviewEnabled);
  const authorImageCrop = editorialMediaCrops.autore ?? DEFAULT_EDITORIAL_MEDIA_CROP;
  const poemImageUrl = getRenderableImageUrl(readingMedia.poesia?.imageUrl);
  const hasPoemImage = Boolean(poemImageUrl && !(failedPoemImage?.date === dataExLibris && failedPoemImage.url === poemImageUrl));
  const inizialiExLibris = data ? getInitials(data.autore_giorno) : 'TDG';
  const { day: dayOfYear, total: totalDays } = getDayOfYearInfo(dataExLibris);
  const currentSealColor = DAILY_SEAL_COLORS[(dayOfYear - 1) % DAILY_SEAL_COLORS.length];

  const tapeFilters = [
    'hue-rotate(240deg) saturate(1.0) brightness(0.8)', // 1. blu (elegant deep navy blue matching #11304e)
    'hue-rotate(10deg) saturate(2.0) brightness(0.9)', // 2. rosso (softer crimson red matching #7e0814)
    'hue-rotate(41deg) saturate(0.8) brightness(1.5)', // 3. oro (bright warm gold matching #86683a)
    'hue-rotate(140deg) saturate(0.55) brightness(1.2)', // 4. verde-scuro (forest green matching #3c6146)
    'hue-rotate(102deg) saturate(0.4) brightness(1.3)', // 5. salvia (sage green matching #6c7d60)
    'hue-rotate(108deg) saturate(0.45) brightness(1.5)', // 6. verde-chiaro (light olive green matching #7d8e75)
    'brightness(1.35) saturate(0.95)', // 7. borgogna (rose-burgundy matching #54191f)
    'hue-rotate(26deg) saturate(0.75) brightness(1.35)', // 8. rame (soft copper matching #bb7652)
    'hue-rotate(28deg) saturate(1.1) brightness(1.2)', // 9. terracotta (rich brick-red matching #a8480e)
    'saturate(0) brightness(1.55) contrast(0.9)', // 10. argento (silver grey matching #9fa3a6)
    'hue-rotate(43deg) saturate(0.65) brightness(1.4)', // 11. ocra (warm ochre yellow matching #ca8e2d)
    'saturate(0.05) brightness(1.15)', // 12. antracite (stone charcoal matching #424143)
    'hue-rotate(191deg) saturate(0.65) brightness(1.2)', // 13. ottanio (deep teal-blue matching #196066)
  ];
  const currentTapeFilter = tapeFilters[(dayOfYear - 1) % tapeFilters.length];

  useEffect(() => {
    if (typeof window !== 'undefined') {
      document.documentElement.style.setProperty('--tape-filter', currentTapeFilter);
    }
  }, [currentTapeFilter]);

  const dailyAccent = SEAL_COLOR_MAP[currentSealColor] || { color: DEFAULT_DAILY_ACCENT, rgb: '181, 149, 106' };

  const visibleSaintArtwork = (
    saintArtwork
    && (data?.santi.length === 1 || Boolean(editorialMedia.santi))
    && saintArtwork.saintName === dataOriginale?.santi[0]?.nome
  ) ? saintArtwork : null;
  const isCardSaved = (section: SavedSectionId) => savedCards.some((item) => item.id === `${dataExLibris}:${section}`);
  const saveCard = (section: SavedSectionId, title: string, excerpt: string, source?: string) => {
    toggleSavedCard({ date: dataExLibris, section, title, excerpt, source });
  };
  const openSavedCard = (item: SavedCardItem) => {
    setSavedDrawerOpen(false);
    if (item.date === dataExLibris) {
      setActiveSection(item.section);
      document.getElementById(item.section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    caricaGiorno(item.date, Boolean(data), item.section);
  };

  // ── POPOVER ARCHIVIO (shared, rendered via portal) ──
  const archivioPopover = isMounted ? createPortal(
    <div
      ref={popoverRef}
      id="home-archive-panel"
      data-home-panel="archive"
      aria-hidden={!popoverOpen}
      inert={!popoverOpen ? true : undefined}
      role="dialog"
      aria-modal="false"
      aria-label="Archivio dei giorni"
      className={`archive-popover home-control-popover archive-days-panel ${popoverOpen ? 'is-open' : ''} ${isDark ? 'is-dark' : ''} fixed z-[9999] flex flex-col overflow-hidden ${garamond.className}`}
      style={{
        top: `${popoverPos.top}px`,
        right: `${popoverPos.right}px`,
        width: `${ARCHIVE_POPOVER_WIDTH}px`,
        maxWidth: 'calc(100vw - 32px)',
        transformOrigin: 'top right',
        maxHeight: `${archivePopoverMaxHeight}px`,
        height: 'auto',
      }}
    >
      {archivioPubblico.slice(0, 8).map((item) => item.foto_autore_url
        ? <link key={item.data} rel="preload" as="image" href={item.foto_autore_url} /> : null)}
      <div className="archive-header">
        <div className="archive-heading">
          <CalendarDays className="archive-heading-icon" strokeWidth={1.45} aria-hidden="true" />
          <span className={`${janeAust.className} archive-heading-title`}>{t('archiveTitle', lingua)}</span>
        </div>
        <button onClick={closeHomePanel} className="archive-close notebook-action notebook-action-compact notebook-action-icon" aria-label="Chiudi archivio"><X aria-hidden="true" /></button>
      </div>
      {dataSelezionata && dataSelezionata !== oggi && (
        <div className="archive-today-row">
          <button onClick={() => caricaGiorno(null, Boolean(data))} className="archive-today-link"><ChevronLeft aria-hidden="true" />Torna a oggi</button>
        </div>
      )}
      <div className="archive-search-wrap">
        <label className="archive-search-field">
          <Search className="archive-search-icon" aria-hidden="true" strokeWidth={1.7} />
          <input
            ref={archiveSearchRef}
            value={archivioQuery}
            onChange={(event) => {
              archiveRestoreDateRef.current = undefined;
              setArchivioQuery(event.target.value);
              setArchiveVisibleCount(ARCHIVE_BATCH_SIZE);
              if (archivioScrollRef.current) archivioScrollRef.current.scrollTop = 0;
            }}
            placeholder={{ IT: 'Cerca figura, data o tema', EN: 'Search figure, date, or theme', FR: 'Chercher figure, date ou thème', DE: 'Figur, Datum oder Thema suchen', ES: 'Buscar figura, fecha o tema', PT: 'Buscar figura, data ou tema' }[lingua] || 'Search figure, date, or theme'}
            aria-label={{ IT: 'Cerca nell’archivio', EN: 'Search archive', FR: 'Rechercher dans les archives', DE: 'Im Archiv suchen', ES: 'Buscar en el archivo', PT: 'Pesquisar no arquivo' }[lingua] || 'Search archive'}
          />
        </label>
      </div>
      <div className="archive-scroll-region relative flex-1 min-h-0">
        <div ref={archivioScrollRef} onScroll={checkArchivioScroll} aria-busy={archivioLoading} className={`archive-scroll overflow-y-auto h-full ${archivioHasScroll && !archivioAtTop ? 'has-fade-top' : ''} ${archivioHasScroll && !archivioAtBottom ? 'has-fade-bottom' : ''}`} style={{ maxHeight: '350px' }}>
          {archivioLoading ? (
            <p className={`archive-empty text-xs italic ${themeClasses.textMuted}`} role="status">{({ IT: 'Caricamento dell’archivio…', EN: 'Loading archive…', FR: 'Chargement des archives…', DE: 'Archiv wird geladen…', ES: 'Cargando archivo…', PT: 'A carregar o arquivo…' }[lingua])}</p>
          ) : archivio.length === 0 ? (
            <p className={`text-xs italic ${themeClasses.textMuted} text-center mt-6`}>Nessun giorno in archivio.</p>
          ) : archivioFiltrato.length === 0 ? (
            <p className={`archive-empty text-xs italic ${themeClasses.textMuted}`}>{({ IT: 'Nessun risultato trovato.', EN: 'No results found.', FR: 'Aucun résultat trouvé.', DE: 'Keine Ergebnisse gefunden.', ES: 'No se encontraron resultados.', PT: 'Nenhum risultato encontrado.' }[lingua] || 'No results found.')}</p>
          ) : (
            archiveRenderGroups.map(({ month: mese, items, count, offset }) => {
              const firstItem = items[0];
              const monthNumber = getMonthNumber(firstItem.data);
              const monthMood = getArchiveMonthMood(firstItem.data, lingua);

              return (
              <div key={mese} className={`archive-month archive-month-${monthNumber}`}>
                <div className="archive-month-tab">
                  <span className="archive-month-name">{mese}</span>
                  <span className="archive-month-count">{count} {({ IT: ['giornata', 'giornate'], EN: ['day', 'days'], FR: ['journée', 'journées'], DE: ['Tag', 'Tage'], ES: ['día', 'días'], PT: ['dia', 'dias'] }[lingua])[count === 1 ? 0 : 1]}</span>
                  <span className="archive-month-note">{monthMood}</span>
                </div>
                <ul className="archive-list">
                  {items.map((item, index) => {
                    const isOggi = item.data === oggi;
                    const isSelezionato = item.data === dataSelezionata;
                    const isVisited = visitedArchiveDates.has(item.data);
                    const guidingTheme = getArchiveGuidingTheme(item.tema_guida);
                    const entryLabel = [item.autore_giorno, guidingTheme, formatDataItaliana(item.data), isVisited ? 'già consultato' : null]
                      .filter(Boolean).join(', ');
                    return (
                      <li key={item.data}>
                        <button data-archive-date={item.data} onClick={() => { if (!isSelezionato) caricaGiorno(item.data, Boolean(data)); else closeHomePanel(); }}
                          aria-label={entryLabel}
                          className={`archive-entry ${
                            isSelezionato ? 'is-selected text-[#DE6B58]' : isDark ? 'text-[#D2C9B9]' : 'text-[#2A2522]'
                          } ${isOggi ? 'is-today' : ''} ${isVisited ? 'is-visited' : ''}`}
                          style={{ '--archive-entry-delay': `${80 + Math.min(index, 7) * 34}ms` } as CSSProperties}>
                          <ArchivePortrait key={item.foto_autore_url || 'initials'} source={item.foto_autore_url} initials={getInitials(item.autore_giorno).slice(0, 2)} eager={offset + index < 8} position={item.authorArchivePosition} />
                          <span className="archive-entry-copy">
                            <ArchiveAuthorName name={item.autore_giorno} />
                            {guidingTheme && <span className="archive-entry-theme">{guidingTheme}</span>}
                            {isOggi && <span className="archive-entry-today">{({ IT: 'Oggi', EN: 'Today', FR: 'Aujourd’hui', DE: 'Heute', ES: 'Hoy', PT: 'Hoje' }[lingua])}</span>}
                          </span>
                          <span className="archive-entry-date">{archiveDateFormatter.format(new Date(`${item.data}T12:00:00Z`))}</span>
                          <span className="archive-entry-chevron" aria-hidden="true">›</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              );
            })
          )}
          {archiveHasOpened && archiveHasMore && <div ref={archiveSentinelRef} className="archive-sentinel" aria-hidden="true" />}
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  const savedCardsDrawer = isMounted ? createPortal(
    <aside
      ref={savedDrawerRef}
      id="home-saved-panel"
      data-home-panel="saved"
      aria-hidden={!savedDrawerOpen}
      inert={!savedDrawerOpen ? true : undefined}
      role="dialog"
      aria-modal="false"
      aria-label={{ IT: 'Cose custodite', EN: 'Saved pages', FR: 'Pages sauvegardées', DE: 'Gespeicherte Seiten', ES: 'Páginas guardadas', PT: 'Páginas salvas' }[lingua] || 'Saved pages'}
      className={`saved-cards-drawer home-control-popover ${savedDrawerOpen ? 'is-open' : ''} ${isDark ? 'is-dark' : ''} ${garamond.className}`}
      style={savedPanelPosition}
    >
      <header className="saved-cards-header">
        <div>
          <span className="saved-cards-kicker">{{ IT: 'Il tuo cassetto', EN: 'Your drawer', FR: 'Votre tiroir', DE: 'Deine Schublade', ES: 'Tu cajón', PT: 'Sua gaveta' }[lingua] || 'Your drawer'}</span>
          <h2 className={`${garamond.className} italic font-bold`}>{t('savedPages', lingua)}</h2>
        </div>
        <button type="button" className="notebook-action notebook-action-compact notebook-action-icon" onClick={closeHomePanel} aria-label={t('close', lingua)}>
          <X aria-hidden="true" />
        </button>
      </header>
      {savedCards.length === 0 ? (
        <div className="saved-cards-empty">
          <Bookmark className="h-5 w-5" strokeWidth={1.45} aria-hidden="true" />
          <p>{({ IT: 'Qui ritroverai le schede che vorrai tenere con te.', EN: 'The pages you choose to keep will appear here.', FR: 'Ici vous trouverez les fiches que vous souhaitez conserver.', DE: 'Hier finden Sie die Seiten, die Sie aufbewahren möchten.', ES: 'Aquí encontrarás las fichas que quieras conservar.', PT: 'Aqui você encontrará as páginas que deseja manter.' }[lingua] || 'The pages you choose to keep will appear here.')}</p>
        </div>
      ) : (
        <ol className="saved-cards-list">
          {savedCards.map((item) => (
            <li key={item.id}>
              <button type="button" className="saved-card-open" onClick={() => openSavedCard(item)}>
                <span className="saved-card-date">{formatDataItaliana(item.date)}</span>
                <strong>{item.title}</strong>
                <span className="saved-card-excerpt">{item.excerpt}</span>
                {item.source ? <em>{item.source}</em> : null}
              </button>
              <button
                type="button"
                className="saved-card-remove"
                onClick={() => removeSavedCard(item.id)}
                aria-label={`${{ IT: 'Rimuovi', EN: 'Remove', FR: 'Supprimer', DE: 'Entfernen', ES: 'Eliminar', PT: 'Remover' }[lingua] || 'Remove'} ${item.title}`}
                title={{ IT: 'Rimuovi', EN: 'Remove', FR: 'Supprimer', DE: 'Entfernen', ES: 'Eliminar', PT: 'Remover' }[lingua] || 'Remove'}
              >
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      )}
      <footer>{
        {
          IT: `${savedCards.length} ${savedCards.length === 1 ? 'scheda custodita' : 'schede custodite'}`,
          EN: `${savedCards.length} saved ${savedCards.length === 1 ? 'item' : 'items'}`,
          FR: `${savedCards.length} ${savedCards.length === 1 ? 'fiche gardée' : 'fiches gardées'}`,
          DE: `${savedCards.length} ${savedCards.length === 1 ? 'gespeicherte Seite' : 'gespeicherte Seiten'}`,
          ES: `${savedCards.length} ${savedCards.length === 1 ? 'ficha guardada' : 'fichas guardadas'}`,
          PT: `${savedCards.length} ${savedCards.length === 1 ? 'página salva' : 'páginas salvas'}`
        }[lingua] || `${savedCards.length} saved`
      }</footer>
    </aside>,
    document.body
  ) : null;

  // Keep the day-turn layer outside the parallax content wrapper. That
  // wrapper uses a zero-distance translate3d for compositing, which would
  // otherwise make `position: fixed` relative to the full document instead
  // of the viewport.
  const dayTurnOverlay = isMounted && isTurningPage ? createPortal(
    <div
      className={`ink-day-transition is-${pageTurnPhase} ${isDark ? 'is-dark' : ''}`}
      aria-hidden="true"
    >
      <div className="ink-day-transition-canvas">
        <div className="ink-day-transition-sprite" />
      </div>
    </div>,
    document.body
  ) : null;

  const loadingScreen = (loading || isPreloadExiting) ? (
    <div
      className={`loading-screen-overlay ${isPreloadExiting ? 'is-exiting' : ''}`}
      aria-hidden={isPreloadExiting || undefined}
    >
      <LoadingNotebook isDark={isDark} lingua={lingua} requestedDate={requestedDate} />
    </div>
  ) : null;

  const requestedDay = requestedDate ?? getRomeDateIso();
  const requestedDayLabel = formatUtcDate(parseIsoUtc(requestedDay), lingua);
  const pendingDayArchiveAction = (
    <button
      ref={desktopArchiveTriggerRef}
      type="button"
      data-home-panel-trigger="archive"
      aria-expanded={popoverOpen}
      aria-controls={popoverOpen ? 'home-archive-panel' : undefined}
      aria-haspopup="dialog"
      onClick={(event) => toggleArchive(event.currentTarget)}
      className="notebook-action notebook-action-secondary notebook-missing-archive-action"
    >
      <CalendarDays aria-hidden="true" />
      {t('contentNotReadyArchive', lingua)}
    </button>
  );

  if (loading) return (
    <>
      {loadingScreen}
      {archivioPopover}
      {savedCardsDrawer}
    </>
  );

  if (error === 'unavailable') return (
    <div className={`notebook-load-error ${isDark ? 'is-dark' : ''} ${garamond.className}`}>
      <section className="notebook-load-error-paper" role="alert" aria-labelledby="notebook-load-error-title">
        <h1 id="notebook-load-error-title">{t('contentLoadErrorTitle', lingua)}</h1>
        <p>{t('contentLoadErrorMessage', lingua)}</p>
        {pendingDayArchiveAction}
      </section>
      {archivioPopover}
      {savedCardsDrawer}
    </div>
  );

  if (error === 'not-found') return (
    <div className={`notebook-missing-state ${isDark ? 'is-dark' : ''}`}>
      <section className={`notebook-missing-card ${garamond.className}`} role="status" aria-labelledby="notebook-missing-title">
        <p className="notebook-missing-kicker">
          <span>{t('contentNotReadyKicker', lingua)}</span>
          <span aria-hidden="true"> · </span>
          <time dateTime={requestedDay}>{requestedDayLabel}</time>
        </p>
        <span className="notebook-missing-ink" aria-hidden="true" />
        <h1 id="notebook-missing-title">{t('contentNotReadyTitle', lingua)}</h1>
        <p className="notebook-missing-message">{t('contentNotReadyMessage', lingua)}</p>
        <p className={`notebook-missing-note ${caveat.className}`}>{t('contentNotReadyNote', lingua)}</p>
        {pendingDayArchiveAction}
      </section>
      {archivioPopover}
      {savedCardsDrawer}
    </div>
  );

  if (!data) return null;

  const authorWorksCollection = sanitizeAuthorWorksCollection(
    data.author_works_collection,
    data.autore_giorno,
  );

  const authorDescription = sanitizeAuthorDescription(data.breve_descrizione);
  const dailyAnnotations = activeAnnotations(data, lingua);
  const annotated = (target: string, text: string) => (
    <AnnotatedText target={target} text={text} date={dataExLibris} annotations={dailyAnnotations} />
  );
  const bibleReference = getBibleReferenceParts(data.bibbia.fonte);
  const musicTitleLengthClass = getMusicTitleLengthClass(data.musica.brano);
  const musicHeading = (
    <div className="music-heading-block">
      <h4 className="card-primary-title text-3xl font-bold mb-2">{data.musica.brano}</h4>
      <p className="card-byline text-xl font-medium mb-2">
        {{ IT: 'di', EN: 'by', FR: 'par', DE: 'von', ES: 'de', PT: 'de' }[lingua] || 'by'}{' '}
        <span className="font-bold">{data.musica.autore}</span>
      </p>
      <p className="card-secondary-meta text-[#DE6B58] font-medium italic mb-5">{data.musica.genere}</p>
    </div>
  );
  const wordSocialLayout = getWordSocialCardLayout(
    data.parola_giorno.parola,
    data.parola_giorno.etimologia,
    data.parola_giorno.definizione,
    data.parola_giorno.esempio,
    data.parola_giorno.nota,
  );
  const previewParams = isMounted ? new URLSearchParams(window.location.search) : null;
  const editorSeasonalPreview = previewParams?.get('editorSeasonalPreview') === '1';
  const editorTavolaPreview = editorSeasonalPreview && previewParams?.get('editorTavolaPreview') === '1';
  const editorMuseumPreview = editorSeasonalPreview && previewParams?.get('editorMuseumPreview') === '1';
  const editorPostcardPreview = editorSeasonalPreview && previewParams?.get('editorPostcardPreview') === '1';
  const editorTicketPreview = editorSeasonalPreview && previewParams?.get('editorTicketPreview') === '1';
  const localSeasonPreview = (process.env.NODE_ENV === 'development' || editorSeasonalPreview)
    ? previewParams?.get('season') ?? null
    : null;
  const season = isSeasonId(localSeasonPreview) ? localSeasonPreview : getSeason(dataExLibris);
  const selectedSeasonalArtwork = editorSeasonalPreview
    ? getSeasonalArtworkById(previewParams?.get('seasonalArtwork') ?? '', seasonalArtworkConfig)
    : undefined;
  const seasonalArtwork = getLocalizedSeasonalArtwork(
    editorArtworkPreview ?? selectedSeasonalArtwork ?? getSeasonalArtwork(season, dataExLibris, seasonalArtworkConfig),
    lingua,
  ) ?? null;

  if (editorPostcardPreview || editorTicketPreview) {
    return (
      <div className={garamond.className} data-editor-surface-preview={editorPostcardPreview ? 'postcard' : 'ticket'}>
        {editorPostcardPreview ? (
          <DailyPostcard
            dataIso={dataExLibris}
            lingua={lingua}
            authorName={data.autore_giorno}
            authorBirthDate={data.autore_data_nascita}
            authorDeathDate={data.autore_data_decesso}
            authorImageUrl={data.foto_autore_url}
            authorImageCrop={authorImageCrop}
            quote={data.citazione}
            isActive
            seasonalArtworkOverride={seasonalArtwork}
            initiallyOpen
          />
        ) : (
          <SeasonalBookmark
            dataIso={dataExLibris}
            lingua={lingua}
            isDark={isDark}
            isActive
            seasonalArtworkOverride={seasonalArtwork}
            initiallyOpen
          />
        )}
      </div>
    );
  }

  return (
    <>
      {loadingScreen}
      <ParallaxBackground season={season} dataIso={dataExLibris} seasonalArtworkOverride={seasonalArtwork} showEspresso captionClassName={garamond.className} language={lingua} sealColor={currentSealColor} sceneDraft={sceneDraft} sceneViewport={sceneViewport} forceSeasonalArtwork={editorSeasonalPreview} editorHideContent={editorTavolaPreview && editorTavolaContentsHidden} museumPreview={editorMuseumPreview} initialMuseum={initialDay?.section === 'museo'} homePaperSurface>
      <HomeMusicSync tracks={data.music_tracks} date={dataExLibris} />
      <div
        ref={journalMaterialRef}
        className={`journal-material journal-material-${season} min-h-screen overflow-x-clip bg-transparent ${themeClasses.text} ${garamond.className} pt-6 md:pt-7 pb-0 px-4 md:px-8 ${themeClasses.selection} relative transition-colors duration-300`}
        style={{
          ...ambientLightStyle,
          '--daily-accent': dailyAccent.color,
          '--daily-accent-rgb': dailyAccent.rgb,
          opacity: editorTavolaPreview && editorTavolaContentsHidden ? 0 : undefined,
        } as CSSProperties}
      >
        <NotebookQuickNav
          isDark={isDark}
          lingua={lingua}
          hasTrace={Boolean(dailyTrace)}
          hasApod={Boolean(apod) || apodLoading}
          activeSection={activeSection}
          readingComplete={readingComplete}
          isMounted={isMounted}
        />
        {isMounted ? createPortal(
        <MobileReadingThread
          className={garamond.className}
          isDark={isDark}
          lingua={lingua}
          hasTrace={Boolean(dailyTrace)}
          hasApod={Boolean(apod) || apodLoading}
          activeSection={activeSection}
          open={mobileNavOpen}
          hidden={footerInView || !mobileReadingVisible}
          onToggle={() => {
            setControlsHidden(false);
            setMobileToolsOpen(false);
            setActiveHomePanel(null);
            setMobileNavOpen((current) => !current);
          }}
          onNavigate={() => setMobileNavOpen(false)}
        />,
          document.body,
        ) : null}
        {isMounted ? createPortal(
          <div className="top-control-panel fixed top-4 right-4 z-50 flex" data-scene-safe="interactive">
            <div className="top-control-primary-row">
            <button
              ref={desktopArchiveTriggerRef}
              type="button"
              data-home-panel-trigger="archive"
              aria-controls={popoverOpen ? 'home-archive-panel' : undefined}
              onClick={(event) => toggleArchive(event.currentTarget)}
              className="top-control-button notebook-action notebook-action-icon tab-archive"
              aria-label={{ IT: 'Archivio', EN: 'Archive', FR: 'Archives', DE: 'Archiv', ES: 'Archivo', PT: 'Arquivo' }[lingua]}
              data-tooltip={{ IT: 'Archivio', EN: 'Archive', FR: 'Archives', DE: 'Archiv', ES: 'Archivo', PT: 'Arquivo' }[lingua] || 'Archive'}
              aria-expanded={popoverOpen}
              aria-haspopup="dialog"
            >
              <CalendarDays className="w-5 h-5" aria-hidden="true" />
            </button>

          <button
            ref={desktopSavedTriggerRef}
            data-home-panel-trigger="saved"
            aria-controls={savedDrawerOpen ? 'home-saved-panel' : undefined}
            type="button"
            onClick={(event) => {
              toggleSavedDrawer(event.currentTarget);
            }}
            className="top-control-button notebook-action notebook-action-icon tab-saved"
            aria-label={{ IT: 'Cose custodite', EN: 'Saved pages', FR: 'Pages sauvegardées', DE: 'Gespeicherte Seiten', ES: 'Páginas guardadas', PT: 'Páginas salvas' }[lingua] || 'Saved pages'}
            data-tooltip={{ IT: 'Cose custodite', EN: 'Saved', FR: 'Pages sauvegardées', DE: 'Gespeichert', ES: 'Guardado', PT: 'Salvo' }[lingua] || 'Saved'}
            aria-expanded={savedDrawerOpen}
            aria-haspopup="dialog"
          >
            {savedCards.length > 0 ? <BookmarkCheck className="w-5 h-5" aria-hidden="true" /> : <Bookmark className="w-5 h-5" aria-hidden="true" />}
          </button>

          <HomeMusicButton language={lingua} open={activeHomePanel === 'music'} onClick={(trigger) => toggleHomePanel('music', trigger)} />
          <span className="home-control-separator" aria-hidden="true" />
          <button type="button" data-home-panel-trigger="preferences"
            className="top-control-button notebook-action notebook-action-icon"
            aria-label={PREFERENCES_COPY[lingua].title} data-tooltip={PREFERENCES_COPY[lingua].title}
            aria-expanded={activeHomePanel === 'preferences'}
            aria-controls={activeHomePanel === 'preferences' ? 'home-preferences-panel' : undefined} aria-haspopup="dialog"
            onClick={(event) => toggleHomePanel('preferences', event.currentTarget)}>
            <Settings className="h-5 w-5" aria-hidden="true" />
          </button>
            </div>
            <DailySurfaceSelector
              mode={dailySurfaceMode}
              language={lingua}
              onChange={setDailySurfaceMode}
            />
          </div>,
          document.body
        ) : null}
        {isMounted ? createPortal(
          <>
            <GlobalAudioControl language={lingua} open={activeHomePanel === 'music'} onClose={closeHomePanel} onDismiss={dismissHomePanel} triggerRef={lastHomePanelTriggerRef} />
            <PreferencesPanel lingua={lingua} mode={themeMode} disabled={traducendo} open={activeHomePanel === 'preferences'}
              onLanguage={cambiaLingua} onTheme={setThemeMode} onClose={closeHomePanel} triggerRef={lastHomePanelTriggerRef} />
          </>,
          document.body,
        ) : null}
        {isMounted ? createPortal(<div
          ref={mobileToolsRef}
          className={`mobile-tools ${garamond.className} ${isDark ? 'is-dark' : ''} ${mobileToolsOpen ? 'is-open' : ''} ${controlsHidden && !mobileToolsOpen && !activeHomePanel ? 'is-hidden' : ''}`}
        >
          <div
            id="mobile-tools-menu"
            className="mobile-tools-menu"
            aria-hidden={!mobileToolsOpen}
            inert={!mobileToolsOpen ? true : undefined}
          >
            {mobileMenuTab === 'main' ? (
              <div className="flex flex-col gap-[3px] animate-menu-fade">
                <button
                  type="button"
                  onClick={() => setMobileMenuTab('lang')}
                  className="w-full"
                >
                  <Languages className="h-4 w-4" />
                  <div className="flex items-center justify-between w-full pr-1">
                    <span>{{ IT: 'Lingua', EN: 'Language', FR: 'Langue', DE: 'Sprache', ES: 'Idioma', PT: 'Idioma' }[lingua] || 'Language'}</span>
                    <span className="text-[10px] uppercase tracking-wider opacity-60 flex items-center gap-0.5 not-italic font-sans">
                      {lingua}
                      <ChevronRight className="w-3 h-3 text-[#DE6B58]" />
                    </span>
                  </div>
                </button>
                  <button
                    ref={mobileArchiveTriggerRef}
                    data-home-panel-trigger="archive"
                    aria-controls={popoverOpen ? 'home-archive-panel' : undefined}
                    type="button"
                    onClick={(event) => {
                      setMobileToolsOpen(false);
                      toggleArchive(mobileToolsTriggerRef.current ?? event.currentTarget);
                    }}
                    aria-expanded={popoverOpen}
                    aria-haspopup="dialog"
                  >
                    <CalendarDays className="h-4 w-4" />
                    <span>{{ IT: 'Archivio', EN: 'Archive', FR: 'Archives', DE: 'Archiv', ES: 'Archivo', PT: 'Arquivo' }[lingua] || 'Archive'}</span>
                  </button>
                <button
                  ref={mobileSavedTriggerRef}
                  data-home-panel-trigger="saved"
                  aria-controls={savedDrawerOpen ? 'home-saved-panel' : undefined}
                  type="button"
                  onClick={(event) => {
                    setMobileToolsOpen(false);
                    toggleSavedDrawer(mobileToolsTriggerRef.current ?? event.currentTarget);
                  }}
                  aria-expanded={savedDrawerOpen}
                  aria-haspopup="dialog"
                >
                  {savedCards.length > 0 ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                  <span>{{ IT: 'Cose custodite', EN: 'Saved pages', FR: 'Pages sauvegardées', DE: 'Gespeicherte Seiten', ES: 'Páginas guardadas', PT: 'Páginas salvas' }[lingua] || 'Saved pages'}</span>
                </button>
                <HomeMusicButton language={lingua} mobile open={activeHomePanel === 'music'}
                  onClick={(trigger) => toggleHomePanel('music', mobileToolsTriggerRef.current ?? trigger)} />
                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    window.dispatchEvent(new Event(TICKET_DOWNLOAD_EVENT));
                  }}
                  aria-label={{ IT: 'Scarica il biglietto', EN: 'Download ticket', FR: 'Télécharger le billet', DE: 'Ticket herunterladen', ES: 'Descargar billete', PT: 'Descarregar bilhete' }[lingua] || 'Download ticket'}
                >
                  <FileDown className="h-4 w-4" />
                  <span>{{ IT: 'Scarica il biglietto', EN: 'Download ticket', FR: 'Télécharger le billet', DE: 'Ticket herunterladen', ES: 'Descargar billete', PT: 'Descarregar bilhete' }[lingua] || 'Download ticket'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    window.dispatchEvent(new CustomEvent('taccuino:download-postcard', { detail: { face: 'front' } }));
                  }}
                  aria-label={{ IT: 'Scarica cartolina · fronte', EN: 'Download postcard · front', FR: 'Télécharger la carte · recto', DE: 'Postkarte herunterladen · Vorderseite', ES: 'Descargar postal · anverso', PT: 'Descarregar postal · frente' }[lingua] || 'Download postcard · front'}
                >
                  <FileDown className="h-4 w-4" />
                  <span>{{ IT: 'Cartolina · fronte', EN: 'Postcard · front', FR: 'Carte · recto', DE: 'Postkarte · vorne', ES: 'Postal · anverso', PT: 'Postal · frente' }[lingua] || 'Postcard · front'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileToolsOpen(false);
                    window.dispatchEvent(new CustomEvent('taccuino:download-postcard', { detail: { face: 'back' } }));
                  }}
                  aria-label={{ IT: 'Scarica cartolina · retro', EN: 'Download postcard · back', FR: 'Télécharger la carte · verso', DE: 'Postkarte herunterladen · Rückseite', ES: 'Descargar postal · reverso', PT: 'Descarregar postal · verso' }[lingua] || 'Download postcard · back'}
                >
                  <FileDown className="h-4 w-4" />
                  <span>{{ IT: 'Cartolina · retro', EN: 'Postcard · back', FR: 'Carte · verso', DE: 'Postkarte · hinten', ES: 'Postal · reverso', PT: 'Postal · verso' }[lingua] || 'Postcard · back'}</span>
                </button>
                <button
                  type="button"
                  className="mobile-tools-theme-row"
                  onClick={() => setMobileMenuTab('theme')}
                >
                  <ThemeModeIcon mode={themeMode} className="h-4 w-4" />
                  <div className="mobile-tools-theme-copy">
                    <span>{THEME_MODE_COPY[lingua].label}</span>
                    <span className="mobile-tools-theme-value">
                      {THEME_MODE_COPY[lingua][themeMode]}
                    </span>
                  </div>
                  <ChevronRight className="mobile-tools-theme-chevron w-3 h-3 text-[#DE6B58]" />
                </button>
              </div>
            ) : mobileMenuTab === 'theme' ? (
              <div className="flex flex-col gap-[3px] animate-menu-fade">
                <button
                  type="button"
                  onClick={() => setMobileMenuTab('main')}
                  className="mobile-tools-back-btn w-full flex items-center justify-between text-left border-b border-stone-200 dark:border-white/5 pb-2.5 mb-1.5 rounded-none"
                >
                  <ChevronLeft className="h-4 w-4 text-[#DE6B58]" />
                  <div className="flex items-center justify-between w-full pr-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8A817C] dark:text-[#A0A0A0] not-italic font-sans">
                      {THEME_MODE_COPY[lingua].label}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider opacity-60 flex items-center gap-0.5 not-italic font-sans">
                      {{ IT: 'Indietro', EN: 'Back', FR: 'Retour', DE: 'Zurück', ES: 'Atrás', PT: 'Voltar' }[lingua] || 'Back'}
                    </span>
                  </div>
                </button>
                {THEME_MODES.map((nextMode) => (
                  <button
                    key={nextMode}
                    type="button"
                    aria-pressed={themeMode === nextMode}
                    aria-label={nextMode === 'system' ? SYSTEM_THEME_DESCRIPTION[lingua] : undefined}
                    className={themeMode === nextMode ? 'mobile-tools-lang-active' : 'hover:translate-x-0.5'}
                    onClick={() => {
                      setThemeMode(nextMode);
                      setMobileToolsOpen(false);
                      setMobileMenuTab('main');
                    }}
                  >
                    <ThemeModeIcon mode={nextMode} className="h-4 w-4" />
                    <span>{THEME_MODE_COPY[lingua][nextMode]}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-[3px] animate-menu-fade">
                <button
                  type="button"
                  onClick={() => setMobileMenuTab('main')}
                  className="mobile-tools-back-btn w-full flex items-center justify-between text-left border-b border-stone-200 dark:border-white/5 pb-2.5 mb-1.5 rounded-none"
                >
                  <ChevronLeft className="h-4 w-4 text-[#DE6B58]" />
                  <div className="flex items-center justify-between w-full pr-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8A817C] dark:text-[#A0A0A0] not-italic font-sans">
                      {{ IT: 'Lingua', EN: 'Language', FR: 'Langue', DE: 'Sprache', ES: 'Idioma', PT: 'Idioma' }[lingua] || 'Language'}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider opacity-60 flex items-center gap-0.5 not-italic font-sans">
                      {{ IT: 'Indietro', EN: 'Back', FR: 'Retour', DE: 'Zurück', ES: 'Atrás', PT: 'Voltar' }[lingua] || 'Back'}
                    </span>
                  </div>
                </button>
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    disabled={traducendo}
                    onClick={() => {
                      setMobileToolsOpen(false);
                      void cambiaLingua(lang.code);
                    }}
                    className={
                      lingua === lang.code
                        ? 'mobile-tools-lang-active'
                        : 'hover:translate-x-0.5'
                    }
                  >
                    {lang.flag}
                    <span>{lang.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            ref={mobileToolsTriggerRef}
            data-home-panel-trigger="tools"
            type="button"
            className="mobile-tools-trigger notebook-action notebook-action-icon"
            aria-label={{ IT: 'Apri strumenti', EN: 'Open tools', FR: 'Ouvrir les outils', DE: 'Werkzeuge öffnen', ES: 'Abrir herramientas', PT: 'Abrir ferramentas' }[lingua] || 'Open tools'}
            aria-expanded={mobileToolsOpen}
            aria-controls="mobile-tools-menu"
            onClick={() => {
              setControlsHidden(false);
              setMobileNavOpen(false);
              setActiveHomePanel(null);
              setMobileToolsOpen((current) => !current);
            }}
          >
            <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
          </button>
        </div>, document.body) : null}
        <span className="sr-only" role="status" aria-live="polite">
          {isTurningPage ? ({ IT: 'Cambio giorno in corso', EN: 'Changing day', FR: 'Changement de jour...', DE: 'Tag wird gewechselt...', ES: 'Cambiando de día...', PT: 'Alterando o dia...' }[lingua] || 'Changing day') : ''}
        </span>
        {dayTurnOverlay}
        <main
          className={`journal-page-enter journal-page-transition is-${pageTurnPhase} w-full max-w-4xl mx-auto space-y-5 md:space-y-7 relative z-10`}
          aria-busy={isTurningPage}
        >
          <header className="journal-hero text-center relative px-4" data-scene-safe="content">
            <div className="relative z-10" data-reveal-readability>
              <div className="journal-brand-lockup">
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- preserve native modified-click behavior while ordinary clicks use the in-app day transition */}
                <a
                  href="/"
                  aria-label={{ IT: 'Vai alla Home del giorno corrente', EN: 'Go to today’s home', FR: 'Accéder à la page du jour', DE: 'Zur heutigen Startseite', ES: 'Ir a la página de hoy', PT: 'Ir para a página de hoje' }[lingua] || 'Vai alla Home del giorno corrente'}
                  onClick={handleDayAtlasLogoClick}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- preserve the original SVG asset and its intrinsic proportions */}
                  <img
                    src="/brand/day-atlas-lockup-writers-blood.svg"
                    alt="Day Atlas"
                    width={1539.942}
                    height={300.208}
                    draggable={false}
                  />
                </a>
              </div>
              <h1
                className="journal-hero-title text-[36px] sm:text-[44px] md:text-[48px] lg:text-[52px] font-medium tracking-tight mb-2"
                style={{
                  textShadow: isDark
                    ? '0 2px 10px rgba(0,0,0,0.55)'
                    : '0 1px 1px rgba(255,252,242,0.75)',
                }}
              >
                <span className={`${janeAust.className} jane-aust-wordmark notebook-wordmark hero-ink-title journal-wordmark-reserve animate-handwrite`}>
                  {t('dayTitle', lingua)}
                </span>
              </h1>
              <p
                className={`journal-hero-subtitle ${garamond.className} ${isDark ? 'text-[#D4D4D4]' : 'text-[#4A433F]'} mx-auto`}
                style={{
                  textShadow: isDark
                    ? '0 1px 3px rgba(0,0,0,0.5)'
                    : '0 1px 1px rgba(255,252,242,0.75)',
                }}
              >
                {t('dayHeroSubtitle', lingua)}
              </p>
              {erroreTraduzioni && <p className="text-xs text-[#DE6B58] italic mt-2">{erroreTraduzioni}</p>}
              <WatercolorDivider isDark={isDark} accentColor={dailyAccent.color} />
            </div>
          </header>

        <DailyCorrespondences
            data={data}
            trace={dailyTrace}
            dataIso={dataExLibris}
            lingua={lingua}
            isDark={isDark}
            musicCover={musicCover}
          sealColor={currentSealColor}
          skyTargetId="effemeridi"
          seasonalArtwork={seasonalArtwork}
          apod={apod}
          saintArtwork={visibleSaintArtwork}
          readingMedia={readingMedia}
          editorialMedia={editorialMedia}
          editorialMediaCrops={editorialMediaCrops}
          onOpenStories={() => setSocialStoriesOpen(true)}
        />

        <section id="autore" className="author-feature scroll-mt-28 pt-0 pb-4 md:pb-5 relative px-4">
  <div className="relative z-10">
    <div className="author-feature-layout mx-auto flex max-w-4xl flex-col items-center gap-10 md:flex-row md:items-center md:justify-center">
      {data.foto_autore_url && (
        <div className="author-photo-wrap relative z-20 flex-shrink-0" style={{ transform: 'rotate(-2.5deg)' }}>
          <div
            className="masking-tape author-photo-tape"
            style={{
              position: 'absolute',
              top: '-8px',
              left: '-18px',
              transform: 'rotate(-32deg)',
              zIndex: 10,
              width: '80px',
              height: '22px',
              opacity: 0.8,
            }}
          />
          <div
            className="author-photo-paper relative photo-paper-shadow"
            style={{
              background: themeClasses.photoBg,
              border: `1px solid ${themeClasses.photoBorder}`,
              padding: '10px 10px 28px 10px',
            }}
          >
            <div className="author-photo-image-frame">
              <img
                className="author-photo-portrait"
                draggable={false}
                src={data.foto_autore_url}
                alt={data.autore_giorno}
                {...eagerImageProps}
                style={getEditorialMediaCropImageStyle(authorImageCrop)}
              />
            </div>
            <span className={`${caveat.className} author-photo-caption`}>
              {inizialiExLibris} · {formatExLibrisDate(dataExLibris)}
            </span>
          </div>
        </div>
      )}

      <div
        className="relative z-10 w-full min-w-0 flex-1 text-center md:text-left"
        data-reveal-readability
      >
        <div className="relative z-10">
          <div className="mb-3 select-none flex justify-center md:justify-start">
            <div className="author-section-script-heading" aria-label={t('authorOfTheDay', lingua)}>
              <Feather className="author-section-script-feather" strokeWidth={1.45} aria-hidden="true" />
              <span className={`${janeAust.className} author-section-script-title`}>
                {t('authorOfTheDay', lingua)}
              </span>
            </div>
          </div>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-bold leading-tight mb-4"
            style={{
              textShadow: isDark
                ? '0 2px 8px rgba(0,0,0,0.5)'
                : '0 1px 1px rgba(255,252,242,0.75)',
            }}
          >
            <TypewriterText text={data.autore_giorno} />
          </h2>
          <p
            className={`text-xl md:text-2xl leading-relaxed font-medium ${isDark ? 'text-[#C0C0C0]' : 'text-[#4A433F]'}`}
            style={{
              textShadow: isDark
                ? '0 1px 2px rgba(0,0,0,0.45)'
                : '0 1px 1px rgba(255,252,242,0.75)',
            }}
          >
            {annotated('breve_descrizione', authorDescription)}
          </p>
          {authorWorksCollection ? (
            <AuthorWorksDialog
              collection={authorWorksCollection}
              isDark={isDark}
            />
          ) : null}
        </div>
      </div>
    </div> {/* chiude mx-auto flex */}

    <div className="mt-8">
      <Card
        key={`${dataExLibris}:citazione`}
        id="citazione"
        title={<span className={`${janeAust.className} quote-section-script-title`}>{t('quoteCard', lingua)}</span>}
        icon={Quote}
        isDark={isDark}
        className="scroll-mt-28"
        exportDate={formatExLibrisDate(dataExLibris)}
        shareAction={<ShareButton type="quote" data={data} date={dataExLibris} isDark={isDark} lingua={lingua} />}
        isSaved={isCardSaved('citazione')}
        onToggleSaved={() => saveCard('citazione', `${{ IT: 'Citazione di', EN: 'Quote by', FR: 'Citation de', DE: 'Zitat von', ES: 'Cita de', PT: 'Citação de' }[lingua] || 'Quote by'} ${data.citazione.autore}`, data.citazione.testo, data.citazione.fonte)}
      >
        <blockquote className="quote-editorial md:px-8">
          <EditorialQuoteText text={data.citazione.testo} annotation={{ target: 'citazione.testo', date: dataExLibris, annotations: dailyAnnotations }} />
          <footer className="quote-editorial-footer text-right text-lg clear-both pt-2">
            <span className="font-bold">{data.citazione.autore}</span>
            <span className={`${themeClasses.textMuted} italic font-medium`}> — {data.citazione.fonte}</span>
          </footer>
        </blockquote>
      </Card>
    </div>

    {SHOW_LEGACY_QUOTE_IMAGE_EXPORT && <>
    <div className="flex justify-center mt-6">
      {!showExportCard && (
        <button
          onClick={() => setShowExportCard(true)}
          className={`author-share-trigger notebook-action notebook-action-secondary ${isDark ? 'is-dark' : ''}`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {{ IT: 'Esporta come immagine', EN: 'Export as image', FR: 'Exporter comme image', DE: 'Als Bild exportieren', ES: 'Exportar como imagen', PT: 'Exportar como imagem' }[lingua] || 'Export as image'}
        </button>
      )}
    </div>

    <div
      className={`overflow-hidden transition-all duration-500 ease-in-out ${
        showExportCard
          ? 'max-h-[1400px] opacity-100 translate-y-0 mt-5'
          : 'max-h-0 opacity-0 -translate-y-2 mt-0'
      }`}
      aria-hidden={!showExportCard}
    >
      <div className="pt-1 pb-1">
        <p className={`author-export-note ${themeClasses.textMuted} ${showExportCard ? 'opacity-100' : 'opacity-0'}`}>
          {{
            IT: 'Anteprima della card da condividere (formato 9:16)',
            EN: 'Preview of the shareable card (9:16 format)',
            FR: 'Aperçu de la carte à partager (format 9:16)',
            DE: 'Vorschau der teilbaren Karte (Format 9:16)',
            ES: 'Vista previa de la tarjeta para compartir (formato 9:16)',
            PT: 'Visualização do cartão a partilhar (formato 9:16)'
          }[lingua] || 'Preview of the shareable card (9:16 format)'}
        </p>
        <div className={`author-export-shell ${isDark ? 'is-dark' : ''}`}>
          <AuthorExportCard
            autoreGiorno={data.autore_giorno}
            breveDescrizione={authorDescription}
            authorMetadata={{
              birthDate: data.autore_data_nascita ?? null,
              deathDate: data.autore_data_decesso ?? null,
              gender: data.autore_genere ?? 'unknown',
            }}
            fotoAutoreUrl={data.foto_autore_url}
            fotoAutoreCrop={authorImageCrop}
            citazione={data.citazione}
            dataOdierna={getDisplayDate(data, lingua, dataSelezionata)}
            dataIso={dataExLibris}
            isDark={isDark}
            onHidePreview={() => setShowExportCard(false)}
            hidePreviewLabel={t('hide', lingua)}
            saveImageLabel={t('save', lingua)}
            lingua={lingua}
          />
        </div>
      </div>
    </div>
    </>}
  </div> {/* chiude relative z-10 */}
</section>

          <div className="editorial-card-stack" data-has-trace={dailyTrace ? 'true' : 'false'}>

            <Card key={`${dataExLibris}:parola`} id="parola" title={<span className={`${janeAust.className} home-section-script-title`}>{t('wordCard', lingua)}</span>} icon={Type} isDark={isDark} className="scroll-mt-28"
              shareAction={<ShareButton type="word" data={data} date={dataExLibris} isDark={isDark} lingua={lingua} />}
              filename={`parola-${data.parola_giorno.parola.toLowerCase()}`}
              exportDate={formatExLibrisDate(dataExLibris)}
              socialExportVariant="word"
              socialExportLayout={wordSocialLayout}
              isSaved={isCardSaved('parola')}
              onToggleSaved={() => saveCard('parola', data.parola_giorno.parola, data.parola_giorno.definizione, data.parola_giorno.etimologia)}
              floatingContent={data.parola_giorno.nota ? (
                <aside className={`margin-note word-floating-note ${isDark ? 'is-dark' : ''}`}>
                  <span className={`${caveat.className} word-card-margin-note-text`}>
                    {annotated('parola_giorno.nota', getMarginalia(data.parola_giorno.nota))}
                  </span>
                </aside>
              ) : null}>
              <div className="word-card-intro text-center mb-6">
                <h4 className={`word-card-word card-primary-title text-4xl font-bold text-[#DE6B58] mb-2 ${getWordTitleMetrics(data.parola_giorno.parola).className}`}
                  style={getWordTitleStyle(data.parola_giorno.parola)}>{data.parola_giorno.parola}</h4>
                <p className={`word-card-etymology card-secondary-meta ${themeClasses.textMuted} italic font-medium text-lg`}>{annotated('parola_giorno.etimologia', data.parola_giorno.etimologia)}</p>
              </div>
              <p className="word-card-definition card-body-copy text-xl font-medium mb-4"><strong className="font-bold">{{ IT: 'Definizione', EN: 'Definition', FR: 'Définition', DE: 'Definition', ES: 'Definición', PT: 'Definição' }[lingua] || 'Definition'}:</strong> {annotated('parola_giorno.definizione', data.parola_giorno.definizione)}</p>
              {data.parola_giorno.esempio && data.parola_giorno.esempio.trim() !== '' && data.parola_giorno.esempio !== 'null' && (
                <p className={`word-card-example text-lg font-medium italic quote-example-note ${isDark ? 'is-dark' : ''}`}>&quot;{annotated('parola_giorno.esempio', data.parola_giorno.esempio)}&quot;</p>
              )}
              {data.parola_giorno.nota && (
                <aside className={`margin-note word-card-export-note ${isDark ? 'is-dark' : ''}`}>
                  <span className={`${caveat.className} word-card-margin-note-text`}>{annotated('parola_giorno.nota', getMarginalia(data.parola_giorno.nota))}</span>
                </aside>
              )}
            </Card>


            {data.poesia.testo.trim() ? <Card key={`${dataExLibris}:poesia`} id="poesia" title={<span className={`${janeAust.className} home-section-script-title`}>{t('poemCard', lingua)}</span>} icon={Feather} isDark={isDark} className="scroll-mt-28"
              shareAction={<ShareButton type="poem" data={data} date={dataExLibris} isDark={isDark} lingua={lingua}
                poemMedia={{ artwork: readingMedia.poesia, crop: editorialMediaCrops.tavola_poesia }} />}
              isSaved={isCardSaved('poesia')}
              onToggleSaved={() => saveCard('poesia', data.poesia.fonte || t('poemCard', lingua), data.poesia.testo.slice(0, 180), data.poesia.autore)}>
              <div className={`reading-card-layout ${hasPoemImage ? 'has-image' : ''}`}>
                {hasPoemImage ? (
                  <figure className="reading-card-artwork reading-card-artwork-poem reading-card-mounted-slide" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element -- dynamic proxied media must remain usable by the DOM export */}
                    <img
                      draggable={false}
                      src={poemImageUrl}
                      alt=""
                      onError={() => setFailedPoemImage({ date: dataExLibris, url: poemImageUrl })}
                      {...lazyImageProps}
                    />
                    <span className={`${caveat.className} author-photo-caption mounted-slide-caption`}>
                      {getInitials(data.poesia.autore || t('poemCard', lingua))} · {formatExLibrisDate(dataExLibris)}
                    </span>
                  </figure>
                ) : null}
                <div className="reading-card-copy">
                  <div className="reading-card-poem-main">
                    <DecorativeInitialText
                      text={data.poesia.testo}
                      annotation={{ target: 'poesia.testo', date: dataExLibris, annotations: dailyAnnotations }}
                      className="whitespace-pre-wrap text-xl font-medium leading-relaxed mb-6"
                      initialTone="blue"
                    />
                    <div className="poem-bible-attribution text-left pt-4 mb-6">
                      <p className="font-bold text-xl">{data.poesia.autore}</p>
                      <p className={`${themeClasses.textMuted} font-medium italic`}>{data.poesia.fonte}</p>
                    </div>
                  </div>
                </div>
                {data.poesia.nota && (
                  <div className={`reading-note ${isDark ? 'is-dark' : ''}`}>
                    <span className="reading-note-label font-bold text-[#DE6B58] text-xs tracking-widest uppercase block mb-1">{{ IT: 'Perché questa scelta', EN: 'Why this choice', FR: 'Pourquoi ce choix', DE: 'Warum diese Wahl', ES: '¿Por qué esta elección?', PT: 'Por que esta escolha' }[lingua] || 'Why this choice'}</span>
                    {annotated('poesia.nota', data.poesia.nota)}
                  </div>
                )}
                {readingMedia.poesia?.sourceUrl ? (
                  <a
                    href={readingMedia.poesia.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reading-card-credit"
                    aria-label={getReadingMediaCreditLabel(lingua, readingMedia.poesia)}
                  >
                    {getReadingMediaCreditLabel(lingua, readingMedia.poesia)}
                  </a>
                ) : readingMedia.poesia?.credit ? (
                  <span className="reading-card-credit">{getReadingMediaCreditLabel(lingua, readingMedia.poesia)}</span>
                ) : null}
              </div>
              </Card> : null}

            <Card key={`${dataExLibris}:bibbia`} id="bibbia" title={<span className={`${janeAust.className} home-section-script-title`}>{t('bibleCard', lingua)}</span>} icon={BookOpen} isDark={isDark} className="scroll-mt-28"
              shareAction={<ShareButton type="bible" data={data} date={dataExLibris} isDark={isDark} lingua={lingua} />}
              isSaved={isCardSaved('bibbia')}
              onToggleSaved={() => saveCard('bibbia', data.bibbia.fonte, data.bibbia.testo.slice(0, 180))}>
              <div className="reading-card-layout reading-card-layout-bible">
                <div className="reading-card-bible-folio">
                  <div className="reading-card-bible-folio-content">
                    <header className="reading-card-bible-folio-header">
                      <span className="reading-card-bible-folio-book">{bibleReference.book}</span>
                      <span className="reading-card-bible-folio-reference" aria-label={data.bibbia.fonte}>
                        {bibleReference.coordinates || data.bibbia.fonte}
                      </span>
                    </header>
                    {bibleReference.source ? (
                      <span className="reading-card-bible-folio-source">Fonte: {bibleReference.source}</span>
                    ) : null}
                    <div className="reading-card-copy">
                      <DecorativeInitialText
                        text={data.bibbia.testo}
                        annotation={{ target: 'bibbia.testo', date: dataExLibris, annotations: dailyAnnotations }}
                        className="reading-card-bible-quote whitespace-pre-wrap font-medium"
                        initialTone="red"
                      />
                    </div>
                  </div>
                </div>
                {data.bibbia.nota ? (
                  <div className="reading-card-bible-annotation">
                    <div className={`reading-note reading-card-bible-note ${isDark ? 'is-dark' : ''}`}>
                      <span className="reading-note-label font-bold text-[#DE6B58] text-xs tracking-widest uppercase block mb-1">{{ IT: 'Il senso del passaggio', EN: 'The meaning of the passage', FR: 'Le sens du passage', DE: 'Die Bedeutung der Passage', ES: 'El sentido del pasaje', PT: 'O sentido da passagem' }[lingua] || 'The meaning of the passage'}</span>
                      {annotated('bibbia.nota', data.bibbia.nota)}
                    </div>
                  </div>
                ) : null}
              </div>
            </Card>

            <div className="reading-social-render-source reading-social-render-source-poesia" aria-hidden="true">
              <ReadingExportCard
                ref={poemExportCardRef}
                kind="poesia"
                testo={data.poesia.testo}
                autore={data.poesia.autore}
                fonte={data.poesia.fonte}
                fotoUrl={poemImageUrl}
                dataOdierna={getDisplayDate(data, lingua, dataSelezionata)}
                dataIso={dataExLibris}
                isDark={isDark}
                saveImageLabel={t('save', lingua)}
                lingua={lingua}
              />
            </div>

            <div className="reading-social-render-source reading-social-render-source-bibbia" aria-hidden="true">
              <ReadingExportCard
                ref={bibleExportCardRef}
                kind="bibbia"
                testo={data.bibbia.testo}
                fonte={data.bibbia.fonte}
                dataOdierna={getDisplayDate(data, lingua, dataSelezionata)}
                dataIso={dataExLibris}
                isDark={isDark}
                saveImageLabel={t('save', lingua)}
                lingua={lingua}
              />
            </div>

            <Card key={`${dataExLibris}:santi`} id="santi" title={<span className={`${janeAust.className} home-section-script-title`}>{t('saintsCard', lingua)}</span>} icon={Church} isDark={isDark} className="scroll-mt-28"
              shareAction={<ShareButton type="saint" data={data} date={dataExLibris} isDark={isDark} lingua={lingua}
                saintMedia={{ artwork: saintArtwork?.saintName === dataOriginale?.santi[0]?.nome ? saintArtwork : null,
                  overrides: editorialMedia, crop: editorialMediaCrops.tavola_santi }} />}
              isSaved={isCardSaved('santi')}
              onToggleSaved={() => saveCard('santi', data.santi.map((santo) => santo.nome).join(', '), data.santi[0]?.biografia ?? '', data.santi.map((santo) => santo.ruolo).join(' · '))}>
              <div className={`saints-card-layout ${data.santi.length > 1 ? 'has-multiple-saints' : 'has-single-saint'}`}>
                {visibleSaintArtwork ? (
                  <figure className="saint-card-artwork saint-card-mounted-slide">
                    <img
                      draggable={false}
                      src={editorialMedia.santi || `/api/image-proxy?url=${encodeURIComponent(visibleSaintArtwork.imageUrl)}`}
                      alt=""
                      crossOrigin={editorialMedia.santi ? undefined : 'anonymous'}
                      {...lazyImageProps}
                    />
                    <span className={`${caveat.className} author-photo-caption mounted-slide-caption`}>
                      {data.santi[0]?.nome?.split(/\s+(?:di|da|del|della|de|degli|delle)\s+/i)[0] || t('saintsCard', lingua)} · {formatExLibrisDate(dataExLibris)}
                    </span>
                  </figure>
                ) : null}
                <ul className="saints-card-copy space-y-6">
                {data.santi.map((santo, idx) => (
                  <li key={idx} className={`border-b ${themeClasses.border} last:border-0 pb-4 last:pb-0`}>
                    <h4 className="card-primary-title text-2xl font-bold mb-1">{santo.nome}</h4>
                    <p className="card-secondary-meta text-[#DE6B58] font-medium italic mb-2">{[santo.ruolo, santo.anni ? `(${santo.anni})` : ''].filter(Boolean).join(' ')}</p>
                    <p className="card-body-copy text-lg font-medium leading-relaxed">{annotated(`santi.${idx}.biografia`, santo.biografia)}</p>
                  </li>
                ))}
                </ul>
                <SaintArtworkCreditLine
                  artwork={visibleSaintArtwork}
                  overrides={editorialMedia}
                  lingua={lingua}
                />
              </div>
            </Card>

            <Card key={`${dataExLibris}:avvenimenti`} id="avvenimenti" title={<span className={`${janeAust.className} home-section-script-title`}>{t('eventsCard', lingua)}</span>} icon={CalendarDays} isDark={isDark} className="scroll-mt-28 md:col-span-2"
              exportDate={formatExLibrisDate(dataExLibris)}
              isSaved={isCardSaved('avvenimenti')}
              onToggleSaved={() => saveCard('avvenimenti', t('eventsCard', lingua), data.avvenimenti[0] ?? '')}>
              <p className="event-archive-date" data-export-ignore>
                <time dateTime={dataExLibris}>{formatDataMultilingua(dataExLibris, lingua)}</time>
              </p>
              <ul className="space-y-4 event-archive-list">
                {data.avvenimenti.map((evento, idx) => {
                  const yearAndDetail = evento.match(/^(\d{3,4}):([\s\S]*)$/);
                  return (
                    <li key={idx} className="event-archive-entry flex gap-4 text-xl font-medium leading-relaxed">
                      <span className="event-archive-bullet text-[#DE6B58] font-bold" aria-hidden="true">•</span>
                      <span className="event-archive-copy">
                        <AnnotatedText target={`avvenimenti.${idx}`} text={evento} date={dataExLibris} annotations={dailyAnnotations}>
                          {yearAndDetail ? (
                            <><strong className="event-archive-year">{yearAndDetail[1]}:</strong><span className="event-archive-detail">{yearAndDetail[2]}</span></>
                          ) : <span className="event-archive-detail">{evento}</span>}
                        </AnnotatedText>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>

            {dailyTrace ? (
              <DailyTraceCard
                key={`${dataExLibris}:traccia`}
                trace={dailyTrace}
                annotations={dailyAnnotations}
                dateIso={dataExLibris}
                lingua={lingua}
                isDark={isDark}
                isSaved={isCardSaved('traccia')}
                onToggleSaved={() => saveCard('traccia', dailyTrace.title, [dailyTrace.type, dailyTrace.source].filter(Boolean).join(' · '), dailyTrace.source)}
              />
            ) : null}
            {/* ── CONSIGLIO MUSICALE ── */}
            <Card
              key={`${dataExLibris}:musica`}
              id="musica"
              title={<span className={`${janeAust.className} home-section-script-title`}>{t('musicCard', lingua)}</span>}
              icon={Music}
              isDark={isDark}
              className="music-feature-card scroll-mt-28 md:col-span-2"
              exportDate={formatExLibrisDate(dataExLibris)}
              isSaved={isCardSaved('musica')}
              onToggleSaved={() => saveCard('musica', data.musica.brano, data.musica.motivo, data.musica.autore)}
            >
              <div className={`music-card-layout ${musicTitleLengthClass}`}>
                <div className="music-media-cell select-none">
                  <div className="music-vinyl-wrapper">
                    <div className="music-vinyl-disc" aria-hidden="true">
                      <div
                        className="music-vinyl-label"
                        style={{ backgroundImage: musicCover ? `url('${musicCover}')` : 'none' }}
                      />
                    </div>
                    <figure className={`music-cover-frame ${isDark ? 'is-dark' : ''}`}>
                      {musicCover ? (
                        <img
                          draggable={false}
                          src={musicCover}
                          alt={`${data.musica.brano} cover`}
                          onError={() => setMusicCover(null)}
                          {...lazyImageProps}
                        />
                      ) : (
                        <div className="music-cover-placeholder" aria-hidden="true">
                          <Music className="h-10 w-10" strokeWidth={1.4} />
                        </div>
                      )}
                    </figure>
                  </div>
                </div>

                <div className="music-copy-cell">
                  {musicHeading}
                  <p className="card-body-copy text-xl font-medium leading-relaxed mb-7">{annotated('musica.motivo', data.musica.motivo)}</p>
                  <div className="music-link-actions">
                    <a
                      href={`https://open.spotify.com/search/${encodeURIComponent(data.musica.chiave_ricerca)}`}
                      target="_blank" rel="noopener noreferrer"
                      className={`editorial-link-button notebook-action notebook-action-secondary ${isDark ? 'is-dark' : ''}`}
                    >
                      <SpotifyIcon className="h-4 w-4 shrink-0" />
                      <span>Spotify</span>
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    </a>
                    <a
                      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(data.musica.chiave_ricerca)}`}
                      target="_blank" rel="noopener noreferrer"
                      className={`editorial-link-button notebook-action notebook-action-secondary ${isDark ? 'is-dark' : ''}`}
                    >
                      <YouTubeIcon className="h-4 w-4 shrink-0" />
                      <span>YouTube</span>
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                    </a>
                  </div>
                </div>

              </div>
            </Card>

            {/* ── IMMAGINE ASTRONOMICA ── */}
            {(apod || apodLoading) && (
              <Card
                key={`${dataExLibris}:apod`}
                id="apod"
                title={<span className={`${janeAust.className} home-section-script-title`}>{t('apodCard', lingua)}</span>}
                icon={Telescope}
                isDark={isDark}
                className="scroll-mt-28 md:col-span-2"
                exportDate={formatExLibrisDate(dataExLibris)}
                isSaved={isCardSaved('apod')}
                onToggleSaved={
                  apod
                    ? () =>
                        saveCard(
                          'apod',
                          lingua === 'IT' ? apod.title_it : apod.title_en,
                          (lingua === 'IT' ? apod.explanation_it : apod.explanation_en).slice(0, 180),
                          apod.copyright
                        )
                    : undefined
                }
              >
                {apodLoading ? (
                  <div className="flex flex-col items-center justify-center py-16 space-y-4">
                    <div className="relative w-12 h-12 flex items-center justify-center">
                      <Telescope className="w-8 h-8 text-[#DE6B58] animate-pulse" strokeWidth={1.5} />
                      <div
                        className="absolute inset-0 border-2 border-dashed border-[#DE6B58]/30 rounded-full"
                        style={{ animation: 'spin 10s linear infinite' }}
                      />
                    </div>
                    <p className={`text-xl font-medium italic ${isDark ? 'text-[#A0A0A0]' : 'text-[#7D7571]'} animate-pulse`}>
                      {{ IT: 'Osservo le stelle...', EN: 'Observing the stars...', FR: 'J’observe les étoiles...', DE: 'Sterne beobachten...', ES: 'Observando las estrellas...', PT: 'Observando as estrelas...' }[lingua] || 'Observing the stars...'}
                    </p>
                  </div>
                ) : (
                  apod && (
                    <div className="apod-card-layout">
                      <div className="apod-media-container select-none">
                        <div className={`apod-postcard ${isDark ? 'is-dark' : ''}`}>
                          {apod.media_type === 'video' ? (
                            <div className="relative w-full aspect-video rounded-md overflow-hidden bg-black/10 border border-black/5 dark:border-white/5">
                              {editorialMedia.apod || apod.thumbnail_url ? (
                                <img
                                  draggable={false}
                                  src={editorialMedia.apod || `/api/image-proxy?url=${encodeURIComponent(apod.thumbnail_url ?? '')}`}
                                  alt={lingua === 'IT' ? apod.title_it : apod.title_en}
                                  className="w-full h-full object-cover filter saturate-[0.94] contrast-[0.98]"
                                  {...lazyImageProps}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-sm text-neutral-400 italic">
                                  {{ IT: 'Anteprima video non disponibile', EN: 'Video preview not available', FR: 'Aperçu vidéo non disponible', DE: 'Videovorschau nicht verfügbar', ES: 'Vista previa de video no disponible', PT: 'Visualização do vídeo não disponível' }[lingua] || 'Video preview not available'}
                                </div>
                              )}
                              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                <span className="w-14 h-14 rounded-full bg-white/90 dark:bg-neutral-900/90 flex items-center justify-center shadow-lg transform group-hover:scale-105 transition-transform duration-300">
                                  <ExternalLink className="w-6 h-6 text-[#DE6B58]" strokeWidth={2} />
                                </span>
                              </div>
                            </div>
                          ) : (
                            editorialMedia.apod || apod.url ? (
                              <img
                                draggable={false}
                                src={editorialMedia.apod || `/api/image-proxy?url=${encodeURIComponent(apod.url)}`}
                                alt={apod.alt || (lingua === 'IT' ? apod.title_it : apod.title_en)}
                                className="apod-image"
                                {...lazyImageProps}
                              />
                            ) : null
                          )}
                          <span className="apod-postcard-source-label">
                            NASA APOD · {lingua === 'IT' ? apod.title_it : apod.title_en} · {getDisplayDate(data, lingua, dataSelezionata)}
                          </span>
                        </div>
                      </div>

                      <div className="apod-copy-cell mt-6 md:mt-0 flex flex-col h-full justify-between">
                        <div>
                          <h4 className="card-primary-title text-3xl font-bold mb-2">
                            {lingua === 'IT' ? apod.title_it : apod.title_en}
                          </h4>
                          {apod.copyright && (
                            <p className="card-byline text-lg font-medium mb-4">
                              {{ IT: 'Crediti:', EN: 'Credit:', FR: 'Crédit :', DE: 'Bildnachweis:', ES: 'Crédito:', PT: 'Créditos:' }[lingua] || 'Credit:'}{' '}
                              <span className="font-bold">{apod.copyright}</span>
                            </p>
                          )}
                          <div className="relative">
                            <p
                              className={`card-body-copy text-xl font-medium leading-relaxed mb-1 whitespace-pre-line transition-all duration-300 ${
                                !isApodExpanded ? 'max-h-[220px] overflow-hidden' : ''
                              }`}
                              style={!isApodExpanded ? {
                                WebkitMaskImage: 'linear-gradient(to bottom, black 120px, transparent 220px)',
                                maskImage: 'linear-gradient(to bottom, black 120px, transparent 220px)'
                              } : undefined}
                            >
                              {lingua === 'IT' ? apod.explanation_it : apod.explanation_en}
                            </p>
                          </div>

                          <button
                            onClick={() => setIsApodExpanded(!isApodExpanded)}
                            className="mt-2 text-lg font-bold text-[#DE6B58] hover:text-[#c55b4a] transition-colors inline-flex items-center gap-1 cursor-pointer focus:outline-none"
                          >
                            <span>
                              {isApodExpanded
                                ? ({ IT: 'Mostra meno', EN: 'Show less', FR: 'Voir moins', DE: 'Weniger anzeigen', ES: 'Mostrar menos', PT: 'Mostrar menos' }[lingua] || 'Show less')
                                : ({ IT: 'Leggi tutto', EN: 'Read more', FR: 'Lire la suite', DE: 'Mehr lesen', ES: 'Leer más', PT: 'Ler mais' }[lingua] || 'Read more')}
                            </span>
                            <ChevronDown className={`w-4 h-4 transition-transform duration-300 ${isApodExpanded ? 'rotate-180' : ''}`} />
                          </button>
                        </div>

                        <div className="apod-link-actions flex gap-4 mt-6" data-export-ignore>
                          <a
                            href={getApodOriginalResolutionUrl(apod)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`editorial-link-button notebook-action notebook-action-secondary ${isDark ? 'is-dark' : ''}`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                            <span>
                              {apod.media_type === 'video'
                                ? (lingua === 'IT' ? 'Guarda il video' : 'Watch video')
                                : (lingua === 'IT' ? 'Vedi risoluzione originale' : 'View original resolution')}
                            </span>
                          </a>
                        </div>
                      </div>
                    </div>
                  )
                )}
              </Card>
            )}

          </div>

          {/* ── FOOTER ── */}
          <footer ref={footerRef} className={`journal-footer ${isDark ? 'is-dark' : ''} ${themeClasses.textMuted}`}>
            <div className="journal-footer-inner" data-reveal-readability>
              <div className={`daily-wax-seal seal-${currentSealColor}`} aria-label={`${t('waxSealAria', lingua)}: ${data.autore_giorno}`}>
                <div className="daily-wax-seal-inner">
                  <span className="seal-initials">{inizialiExLibris}</span>
                  <span className="seal-date">{formatExLibrisDate(dataExLibris)}</span>
                  <span className="seal-edition">
                    {t('edition', lingua)}
                    <br />
                    {`${t('number', lingua)} ${dayOfYear} ${t('of', lingua)} ${totalDays}`}
                  </span>
                </div>
              </div>
              <p className={`journal-footer-title ${masterSignature.className} notebook-wordmark`}>
                {t('dayTitle', lingua)}
              </p>
              <p className="journal-footer-note">
                {t('footerText', lingua)}
                <br />
                {t('madeWithLove', lingua)}
              </p>
              <nav className="journal-footer-socials" aria-label={t('socialLinks', lingua)}>
                <a href="https://x.com/antonello23" target="_blank" rel="noopener noreferrer" className="journal-footer-link notebook-action notebook-action-compact notebook-action-secondary" aria-label="X (Twitter)">
                  <XIcon className="w-4 h-4" />
                  <span>X</span>
                </a>
                <a href="https://www.instagram.com/antonelloan23/" target="_blank" rel="noopener noreferrer" className="journal-footer-link notebook-action notebook-action-compact notebook-action-secondary" aria-label="Instagram">
                  <InstagramIcon className="w-4 h-4" />
                  <span>Instagram</span>
                </a>
                <a href="https://buymeacoffee.com/antonello23" target="_blank" rel="noopener noreferrer" className="journal-footer-link notebook-action notebook-action-compact notebook-action-secondary" aria-label="Buy Me a Coffee">
                  <CoffeeIcon className="w-4 h-4" />
                  <span>{t('support', lingua)}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setGuestbookOpen(true)}
                  className="journal-footer-link notebook-action notebook-action-compact notebook-action-secondary"
                  aria-label={t('leaveAPenny', lingua)}
                >
                  <Mail className="w-4 h-4" />
                  <span>{t('leaveAPenny', lingua)}</span>
                </button>
              </nav>
              <a
                className={`daily-passport-open-button notebook-action notebook-action-primary ${isDark ? 'is-dark' : ''}`}
                href={`/passaporto?data=${encodeURIComponent(dataExLibris)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileDown className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
                <span>{t('createPassport', lingua)}</span>
              </a>
            </div>
          </footer>

        </main>

        {isMounted ? createPortal(
          <div className={garamond.className}>
            <SeasonalBookmark
              dataIso={dataExLibris}
              lingua={lingua}
              isDark={isDark}
              isActive={dailySurfaceMode === 'ticket'}
              seasonalArtworkOverride={seasonalArtwork}
            />
            <DailyPostcard
              key={`${dataExLibris}:${lingua}`}
              dataIso={dataExLibris}
              lingua={lingua}
              authorName={data.autore_giorno}
              authorBirthDate={data.autore_data_nascita}
              authorDeathDate={data.autore_data_decesso}
              authorImageUrl={data.foto_autore_url}
              authorImageCrop={authorImageCrop}
              quote={data.citazione}
              isActive={dailySurfaceMode === 'postcard'}
              seasonalArtworkOverride={seasonalArtwork}
            />
          </div>,
          document.body
        ) : null}

        {archivioPopover}
        {savedCardsDrawer}
        <GuestbookModal
          isOpen={guestbookOpen}
          onClose={() => setGuestbookOpen(false)}
          isDark={isDark}
          lingua={lingua}
        />
        <SocialStoriesModal
          isOpen={socialStoriesOpen}
          onClose={() => setSocialStoriesOpen(false)}
          data={data}
          trace={dailyTrace}
          dataIso={dataExLibris}
          lingua={lingua}
          isDark={isDark}
          musicCover={musicCover}
          sealColor={currentSealColor}
          seasonalArtwork={seasonalArtwork}
          apod={apod}
          saintArtwork={visibleSaintArtwork}
          readingMedia={readingMedia}
          editorialMedia={editorialMedia}
          editorialMediaCrops={editorialMediaCrops}
        />

      </div>
      </ParallaxBackground>
    </>
  );
}

export default function NotebookHome(props: NotebookHomeProps) {
  return (
    <AudioProvider>
      <NotebookHomeContent {...props} />
    </AudioProvider>
  );
}
