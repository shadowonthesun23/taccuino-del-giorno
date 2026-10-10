import type { Artwork } from './artwork';
import type { SaintArtwork } from './saint-artwork';
import type { AuthorWorksCollection } from './author-works';
import type { AnnotationMode, DailyAnnotationSets } from './annotations';
import type { MusicTrack } from './music-tracks';
import type { AuthorMetadata } from './author-metadata';
import type { EditorialShareReveals } from './share/reveal';

export type LanguageCode = 'IT' | 'EN' | 'FR' | 'DE' | 'ES' | 'PT';
export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type MoonPhaseId = 'new' | 'waxing-crescent' | 'first-quarter' | 'waxing-gibbous' | 'full' | 'waning-gibbous' | 'last-quarter' | 'waning-crescent';

export type OperaGiorno = Artwork;
export type SaintArtworkResult = SaintArtwork & { saintName: string };

export interface DailyTrace {
  enabled?: boolean;
  title: string;
  type?: string;
  dateLabel?: string;
  source?: string;
  description?: string;
  imageUrl?: string;
  linkUrl?: string;
  linkLabel?: string;
  credit?: string;
}

export type DailyTraceProvider = 'gallica' | 'europeana' | 'commons';
export type DailyTraceRelevanceLevel = 'exact-date' | 'event' | 'year' | 'person' | 'theme';
export type DailyTraceEditorialTier = 'A' | 'B' | 'C' | 'D';
export type DailyTraceMatchSignals = {
  exactDayMatch: boolean;
  exactYearMatch: boolean;
  eventPhraseMatch: boolean;
  personMatch: boolean;
  locationOnlyMatch: boolean;
  themeOnlyMatch: boolean;
};
export type DailyTraceScoreBreakdown = {
  tierBase: number;
  exactDate: number;
  event: number;
  year: number;
  person: number;
  location: number;
  documentType: number;
  penalties: number;
  intent: number;
  provider: number;
};

export interface DailyTraceCandidate extends DailyTrace {
  id: string;
  provider: DailyTraceProvider;
  rights?: string;
  relevanceReason?: string;
  relevanceLevel?: DailyTraceRelevanceLevel;
  provenance?: string;
  sourcePageUrl?: string;
  thumbnailUrl?: string;
  previewable?: boolean;
  selectionReason?: string;
  editorialTier?: DailyTraceEditorialTier;
  score?: number;
  scoreBreakdown?: DailyTraceScoreBreakdown;
  matchSignals?: DailyTraceMatchSignals;
}

export type ReadingMediaSource = 'wikimedia' | 'wikipedia' | 'editorial';

export interface ReadingMedia {
  imageUrl: string;
  sourceUrl: string;
  title: string;
  author: string;
  license: string;
  licenseUrl: string;
  source: ReadingMediaSource;
  credit?: string;
}

export interface ReadingMediaResult {
  poesia: ReadingMedia | null;
  bibbia: ReadingMedia | null;
}

export interface ApodData {
  date: string;
  media_type: 'image' | 'video' | string;
  /** Image URL retained for existing UI consumers; never a page URL. */
  url: string;
  hdurl?: string;
  thumbnail_url?: string;
  permalink?: string;
  alt?: string;
  title_en: string;
  explanation_en: string;
  title_it: string;
  explanation_it: string;
  copyright?: string;
}

export interface DatiTaccuino {
  editorial_quote_portrait?: import('./share/quote-portrait').QuotePortraitConfig;
  editorial_share_styles?: import('./share/card-style').EditorialShareStyles;
  editorial_share_reveals?: EditorialShareReveals;
  data?: string;
  data_odierna: string;
  autore_giorno: string;
  breve_descrizione: string;
  tema_guida?: string | null;
  citazione: { testo: string; autore: string; fonte: string };
  avvenimenti: string[];
  parola_giorno: { parola: string; definizione: string; etimologia: string; esempio: string; nota: string };
  santi: { nome: string; ruolo: string; anni: string; biografia: string }[];
  bibbia: { testo: string; fonte: string; nota: string };
  poesia: { testo: string; autore: string; fonte: string; nota: string };
  musica: { brano: string; autore: string; genere: string; motivo: string; chiave_ricerca: string };
  music_tracks?: MusicTrack[] | null;
  keyword_arte_en?: string | null;
  traccia_giorno?: DailyTrace | null;
  annotation_mode?: AnnotationMode;
  annotations?: DailyAnnotationSets;
  opera_giorno?: Artwork | null;
  foto_autore_url?: string | null;
  autore_data_nascita?: string | null;
  autore_data_decesso?: string | null;
  autore_genere?: AuthorMetadata['gender'];
  author_works_collection?: AuthorWorksCollection | null;
}

export interface ArchivioItem {
  data: string;
  autore_giorno: string;
  tema_guida?: string | null;
  foto_autore_url?: string | null;
  authorArchivePosition?: { x: number; y: number; scale: number };
}

export type SavedSectionId = 'citazione' | 'parola' | 'santi' | 'traccia' | 'opera' | 'avvenimenti' | 'poesia' | 'bibbia' | 'musica' | 'apod';

export interface SavedCardItem {
  id: string;
  date: string;
  section: SavedSectionId;
  title: string;
  excerpt: string;
  source?: string;
  savedAt: number;
}
