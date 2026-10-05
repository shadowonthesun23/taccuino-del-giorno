export type ShareFormat = 'post' | 'story';
export type ShareTheme = 'light' | 'dark';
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
  author: string;
  note?: string;
}

export interface BibleSharePayload extends ShareEditorialPayload {
  type: 'bible';
}

export interface QuoteSharePayload {
  type: 'quote';
  dayAuthor: string;
  quoteAuthor: string;
  quoteText: string;
  quoteSource: string;
  shortBio: string;
  date: string;
  url: string;
  seal: 'editorial';
}

export type QuoteShareComposition = 'editorial' | 'signature';
export interface QuoteShareRenderOptions extends ShareRenderOptions {
  composition: QuoteShareComposition;
}

// Other content types are reserved; only these three documents are implemented.
export type SharePayload = PoemSharePayload | BibleSharePayload | QuoteSharePayload;

export interface ShareRenderOptions {
  format: ShareFormat;
  theme: ShareTheme;
}

/** Insets for important editorial content; the paper still fills the whole image. */
export interface ShareSafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ShareTextUnit {
  id: string;
  kind: 'verse' | 'note';
  stanza: number;
  text: string;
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

export interface PoemShareLayout extends ShareDocumentLayout<PoemSharePage> {
  noteHeadingHeight: number;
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
  continued: boolean;
  breakAfter: 'paragraph' | 'sentence' | 'word';
}

export interface QuoteSharePage extends SharePageBase {
  blocks: QuoteShareBlock[];
  quoteHeight: number;
  quoteCapacity: number;
  creditsHeight: number;
  showBio: boolean;
}

export interface QuoteShareLayout extends ShareDocumentLayout<QuoteSharePage> {
  composition: QuoteShareComposition;
  quoteWidth: number;
  firstPageCapacity: number;
  continuationCapacity: number;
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
