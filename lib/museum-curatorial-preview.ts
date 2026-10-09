import type { MuseumCuratorialDetail } from './museum-curatorial-archive.ts';
import { getMuseumGuidedObservationPose, type MuseumObservationFocus } from './museum-guided-camera.ts';

export type PreviewImageBounds = { left: number; top: number; width: number; height: number };
export type PreviewPoint = { focusX: number; focusY: number };
export type PreviewHandle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';
export type PreviewEdit = { kind: 'draw' } | { kind: 'move' } | { kind: 'resize'; handle: PreviewHandle };
export type PreviewGeometry = Pick<MuseumCuratorialDetail, 'focus' | 'irisRadii'>;

const MIN_RADIUS = 0.001;
const COINCIDENT_RADIUS_EPSILON = 1e-6;
const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value));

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

/** The Museum shares the focus center with the iris; only compare their effective radii. */
export function areCuratorialPreviewEllipsesCoincident(detail: PreviewGeometry) {
  const iris = getCuratorialPreviewIrisRadii(detail);
  return Math.abs(detail.focus.radiusX - iris.radiusX) <= COINCIDENT_RADIUS_EPSILON
    && Math.abs(detail.focus.radiusY - iris.radiusY) <= COINCIDENT_RADIUS_EPSILON;
}

/** Work in normalized image coordinates; the opposite edge stays fixed when a handle moves. */
export function editCuratorialPreviewEllipse(
  ellipse: MuseumObservationFocus,
  edit: PreviewEdit,
  start: PreviewPoint,
  current: PreviewPoint,
): MuseumObservationFocus {
  const x = clamp(current.focusX, 0, 1);
  const y = clamp(current.focusY, 0, 1);
  if (edit.kind === 'draw') {
    const left = Math.min(start.focusX, x);
    const right = Math.max(start.focusX, x);
    const top = Math.min(start.focusY, y);
    const bottom = Math.max(start.focusY, y);
    return {
      focusX: clamp((left + right) / 2, MIN_RADIUS, 1 - MIN_RADIUS),
      focusY: clamp((top + bottom) / 2, MIN_RADIUS, 1 - MIN_RADIUS),
      radiusX: Math.max(MIN_RADIUS, (right - left) / 2),
      radiusY: Math.max(MIN_RADIUS, (bottom - top) / 2),
    };
  }
  if (edit.kind === 'move') {
    return {
      ...ellipse,
      focusX: clamp(ellipse.focusX + x - start.focusX, ellipse.radiusX, 1 - ellipse.radiusX),
      focusY: clamp(ellipse.focusY + y - start.focusY, ellipse.radiusY, 1 - ellipse.radiusY),
    };
  }

  const { handle } = edit;
  let left = ellipse.focusX - ellipse.radiusX;
  let right = ellipse.focusX + ellipse.radiusX;
  let top = ellipse.focusY - ellipse.radiusY;
  let bottom = ellipse.focusY + ellipse.radiusY;
  const dx = x - start.focusX;
  const dy = y - start.focusY;
  if (handle.includes('w')) left = clamp(left + dx, 0, right - MIN_RADIUS * 2);
  if (handle.includes('e')) right = clamp(right + dx, left + MIN_RADIUS * 2, 1);
  if (handle.includes('n')) top = clamp(top + dy, 0, bottom - MIN_RADIUS * 2);
  if (handle.includes('s')) bottom = clamp(bottom + dy, top + MIN_RADIUS * 2, 1);
  const changesX = handle.includes('w') || handle.includes('e');
  const changesY = handle.includes('n') || handle.includes('s');
  return {
    focusX: changesX ? (left + right) / 2 : ellipse.focusX,
    focusY: changesY ? (top + bottom) / 2 : ellipse.focusY,
    radiusX: changesX ? (right - left) / 2 : ellipse.radiusX,
    radiusY: changesY ? (bottom - top) / 2 : ellipse.radiusY,
  };
}

/** A graphic edit keeps the camera's existing margin around the iris where space permits. */
export function geometryForCuratorialIrisEdit(detail: PreviewGeometry, ellipse: MuseumObservationFocus): PreviewGeometry {
  const previousIris = getCuratorialPreviewIrisRadii(detail);
  const availableX = Math.max(ellipse.radiusX, Math.min(0.5, ellipse.focusX, 1 - ellipse.focusX));
  const availableY = Math.max(ellipse.radiusY, Math.min(0.5, ellipse.focusY, 1 - ellipse.focusY));
  return {
    irisRadii: { radiusX: ellipse.radiusX, radiusY: ellipse.radiusY },
    focus: {
      focusX: ellipse.focusX,
      focusY: ellipse.focusY,
      radiusX: clamp(ellipse.radiusX * detail.focus.radiusX / previousIris.radiusX, ellipse.radiusX, availableX),
      radiusY: clamp(ellipse.radiusY * detail.focus.radiusY / previousIris.radiusY, ellipse.radiusY, availableY),
    },
  };
}

/** A 1440×900 room study uses the Museum's actual guided-camera calculation. */
export function getCuratorialMuseumPreviewComposition(imageWidth: number, imageHeight: number, focus: MuseumObservationFocus) {
  if (!getCuratorialPreviewMaxWidth(imageWidth, imageHeight)) return null;
  const width = 1440;
  const height = 900;
  const ratio = imageWidth / imageHeight;
  const rail = Math.min(36, Math.max(20, width * 0.026));
  const artworkHeight = Math.min(height * 0.82 - 230, (width * 0.68 - rail * 2) / ratio);
  const artworkWidth = artworkHeight * ratio;
  const image = {
    x: (width - artworkWidth) / 2,
    y: height * 0.41 + 19 - artworkHeight / 2,
    width: artworkWidth,
    height: artworkHeight,
  };
  const panel = { x: 1072, y: 220, width: 368, height: 460 };
  const pose = getMuseumGuidedObservationPose({ width, height, image, focus, panel });
  return pose ? { width, height, image, panel, pose } : null;
}
