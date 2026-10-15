export type MuseumFrameId =
  | 'sage-contemplativa'
  | 'ivory-nobile'
  | 'blue-aristocratica'
  | 'terra-pittorica'
  | 'mineral-rarefatta';

type RailCrop = Readonly<{ start: number; end: number; seamBlendSize?: number }>;

export type MuseumFrameAsset = Readonly<{
  imageUrl: string;
  partsBaseUrl: string;
  geometry: Readonly<{
    width: number;
    height: number;
    aperture: Readonly<{ left: number; top: number; right: number; bottom: number }>;
    cornerSize: number;
    blendSize: number;
    rails: Readonly<{ top: RailCrop; right: RailCrop; bottom: RailCrop; left: RailCrop }>;
  }>;
}>;

type MuseumFrameDefinition = Readonly<{ id: string; label: string; active: boolean; asset: MuseumFrameAsset | null }>;
export type ReadyMuseumFrame = MuseumFrameDefinition & Readonly<{ asset: MuseumFrameAsset }>;

/** The approved dimensional reference and explicit fallback until individual assets exist. */
export const GOLD_NEOCLASSICAL_FRAME: ReadyMuseumFrame = {
  id: 'gold-neoclassical',
  label: 'Dorata neoclassica',
  active: true,
  asset: {
    imageUrl: '/images/museum-frame-gold-neoclassical.webp',
    partsBaseUrl: '/images/museum-frame-gold',
    geometry: {
      width: 1254, height: 1254,
      aperture: { left: 96, top: 94, right: 1160, bottom: 1140 },
      cornerSize: 200,
      blendSize: 24,
      rails: {
        top: { start: 304, end: 1038 },
        right: { start: 352, end: 981 },
        bottom: { start: 246, end: 1033 },
        left: { start: 357, end: 961 },
      },
    },
  },
};

/** Previous Sage master and its complete crop recipe remain available for restoration. */
export const ORIGINAL_SAGE_FRAME_ASSET: MuseumFrameAsset = {
  imageUrl: '/images/museum-frame-sage-contemplativa.webp',
  partsBaseUrl: '/images/museum-frame-sage-contemplativa',
  geometry: {
    width: 2048, height: 2048,
    aperture: { left: 155, top: 159, right: 1894, bottom: 1864 },
    cornerSize: 300,
    blendSize: 32,
    rails: {
      top: { start: 671, end: 1611 },
      right: { start: 628, end: 1634 },
      bottom: { start: 513, end: 1468 },
      left: { start: 538, end: 1578 },
    },
  },
};

/** Approved collection; inactive or unavailable definitions retain the gold safety fallback. */
export const MUSEUM_FRAME_PRESETS: Readonly<Record<MuseumFrameId, MuseumFrameDefinition>> = {
  'sage-contemplativa': {
    id: 'sage-contemplativa', label: 'La Contemplativa', active: true,
    asset: {
      imageUrl: '/images/museum-frame-sage-contemplativa-v2.webp',
      partsBaseUrl: '/images/museum-frame-sage-contemplativa-v2',
      geometry: {
        width: 1254, height: 1254,
        aperture: { left: 86, top: 87, right: 1168, bottom: 1167 },
        cornerSize: 200,
        blendSize: 24,
        rails: {
          top: { start: 342, end: 1006 },
          right: { start: 296, end: 1006 },
          bottom: { start: 270, end: 982 },
          left: { start: 296, end: 924 },
        },
      },
    },
  },
  'ivory-nobile': { id: 'ivory-nobile', label: 'La Nobile', active: true, asset: GOLD_NEOCLASSICAL_FRAME.asset },
  'blue-aristocratica': {
    id: 'blue-aristocratica', label: 'L’Aristocratica', active: true,
    asset: {
      imageUrl: '/images/museum-frame-blue-aristocratica.webp',
      partsBaseUrl: '/images/museum-frame-blue-aristocratica-continuous',
      geometry: {
        width: 1254, height: 1254,
        aperture: { left: 70, top: 72, right: 1184, bottom: 1180 },
        cornerSize: 128, blendSize: 20,
        rails: {
          top: { start: 274, end: 1056, seamBlendSize: 140 }, right: { start: 164, end: 956, seamBlendSize: 140 },
          bottom: { start: 274, end: 1060, seamBlendSize: 140 }, left: { start: 234, end: 1028, seamBlendSize: 140 },
        },
      },
    },
  },
  'terra-pittorica': {
    id: 'terra-pittorica', label: 'La Pittorica', active: true,
    asset: {
      imageUrl: '/images/museum-frame-terra-pittorica.webp',
      partsBaseUrl: '/images/museum-frame-terra-pittorica-continuous',
      geometry: {
        width: 1254, height: 1254,
        aperture: { left: 74, top: 74, right: 1180, bottom: 1180 },
        cornerSize: 152, blendSize: 24,
        rails: {
          top: { start: 176, end: 918, seamBlendSize: 148 }, right: { start: 282, end: 988, seamBlendSize: 148 },
          bottom: { start: 200, end: 964, seamBlendSize: 148 }, left: { start: 274, end: 984, seamBlendSize: 148 },
        },
      },
    },
  },
  'mineral-rarefatta': {
    id: 'mineral-rarefatta', label: 'La Rarefatta', active: true,
    asset: {
      imageUrl: '/images/museum-frame-mineral-rarefatta.webp',
      partsBaseUrl: '/images/museum-frame-mineral-rarefatta-continuous',
      geometry: {
        width: 1254, height: 1254,
        aperture: { left: 72, top: 72, right: 1183, bottom: 1181 },
        cornerSize: 128, blendSize: 20,
        rails: {
          top: { start: 208, end: 964, seamBlendSize: 144 }, right: { start: 244, end: 998, seamBlendSize: 144 },
          bottom: { start: 180, end: 1098, seamBlendSize: 144 }, left: { start: 288, end: 1072, seamBlendSize: 144 },
        },
      },
    },
  },
};

export function resolveMuseumFrame(
  frameId: MuseumFrameId,
  presets: Readonly<Record<MuseumFrameId, MuseumFrameDefinition>> = MUSEUM_FRAME_PRESETS,
): ReadyMuseumFrame {
  const frame = presets[frameId];
  return frame.active && frame.asset ? { ...frame, asset: frame.asset } : GOLD_NEOCLASSICAL_FRAME;
}

/** One scale for every crop; only the number of rail tiles changes with the painting. */
export function getMuseumFrameCssVariables(frame: ReadyMuseumFrame): Record<string, string> {
  const { partsBaseUrl, geometry } = frame.asset;
  const { width, height, aperture, cornerSize } = geometry;
  const referenceRail = aperture.left;
  const variables: Record<string, string> = {
    '--museum-frame-corner-ratio': String(cornerSize / referenceRail),
    '--museum-frame-top-ratio': String(aperture.top / referenceRail),
    '--museum-frame-right-ratio': String((width - aperture.right) / referenceRail),
    '--museum-frame-bottom-ratio': String((height - aperture.bottom) / referenceRail),
  };
  for (const part of ['top-left', 'top-right', 'bottom-right', 'bottom-left', 'top', 'right', 'bottom', 'left']) {
    variables[`--museum-frame-image-${part}`] = `url("${partsBaseUrl}/${part}.webp")`;
  }
  return variables;
}
