import type { MuseumCuratorialDetail } from './museum-curatorial-archive.ts';

export type PreviewImageBounds = { left: number; top: number; width: number; height: number };

/** Maximum CSS width for a naturally proportioned preview capped by its height. */
export function getCuratorialPreviewMaxWidth(
  imageWidth: number,
  imageHeight: number,
  maxHeight = 300,
) {
  if (![imageWidth, imageHeight, maxHeight].every(Number.isFinite) || imageWidth <= 0 || imageHeight <= 0 || maxHeight <= 0) return 0;
  return (imageWidth / imageHeight) * maxHeight;
}

/** Convert a pointer position inside the rendered image into normalized focus coordinates. */
export function getNormalizedPreviewPoint(
  clientX: number,
  clientY: number,
  bounds: PreviewImageBounds,
) {
  if (bounds.width <= 0 || bounds.height <= 0) return null;
  return {
    focusX: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
    focusY: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height)),
  };
}

/** Match the Museum's `irisRadii ?? focus` fallback exactly. */
export function getCuratorialPreviewIrisRadii(detail: Pick<MuseumCuratorialDetail, 'focus' | 'irisRadii'>) {
  return detail.irisRadii ?? detail.focus;
}

export function getCuratorialPreviewEllipseSize(radii: { radiusX: number; radiusY: number }) {
  return { width: radii.radiusX * 200, height: radii.radiusY * 200 };
}
