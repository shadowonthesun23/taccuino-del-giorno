import type { ShareCardStyle } from './types.ts';

export interface ShareCardStyleConfig {
  classic: boolean;
  material: boolean;
  defaultStyle: ShareCardStyle;
}
export type EditorialShareStyles = Partial<Record<'saint' | 'poem', ShareCardStyleConfig>>;
interface ShareCardStyleSource { artwork?: unknown; shareReveal?: unknown; shareStyles?: ShareCardStyleConfig }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function normalizeShareCardStyleConfig(value: unknown): ShareCardStyleConfig {
  const config = record(value) ? value : {};
  const classic = config.classic === true, material = config.material === true;
  const defaultStyle = config.defaultStyle === 'classic' && classic ? 'classic'
    : config.defaultStyle === 'material' && material ? 'material' : 'base';
  return { classic, material, defaultStyle };
}
export function sanitizeEditorialShareStyles(value: unknown): EditorialShareStyles {
  if (!record(value)) return {};
  return Object.fromEntries((['saint', 'poem'] as const).filter(type => record(value[type]))
    .map(type => [type, normalizeShareCardStyleConfig(value[type])]));
}
/** Read legacy days without rewriting their saved settings. An explicit selection always wins. */
export function getEditorialShareCardStyleConfig(source: ShareCardStyleSource): ShareCardStyleConfig {
  return source.shareStyles ? normalizeShareCardStyleConfig(source.shareStyles)
    : { classic: !!source.artwork, material: !!source.artwork && !!source.shareReveal,
      defaultStyle: source.artwork ? 'classic' : 'base' };
}

export function getAvailableShareCardStyles(source: ShareCardStyleSource): ShareCardStyle[] {
  if (!source.artwork) return ['base'];
  if (source.shareStyles) {
    const config = normalizeShareCardStyleConfig(source.shareStyles);
    return ['base', ...(config.classic ? ['classic' as const] : []), ...(config.material ? ['material' as const] : [])];
  }
  return source.shareReveal ? ['base', 'classic', 'material'] : ['base', 'classic'];
}

export function getDefaultShareCardStyle(source: ShareCardStyleSource): ShareCardStyle {
  const selected = source.shareStyles ? normalizeShareCardStyleConfig(source.shareStyles).defaultStyle
    : source.artwork ? 'classic' : 'base';
  return getAvailableShareCardStyles(source).includes(selected) ? selected : 'base';
}

export function resolveShareCardStyle(source: ShareCardStyleSource, selection: ShareCardStyle): ShareCardStyle {
  return getAvailableShareCardStyles(source).includes(selection) ? selection : getDefaultShareCardStyle(source);
}
