import type { ShareFormat, ShareSafeArea, ShareTheme } from './types.ts';

export const SHARE_FORMATS = {
  post: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
} as const satisfies Record<ShareFormat, { width: number; height: number }>;

export const SHARE_PALETTES = {
  light: {
    paper: '#F4F0E6', ink: '#2A2522', muted: '#756B60',
    rule: '#D7CBB9', accent: '#C44935',
  },
  dark: {
    paper: '#26221E', ink: '#F0E5D4', muted: '#C1B29F',
    rule: '#51473D', accent: '#EC7B65',
  },
} as const satisfies Record<ShareTheme, {
  paper: string; ink: string; muted: string; rule: string; accent: string;
}>;

// Pixel variations around the paper colour; the text is composited above them.
export const SHARE_PAPER = {
  light: { grain: 2.4, fibres: 0.7, mottling: 1.4 },
  dark: { grain: 1.2, fibres: 0.4, mottling: 0.9 },
} as const satisfies Record<ShareTheme, { grain: number; fibres: number; mottling: number }>;

export const SHARE_FONTS = {
  display: 'Share Jane Austen', editorial: 'Share IM Fell', mono: 'Share Mono',
} as const;

export const SHARE_TYPE = {
  eyebrow: 22, title: 82, author: { post: 56, story: 58 },
  body: 46, bodyLineHeight: 1.42,
  metadata: 21, metadataLineHeight: 1.45,
  date: { post: 24, story: 26 },
} as const;

export const SHARE_SPACE = {
  inset: 84, top: 76, bottom: 64,
  headerGap: 34, footerGap: 36, sealSize: 148,
  // Antique serifs can paint beyond their layout box. Keep room inside Story's
  // 72px safe margin, without clipping glyphs or changing Post's reading width.
  storyInkInset: 12,
} as const;

export const SHARE_SAFE_AREAS = {
  post: { top: SHARE_SPACE.top, bottom: SHARE_SPACE.bottom, left: SHARE_SPACE.inset, right: SHARE_SPACE.inset },
  story: { top: 250, bottom: 250, left: 72, right: 72 },
} as const satisfies Record<ShareFormat, ShareSafeArea>;
