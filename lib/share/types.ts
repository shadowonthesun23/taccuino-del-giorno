import type { ShareRevealConfig, ShareRevealSelection } from './reveal.ts';
import type { SharePaletteId, ShareTextureId } from './background.ts';
import type { ShareCardStyleConfig } from './card-style.ts';
import type { QuotePortraitConfig, QuotePortraitPosition, QuoteShareVariant } from './quote-portrait.ts';

export type ShareFormat = 'post' | 'story';
export type ShareImageFormat = 'jpeg' | 'png';
export type ShareTheme = 'light' | 'dark';
export type ShareCardStyle = 'base' | 'classic' | 'material';
export type ShareContentType = 'poem' | 'quote' | 'word' | 'bible' | 'author' | 'saint' | 'event';
export type ShareSeal = 'editorial' | 'day' | 'archive-cream' | 'archive-knockout';

export interface ShareEditorialPayload {
  label: string;
  title?: string;
  body: string;
  source: string;
  date: string;
  url: string;
  seal: 'editorial';
}

export interface PoemSharePayload extends ShareEditorialPayload {
  type: 'poem';
  /** Personal Social text uses the shared export template without editorial lookup data. */
  personal?: true;
  hideHeading?: true;
  hideHeadingAuthor?: true;
  hideFooterDate?: true;
  personalEyebrow?: { text: string; font: 'display' | 'editorial' | 'mono'; fontSize: number; hidden?: true };
  personalSignature?: { type: 'text'; text: string } | { type: 'image'; imageDataUrl: string };
  author: string;
  note?: string;
  artwork?: ShareArtwork;
  shareReveal?: ShareRevealConfig;
  shareStyles?: ShareCardStyleConfig;
}

export interface BibleSharePayload extends ShareEditorialPayload {
  type: 'bible';
}

export interface QuoteSharePayload {
  type: 'quote';
  /** Author image already resolved by the daily editorial-media hierarchy. */
  portraitImageUrl?: string;
  portraitConfig?: QuotePortraitConfig;
  dayAuthor: string;
  quoteAuthor: string;
  quoteText: string;
  quoteSource: string;
  shortBio: string;
  date: string;
  url: string;
  seal: 'editorial';
}

export interface WordSharePayload {
  type: 'word';
  lemma: string;
  definition: string;
  etymology?: string;
  example?: string;
  date: string;
  url: string;
  seal: 'day' | 'editorial';
}

export interface SaintShareEntry {
  name: string;
  role: string;
  years: string;
  biography: string;
}

export interface ShareArtwork {
  imageUrl: string;
  credit: string;
  crop: { x: number; y: number; zoom: number };
}
export type SaintShareArtwork = ShareArtwork;

export interface SaintSharePayload {
  type: 'saint';
  saints: SaintShareEntry[];
  artwork?: SaintShareArtwork;
  shareReveal?: ShareRevealConfig;
  shareStyles?: ShareCardStyleConfig;
  date: string;
  url: string;
  seal: 'editorial';
}

export type QuoteShareComposition = 'editorial' | 'signature';
export interface QuoteShareRenderOptions extends ShareRenderOptions {
  composition: QuoteShareComposition;
  quoteVariant?: QuoteShareVariant;
  portraitPosition?: QuotePortraitPosition;
}

// Other content types remain reserved.
export type SharePayload = PoemSharePayload | BibleSharePayload | QuoteSharePayload | WordSharePayload | SaintSharePayload;

export interface ShareRenderOptions {
  palette?: SharePaletteId;
  texture?: ShareTextureId;
  format: ShareFormat;
  theme: ShareTheme;
  imageFormat?: ShareImageFormat;
  /** User-selected body size for a personal text export. */
  bodyFontSize?: number;
}

export interface ShareCardRenderOptions extends ShareRenderOptions {
  /** Absent for the existing Editor preview, which retains the approved reveal. */
  cardStyle?: ShareCardStyle;
}
export type SaintShareRenderOptions = ShareCardRenderOptions;
export type PoemShareRenderOptions = ShareCardRenderOptions;

/** Insets for important editorial content; the paper still fills the whole image. */
export interface ShareSafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ShareTextUnit {
  id: string;
  kind: 'verse' | 'note' | 'signature';
  stanza: number;
  text: string;
  imageDataUrl?: string;
  /** Exact original characters, including the original newline sequence. */
  raw: string;
}

export interface ShareMeasuredUnit extends ShareTextUnit {
  height: number;
}

export interface SharePageBase {
  index: number;
  total: number;
  contentHeight: number;
}

export interface PoemSharePage extends SharePageBase {
  units: ShareMeasuredUnit[];
}

export interface ShareLayoutFrame extends ShareRenderOptions {
  width: number;
  height: number;
  safeArea: ShareSafeArea;
  inset: number;
  contentWidth: number;
  headerHeight: number;
  footerHeight: number;
  bodyTop: number;
  footerTop: number;
  bodyCapacity: number;
}

export interface ShareDocumentLayout<Page extends SharePageBase> extends ShareLayoutFrame {
  pages: Page[];
}

export interface PoemShareTypography { titleSize: number; authorSize: number; bodySize: number }

export interface PoemShareLayout extends ShareDocumentLayout<PoemSharePage> {
  noteHeadingHeight: number;
  bodyFontSize?: number;
  /** Compact continuation header, with the same reading column and template footer. */
  continuationFrame?: ShareLayoutFrame;
  /** First-page typography and the illustrated background shared by all pages. */
  firstPage?: {
    frame: ShareLayoutFrame;
    textWidth: number;
    typography: PoemShareTypography;
    artwork: { dataUrl: string; width: number; height: number };
    verticalFull: boolean;
  };
}

export interface BibleParagraph {
  id: string;
  paragraph: number;
  text: string;
  ending: string;
  raw: string;
}

export interface BibleShareBlock {
  id: string;
  paragraph: number;
  text: string;
  raw: string;
  height: number;
  continued: boolean;
  breakAfter: 'paragraph' | 'sentence' | 'word';
}

export interface BibleSharePage extends SharePageBase {
  blocks: BibleShareBlock[];
}

export type BibleShareLayout = ShareDocumentLayout<BibleSharePage>;

export interface QuoteParagraph {
  id: string;
  paragraph: number;
  text: string;
  ending: string;
  raw: string;
}

export interface QuoteShareBlock {
  id: string;
  paragraph: number;
  text: string;
  raw: string;
  height: number;
}

export interface QuoteSharePage extends SharePageBase {
  kind?: 'portrait';
  blocks: QuoteShareBlock[];
  quoteHeight: number;
  quoteCapacity: number;
  creditsHeight: number;
}

export interface QuoteShareTypography {
  sourceFontSize: number;
  bioFontSize: number;
  quoteFontSize: number;
  quoteLineHeight: number;
  /** Tracking in em, converted to pixels at the resolved font size for Satori. */
  quoteLetterSpacing: number;
}

export interface QuoteShareLayout extends ShareDocumentLayout<QuoteSharePage>, QuoteShareTypography {
  composition: QuoteShareComposition;
  quoteWidth: number;
}

export type WordShareSection = 'definition' | 'etymology' | 'example';

export interface WordShareBlock {
  id: string;
  section: WordShareSection;
  paragraph: number;
  text: string;
  /** Exact source characters, including whitespace and paragraph separators. */
  raw: string;
  height: number;
  showLabel: boolean;
  continued: boolean;
  breakAfter: 'paragraph' | 'sentence' | 'word';
}

export interface WordSharePage extends SharePageBase {
  blocks: WordShareBlock[];
}

export type WordShareLayout = ShareDocumentLayout<WordSharePage>;

export interface SaintShareBlock {
  id: string;
  saint: number;
  text: string;
  raw: string;
  showHeading: boolean;
  height: number;
}

export interface SaintSharePage extends SharePageBase {
  blocks: SaintShareBlock[];
  textWidth: number;
  textCapacity: number;
  showArtwork: boolean;
}

export interface SaintShareTypography {
  biographySize: number;
  biographyLineHeight: number;
  headerInnerGap: number;
  fragmentGap: number;
  sectionGap: number;
  roleSize: number;
  secondaryRoleSize: number;
  creditGap: number;
}

export interface SaintShareLayout extends ShareDocumentLayout<SaintSharePage> {
  biographySize: number;
  typography: SaintShareTypography;
  title: SaintShareTitle;
  reveal?: ShareRevealSelection;
  artwork?: { dataUrl: string; top: number; width: number; height: number };
}

export interface SaintShareTitle {
  width: number;
  size: number;
  lineHeight: number;
  letterSpacing: number;
  lines: 1 | 2 | 3;
  text?: string;
  height: number;
  top: number;
  overArtwork: boolean;
}

export interface ShareLayoutBox {
  name: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export class ShareLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ShareLayoutError';
  }
}
