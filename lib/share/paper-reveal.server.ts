import sharp from 'sharp';
import { createPaperPixels } from './paper.server.ts';
import { resolveShareReveal, type ShareRevealConfig, type ShareTearVariant } from './reveal.ts';
import type { ShareTheme } from './types.ts';

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export interface PaperRevealVeil {
  readingRight: number;
  /** Optional horizontal scale for a different reading geometry; fibres keep export-pixel thickness. */
  profileWidth?: number;
  /** Consumers with a dedicated photo column can frame that window instead of the whole canvas. */
  imageArea?: { left: number; top: number; width: number; height: number };
  /** Scale the lower return to the opening, independently of the canvas width. */
  returnWidth?: number;
  footerTop: number;
  top?: number;
  date?: string;
  reveal?: ShareRevealConfig;
  title?: { left: number; top: number; width: number; height: number };
}

type PaperProfilePoint = readonly [number, number];
// Macro silhouettes first; the dated fibre/damage below remains secondary.
const TORN_PAPER_PROFILES: Record<ShareTearVariant, readonly PaperProfilePoint[]> = {
  'soft-curve': [[0, 0.055], [0.19, 0.075], [0.43, 0.050], [0.65, 0.083], [0.82, 0.058], [1, 0.080]],
  'deep-curve': [[0, 0.110], [0.28, 0.135], [0.52, 0.083], [0.72, 0.018], [0.90, 0.090], [1, 0.130]],
  'narrow-reveal': [[0, 0.205], [0.28, 0.217], [0.61, 0.207], [0.83, 0.225], [1, 0.218]],
  'wide-reveal': [[0, 0.037], [0.18, 0.025], [0.40, 0.017], [0.62, 0.023], [0.82, 0.018], [1, 0.030]],
  'vertical-full': [[0, 0.018], [0.24, 0.023], [0.48, 0.021], [0.71, 0.028], [1, 0.025]],
};
// Each opening has its own length and acceleration into the protected footer.
const TORN_PAPER_RETURNS = {
  'soft-curve': { span: 0.22, power: 1 },
  'deep-curve': { span: 0.11, power: 0.68 },
  'narrow-reveal': { span: 0.055, power: 0.85 },
  'wide-reveal': { span: 0.36, power: 2.2 },
} as const;

function tornPaperHash(index: number, seed: number) {
  let hash = Math.imul(index ^ seed, 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0xffffffff;
}

/** Fixed-seed value noise with jittered knot positions: unequal vertical spans. */
function tornPaperNoise(y: number, span: number, seed: number) {
  const knot = (index: number) => (index + (tornPaperHash(index, seed ^ 0x68bc21eb) - 0.5) * 0.6) * span;
  let index = Math.floor(y / span);
  if (y < knot(index)) index--;
  else if (y >= knot(index + 1)) index++;
  const blend = smoothstep((y - knot(index)) / (knot(index + 1) - knot(index)));
  return (tornPaperHash(index, seed) * (1 - blend) + tornPaperHash(index + 1, seed) * blend) * 2 - 1;
}

function paperProfile(phase: number, points: readonly PaperProfilePoint[]) {
  for (let index = 1; index < points.length; index++) {
    const [end, value] = points[index], [start, previous] = points[index - 1];
    if (phase <= end) return previous + (value - previous) * smoothstep((phase - start) / (end - start));
  }
  return points[points.length - 1][1];
}

function paperTearReturnStart(width: number, height: number, veil: PaperRevealVeil, variant: Exclude<ShareTearVariant, 'vertical-full'>) {
  return Math.max(veil.top ?? 0, Math.min(height, veil.footerTop) - (veil.returnWidth ?? width) * TORN_PAPER_RETURNS[variant].span);
}

function paperTearPhase(y: number, width: number, height: number, veil: PaperRevealVeil, variant: ShareTearVariant) {
  if (variant === 'vertical-full') return Math.max(0, Math.min(1, y / height));
  const top = veil.top ?? 0;
  return Math.max(0, Math.min(1, (y - top) / Math.max(1, paperTearReturnStart(width, height, veil, variant) - top)));
}

function paperTearReturn(edge: number, y: number, width: number, height: number, veil: PaperRevealVeil, variant: ShareTearVariant) {
  if (variant === 'vertical-full') return edge;
  const start = paperTearReturnStart(width, height, veil, variant);
  const progress = Math.max(0, Math.min(1, (y - start) / Math.max(1, Math.min(height, veil.footerTop) - start)));
  const footer = smoothstep(progress ** TORN_PAPER_RETURNS[variant].power);
  return edge + (Math.max(width + 16 * width / 1080 + 2, veil.readingRight + 2) - edge) * footer;
}

/** The base silhouette, without teeth, pulp or shadow, for geometry diagnostics. */
export function paperTearMacroBoundary(y: number, width: number, height: number, veil: PaperRevealVeil) {
  const { variant } = resolveShareReveal(veil.date, veil.reveal);
  const macro = (veil.profileWidth ?? width) * paperProfile(paperTearPhase(y, width, height, veil, variant), TORN_PAPER_PROFILES[variant]);
  const edge = veil.readingRight + Math.max(2 + 14 * width / 1080, macro);
  return paperTearReturn(edge, y, width, height, veil, variant);
}

/** Deterministic hand-torn boundary, always outside the reading column.
 * Curves exit before the footer; vertical-full continues past it with no broad alpha fade. */
export function paperTearBoundary(y: number, width: number, height: number, veil: PaperRevealVeil) {
  const { variant, seed } = resolveShareReveal(veil.date, veil.reveal);
  const full = variant === 'vertical-full';
  const phase = paperTearPhase(y, width, height, veil, variant);
  const scale = width / 1080, paperY = y / scale;
  // Damage varies slowly; some stretches are almost smooth, others more frayed.
  const damage = 0.35 + 0.65 * (tornPaperNoise(paperY, 143, 0x59a17 ^ seed) + 1) / 2;
  const macro = (veil.profileWidth ?? width) * paperProfile(phase, TORN_PAPER_PROFILES[variant]);
  const medium = damage * (7 * tornPaperNoise(paperY, 37, 0x13e47 ^ seed) + 4 * tornPaperNoise(paperY, 83, 0x7b251 ^ seed));
  const microActivity = 0.2 + 0.8 * smoothstep((tornPaperNoise(paperY, 67, 0x31d89 ^ seed) + 0.25) / 1.25);
  const micro = damage * microActivity * (3.3 * tornPaperNoise(paperY, 2.6, 0x6a913 ^ seed) + 1.7 * tornPaperNoise(paperY, 6.7, 0x942f1 ^ seed));
  const edge = veil.readingRight + Math.max(2 + 14 * scale, macro + (medium * (full ? 0.45 : 1) + micro * (full ? 0.65 : 1)) * scale);
  return paperTearReturn(edge, y, width, height, veil, variant);
}

function paperTearLipThickness(y: number, width: number, seed = 0) {
  const scale = width / 1080, paperY = y / scale;
  const body = 18 + 16 * (0.64 * (tornPaperNoise(paperY, 23, 0x728b3) + 1) / 2
    + 0.36 * (tornPaperNoise(paperY, 71, 0xc3791) + 1) / 2);
  const fray = 0.8 * tornPaperNoise(paperY, 3.3, 0x518e7 ^ seed);
  // Keep worn stretches thin, but visible after the export is reduced to a 360px preview.
  const worn = smoothstep((tornPaperNoise(paperY, 97, 0x5a631) - 0.18) / 0.28);
  return (10 + (Math.max(10, Math.min(34, body + fray)) - 10) * (1 - worn)) * scale;
}

/** A second correlated profile exposes the paper's underside on the photo side. */
export function paperTearLipBoundary(y: number, width: number, height: number, veil: PaperRevealVeil) {
  return paperTearBoundary(y, width, height, veil) + paperTearLipThickness(y, width, resolveShareReveal(veil.date, veil.reveal).seed);
}

function paperCoverage(x: number, y: number, boundary: number, veil: PaperRevealVeil, materialOpacity = 1 - smoothstep((x - boundary + 0.75) / 1.5)) {
  // Only 1.5 raster pixels soften the actual material edge.
  let opacity = materialOpacity;
  if (opacity < 1 && veil.title && veil.title.width > 0) {
    const title = veil.title;
    const dy = (y - title.top - title.height / 2) / Math.max(1, title.height * 0.8);
    if (Math.abs(dy) < 1) {
      const dx = (x - title.left - title.width / 2) / Math.max(1, title.width * 0.75);
      // A compact, soft ellipse keeps the measured title's contrast aid local.
      // It never becomes a wash along the rest of the torn edge.
      const halo = 0.28 * (1 - smoothstep(dx * dx + dy * dy));
      opacity += (1 - opacity) * halo;
    }
  }
  return opacity;
}

/** Main sheet coverage and title halo; the raster adds a separate fibrous underside. */
export function paperRevealOpacity(x: number, y: number, width: number, height: number, veil: PaperRevealVeil) {
  return paperCoverage(x, y, paperTearBoundary(y, width, height, veil), veil);
}

/** An unchanged photo beneath opaque paper, warm pulp and a slight contact shadow.
 * Geometry and material are shared; consumers provide only their measured reading/title/footer bounds. */
export async function paintPaperReveal(background: Buffer, width: number, height: number, theme: ShareTheme, veil: PaperRevealVeil) {
  const paper = createPaperPixels(width, height, theme);
  const overlay = Buffer.alloc(width * height * 4);
  const scale = width / 1080;
  const { seed } = resolveShareReveal(veil.date, veil.reveal);
  // The exposed pulp is a separate warm material, identical in both themes.
  const lipBase = [250, 246, 238]; // #FAF6EE
  const lipImperfection = [241, 232, 218]; // #F1E8DA
  const microFibre = [255, 253, 248]; // #FFFDF8
  const shadowColour = theme === 'light' ? [42, 33, 25] : [16, 14, 12];
  const boundaries = Float64Array.from({ length: height }, (_, y) => paperTearBoundary(y + 0.5, width, height, veil));
  const lipBoundaries = boundaries.map((boundary, y) => boundary + paperTearLipThickness(y + 0.5, width, seed));
  const neighbour = Math.max(2, Math.round(12 * scale));
  for (let y = 0; y < height; y++) {
    const boundary = boundaries[y], lipBoundary = lipBoundaries[y], paperY = (y + 0.5) / scale;
    const lipMottle = (tornPaperNoise(paperY, 41, 0xe7a31 ^ seed) + 1) / 2;
    const bend = (lipBoundaries[Math.max(0, y - neighbour)] + lipBoundaries[Math.min(height - 1, y + neighbour)]) / 2 - lipBoundary;
    const recess = Math.max(0, Math.min(1, bend / (5 * scale)));
    const protrusion = Math.max(0, Math.min(1, -bend / (5 * scale)));
    const shadowDetail = seed ? tornPaperNoise(paperY, 43, 0xba927 ^ seed) : 0;
    const shadowStrength = Math.max(theme === 'light' ? 0.14 : 0.09, Math.min(theme === 'light' ? 0.20 : 0.14,
      (theme === 'light' ? 0.16 : 0.11) + (theme === 'light' ? 0.035 : 0.025) * recess
      - (theme === 'light' ? 0.015 : 0.01) * protrusion + shadowDetail * (theme === 'light' ? 0.005 : 0.003)));
    const shadowOffset = Math.max(5, Math.min(8, 6.2 + 1.5 * recess - 0.8 * protrusion + 0.3 * shadowDetail)) * scale;
    const shadowSpread = Math.max(10, Math.min(16, 12 + 4 * recess - 2 * protrusion + 0.5 * shadowDetail)) * scale;

    // Sparse, jittered roots make short tapered material fibres, not a dashed line.
    const strandCell = Math.floor(paperY / 23);
    const strandY = strandCell * 23 + 4 + 15 * tornPaperHash(strandCell, 0xa7321 ^ seed);
    const hasStrand = tornPaperHash(strandCell, 0x15d73 ^ seed) < 0.24
      && tornPaperNoise(strandY, 120, 0x794e3 ^ seed) > -0.15 && Math.abs(paperY - strandY) < 4;
    const strandRoot = hasStrand ? paperTearLipBoundary(strandY * scale, width, height, veil) : 0;
    const strandLength = (4 + 8 * tornPaperHash(strandCell, 0xc71b9 ^ seed) ** 2) * scale;
    const strandThickness = (1 + 2 * tornPaperHash(strandCell, 0x284f1 ^ seed)) * scale;
    const strandSlope = (tornPaperHash(strandCell, 0xf7315 ^ seed) - 0.5) * 0.36;

    // A few tiny pinholes interrupt the cross-section without touching the reading column.
    const gapCell = Math.floor(paperY / 19);
    const gapY = gapCell * 19 + 4 + 11 * tornPaperHash(gapCell, 0x472d9 ^ seed);
    const hasGap = tornPaperHash(gapCell, 0x9a251 ^ seed) < 0.28 && Math.abs(paperY - gapY) < 1.4;
    const gapX = hasGap ? paperTearLipBoundary(gapY * scale, width, height, veil)
      - (1.5 + tornPaperHash(gapCell, 0x58e31 ^ seed)) * scale : 0;
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x, index = pixel * 4;
      const distance = x + 0.5 - boundary;
      const lipDistance = x + 0.5 - lipBoundary;
      const main = 1 - smoothstep((distance + 0.75) / 1.5);
      let underside = 1 - smoothstep((lipDistance + 0.75) / 1.5), strand = 0;
      if (hasGap && x + 0.5 > veil.readingRight + 1 && Math.abs(x + 0.5 - gapX) < 1.5 * scale) {
        const dx = (x + 0.5 - gapX) / ((0.65 + 0.7 * tornPaperHash(gapCell, 0xb4a73 ^ seed)) * scale);
        const dy = (paperY - gapY) / (0.65 + 0.6 * tornPaperHash(gapCell, 0x24d81 ^ seed));
        underside *= smoothstep((dx * dx + dy * dy - 0.16) / 0.84);
      }
      const along = x + 0.5 - strandRoot;
      if (hasStrand && along >= -0.5 * scale && along <= strandLength + 0.5 && lipDistance <= 13 * scale) {
        const thickness = strandThickness * (1 - 0.7 * smoothstep(along / strandLength));
        const kink = 0.65 * scale * (tornPaperNoise(along / scale, 3.7, strandCell ^ 0x6d371 ^ seed)
          - tornPaperNoise(0, 3.7, strandCell ^ 0x6d371 ^ seed));
        const dy = Math.abs(y + 0.5 - strandY * scale - along * strandSlope - kink);
        strand = (1 - smoothstep((dy - thickness / 2 + 0.5) / 1))
          * (1 - smoothstep((along - strandLength + 0.5) / 1))
          * (1 - smoothstep((lipDistance - 12 * scale) / Math.max(0.75, scale)))
          * (0.55 + 0.3 * tornPaperHash(Math.floor(along / scale) ^ strandCell, 0x981a7 ^ seed));
        underside = Math.max(underside, strand);
      }
      const lip = underside * (1 - main);
      const material = main + lip;
      const opacity = paperCoverage(x + 0.5, y + 0.5, boundary, veil, material);
      const grain = lip > 0 ? tornPaperHash(Math.floor(x / scale) ^ Math.imul(Math.floor(paperY), 374761393), 0x628d1 ^ seed) : 0;
      const fibre = 0.3 + 0.5 * grain;
      const imperfection = 0.08 * lipMottle + 0.2 * smoothstep((0.1 - grain) / 0.1);
      const shadow = lipDistance > 0 ? shadowStrength * (1 - smoothstep((lipDistance - shadowOffset + shadowSpread / 2) / shadowSpread)) : 0;
      const alpha = opacity + shadow * (1 - opacity);
      for (let channel = 0; channel < 3; channel++) {
        const paperColour = paper[pixel * 3 + channel];
        const pulp = lipBase[channel] + (microFibre[channel] - lipBase[channel]) * fibre;
        const surface = pulp + (lipImperfection[channel] - pulp) * imperfection;
        const lipColour = Math.max(0, Math.min(255, surface + (microFibre[channel] - surface) * Math.min(1, strand * 2)));
        // Main paper over underside over shadow over photo. The retained halo uses main paper.
        const colour = paperColour * (main + opacity - material) + lipColour * lip;
        overlay[index + channel] = alpha ? Math.round((colour + shadowColour[channel] * shadow * (1 - opacity)) / alpha) : 0;
      }
      overlay[index + 3] = Math.round(255 * alpha);
    }
  }
  const png = await sharp(background).composite([{ input: overlay, raw: { width, height, channels: 4 } }]).png().toBuffer();
  return png;
}
