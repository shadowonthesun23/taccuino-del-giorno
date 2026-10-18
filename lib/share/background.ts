import { SHARE_PALETTES } from './tokens.ts';
import type { ShareTheme } from './types.ts';

export type SharePaletteId = 'original-light' | 'sea-spray' | 'sage' | 'original-dark' | 'oxblood' | 'neon-navy' | 'dark-teal';
export type ShareTextureId = 'none' | 'texture-01' | 'texture-02' | 'texture-03' | 'texture-04';
export interface SharePalette { paper: string; ink: string; muted: string; rule: string; accent: string }
export const SHARE_BACKGROUNDS = {
  'original-light': { name: 'Beige', theme: 'light', ...SHARE_PALETTES.light },
  'sea-spray': { name: 'Sea Spray', theme: 'light', paper: '#CEDFEA', ink: '#202D38', muted: '#374D60', rule: '#687F93', accent: '#6C302C' },
  sage: { name: 'Sage', theme: 'light', paper: '#D3D9C2', ink: '#252C20', muted: '#37402D', rule: '#697051', accent: '#642E28' },
  'original-dark': { name: 'Dark', theme: 'dark', ...SHARE_PALETTES.dark },
  oxblood: { name: 'Oxblood', theme: 'dark', paper: '#4A0404', ink: '#F8EEDD', muted: '#DEC2AE', rule: '#9B6860', accent: '#F5B298' },
  'neon-navy': { name: 'Neon Navy', theme: 'dark', paper: '#131936', ink: '#F1ECDE', muted: '#C0C6DA', rule: '#687594', accent: '#E9BD8F' },
  'dark-teal': { name: 'Dark Teal', theme: 'dark', paper: '#003844', ink: '#F3EDDA', muted: '#BED4CF', rule: '#628D91', accent: '#EBC296' },
} as const satisfies Record<SharePaletteId, SharePalette & { name: string; theme: ShareTheme }>;

// A closed catalogue: no path, filename or image bytes supplied by the client.
export const SHARE_TEXTURES = {
  none: { source: null, thumbnail: null, number: null },
  'texture-01': { source: 'texture-01', thumbnail: '/images/share-textures/texture-01-thumb.webp', number: 1 },
  'texture-02': { source: 'texture-02', thumbnail: '/images/share-textures/texture-02-thumb.webp', number: 2 },
  'texture-03': { source: 'texture-03', thumbnail: '/images/share-textures/texture-03-thumb.webp', number: 3 },
  'texture-04': { source: 'texture-04', thumbnail: '/images/share-textures/texture-04-thumb.webp', number: 4 },
} as const;
export function defaultSharePalette(theme: ShareTheme): SharePaletteId { return theme === 'dark' ? 'original-dark' : 'original-light'; }
export function isSharePalette(value: unknown): value is SharePaletteId { return typeof value === 'string' && Object.hasOwn(SHARE_BACKGROUNDS, value); }
export function isShareTexture(value: unknown): value is ShareTextureId { return typeof value === 'string' && Object.hasOwn(SHARE_TEXTURES, value); }
export function resolveSharePalette(theme: ShareTheme, palette?: SharePaletteId) {
  return SHARE_BACKGROUNDS[palette && SHARE_BACKGROUNDS[palette].theme === theme ? palette : defaultSharePalette(theme)];
}
