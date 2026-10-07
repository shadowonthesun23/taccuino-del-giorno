import type { ShareCardStyle } from './types.ts';

/** Capabilities, not the user's selection or persisted editorial settings. */
interface ShareCardStyleSource { artwork?: unknown; shareReveal?: unknown }

export function getAvailableShareCardStyles(source: ShareCardStyleSource): ShareCardStyle[] {
  if (!source.artwork) return ['base'];
  return source.shareReveal ? ['base', 'classic', 'material'] : ['base', 'classic'];
}

export function getDefaultShareCardStyle(source: ShareCardStyleSource): ShareCardStyle {
  return source.artwork ? 'classic' : 'base';
}

export function resolveShareCardStyle(source: ShareCardStyleSource, selection: ShareCardStyle): ShareCardStyle {
  return getAvailableShareCardStyles(source).includes(selection) ? selection : getDefaultShareCardStyle(source);
}
