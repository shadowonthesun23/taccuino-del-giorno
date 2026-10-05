export type ShareFormat = 'post' | 'story';
export type ShareTheme = 'light' | 'dark';
export type ShareContentType = 'poem' | 'quote' | 'word' | 'bible' | 'author' | 'saint' | 'event';
export type ShareSeal = 'editorial' | 'day' | 'archive-cream' | 'archive-knockout';

export interface PoemSharePayload {
  type: 'poem';
  label: string;
  title?: string;
  author: string;
  body: string;
  source: string;
  note?: string;
  date: string;
  url: string;
  seal: 'editorial';
}

// Other content types are reserved; only the poem renderer is implemented.
export type SharePayload = PoemSharePayload;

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

export interface PoemSharePage {
  index: number;
  total: number;
  units: ShareMeasuredUnit[];
  contentHeight: number;
}

export interface PoemShareLayout extends ShareRenderOptions {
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
  noteHeadingHeight: number;
  pages: PoemSharePage[];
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
