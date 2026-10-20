import { clampMuseumCamera, type MuseumCameraPose } from './museum-camera.ts';

export interface MuseumObservationRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Optional local development trace; never used to relax geometry checks. */
export type MuseumObservationDiagnostic = (reason: string, measurements?: unknown) => void;

/** Coordinates and ellipse radii belong to the original, uncropped image. */
export interface MuseumObservationFocus {
  focusX: number;
  focusY: number;
  radiusX: number;
  radiusY: number;
}

export const MUSEUM_OBSERVATION_DURATION_MS = 1000;
export const MUSEUM_MOBILE_OBSERVATION_DURATION_MS = 1000;
export const MUSEUM_OBSERVATION_DESKTOP_QUERY = '(min-width: 1100px) and (min-height: 600px) and (hover: hover) and (pointer: fine)';

/** Approach the physical exhibit with the shared room camera above the mobile card. */
export function getMuseumMobileObservationPose({
  width,
  height,
  image,
  viewport,
  focus,
}: {
  width: number;
  height: number;
  /** Original image bounds, recovered from the currently rendered room camera. */
  image: MuseumObservationRect;
  /** Safe viewing area in room coordinates; excludes the card and Safari chrome. */
  viewport: MuseumObservationRect;
  focus: MuseumObservationFocus;
}): MuseumCameraPose | null {
  const values = [width, height, ...Object.values(image), ...Object.values(viewport), ...Object.values(focus)];
  if (!values.every(Number.isFinite) || width <= 0 || height <= 0 || image.width <= 0 || image.height <= 0
    || viewport.width <= 0 || viewport.height <= 0 || viewport.x < 0 || viewport.y < 0
    || viewport.x + viewport.width > width + 1 || viewport.y + viewport.height > height + 1
    || focus.focusX < 0 || focus.focusX > 1 || focus.focusY < 0 || focus.focusY > 1
    || focus.radiusX <= 0 || focus.radiusX > 0.5 || focus.radiusY <= 0 || focus.radiusY > 0.5) return null;

  const margin = Math.min(16, viewport.width * 0.04, viewport.height * 0.06);
  const free = { x: viewport.x + margin, y: viewport.y + margin,
    width: viewport.width - 2 * margin, height: viewport.height - 2 * margin };
  const centerX = image.x + image.width * focus.focusX;
  const centerY = image.y + image.height * focus.focusY;
  const radiusX = image.width * focus.radiusX;
  const radiusY = image.height * focus.radiusY;
  const minScale = 1.25;
  // Size the authored detail against this vertical viewing area, rather than
  // against the full screen or a desktop side rail. Frame and plaque follow it.
  const targetScale = Math.max(minScale, Math.min(5, free.width * 0.72 / (radiusX * 2), free.height * 0.68 / (radiusY * 2)));
  const targetX = free.x + free.width / 2;
  const targetY = free.y + free.height / 2;
  for (let step = 0; step <= 12; step += 1) {
    const scale = targetScale - (targetScale - minScale) * step / 12;
    // A very short landscape slot can crop the surrounding authored region,
    // but must still show its focal point. This changes no exhibit dimensions.
    const visibleRadiusX = Math.min(radiusX, free.width * 0.45 / scale);
    const visibleRadiusY = Math.min(radiusY, free.height * 0.45 / scale);
    const minX = Math.max(width * (1 - scale), free.x - (centerX - visibleRadiusX) * scale);
    const maxX = Math.min(0, free.x + free.width - (centerX + visibleRadiusX) * scale);
    const minY = Math.max(height * (1 - scale), free.y - (centerY - visibleRadiusY) * scale);
    const maxY = Math.min(0, free.y + free.height - (centerY + visibleRadiusY) * scale);
    if (minX > maxX || minY > maxY) continue;
    return clampMuseumCamera({ scale,
      x: Math.min(maxX, Math.max(minX, targetX - centerX * scale)),
      y: Math.min(maxY, Math.max(minY, targetY - centerY * scale)),
    }, width, height);
  }
  // The resting landscape exhibit may already touch the screen edge. In that
  // case approach far enough to centre the point, accepting natural cropping
  // of its context instead of reverting to a previous detail or moving the art.
  const focalScale = Math.min(5, Math.max(targetScale,
    centerX > 0 ? targetX / centerX : minScale,
    centerY > 0 ? targetY / centerY : minScale,
    centerX < width ? (width - targetX) / (width - centerX) : minScale,
    centerY < height ? (height - targetY) / (height - centerY) : minScale,
  ));
  const pose = clampMuseumCamera({ scale: focalScale, x: targetX - centerX * focalScale, y: targetY - centerY * focalScale }, width, height);
  const renderedX = centerX * pose.scale + pose.x;
  const renderedY = centerY * pose.scale + pose.y;
  if (renderedX >= free.x && renderedX <= free.x + free.width && renderedY >= free.y && renderedY <= free.y + free.height) return pose;
  return null;
}

/** Undo the currently rendered shared camera, including an interrupted move. */
export function getMuseumObservationWallBounds(
  image: MuseumObservationRect,
  camera: MuseumObservationRect,
  cameraWidth: number,
): MuseumObservationRect | null {
  if (![...Object.values(image), ...Object.values(camera), cameraWidth].every(Number.isFinite)
    || image.width <= 0 || image.height <= 0 || camera.width <= 0 || cameraWidth <= 0) return null;
  const scale = camera.width / cameraWidth;
  return {
    x: (image.x - camera.x) / scale,
    y: (image.y - camera.y) / scale,
    width: image.width / scale,
    height: image.height / scale,
  };
}

/**
 * Move the existing room camera, keeping the entire iris in the space to the
 * left of the measured page. A null result leaves the ordinary museum intact.
 * No current camera pose is required: image bounds are in resting wall units.
 */
export function getMuseumGuidedObservationPose({
  width,
  height,
  image,
  focus,
  panel,
  horizontalFocusBias = 0,
  panelSide = 'right',
  onDiagnostic,
}: {
  width: number;
  height: number;
  image: MuseumObservationRect;
  focus: MuseumObservationFocus;
  panel: MuseumObservationRect;
  /** Small normalized shift used only when wall plaques obstruct the page. */
  horizontalFocusBias?: number;
  panelSide?: 'left' | 'right';
  onDiagnostic?: MuseumObservationDiagnostic;
}): MuseumCameraPose | null {
  const reject = (reason: string) => { onDiagnostic?.(reason); return null; };
  const values = [width, height, horizontalFocusBias, ...Object.values(image), ...Object.values(focus), ...Object.values(panel)];
  if (!values.every(Number.isFinite) || width < 1100 || height < 600) return reject('camera-invalid-room');
  if (Math.abs(horizontalFocusBias) > 0.2) return reject('camera-invalid-bias');
  if (image.width <= 0 || image.height <= 0 || panel.width <= 0 || panel.height <= 0) return reject('camera-empty-rect');
  if (image.x < 0 || image.y < 0 || image.x + image.width > width + 1 || image.y + image.height > height + 1) return reject('camera-image-outside-room');
  if (panel.x < 0 || panel.y < 0 || panel.x + panel.width > width || panel.y + panel.height > height) return reject('camera-panel-outside-room');
  if (focus.focusX < 0 || focus.focusX > 1 || focus.focusY < 0 || focus.focusY > 1
    || focus.radiusX <= 0 || focus.radiusX > 0.5 || focus.radiusY <= 0 || focus.radiusY > 0.5) return reject('camera-invalid-focus');

  const margin = Math.max(24, Math.min(44, width * 0.022));
  const freeX = panelSide === 'left' ? panel.x + panel.width + margin : margin;
  const freeWidth = panelSide === 'left' ? width - panel.x - panel.width - margin * 2 : panel.x - margin * 2;
  if (freeWidth < 620) return reject('camera-narrow-corridor');

  const centerX = image.x + image.width * focus.focusX;
  const centerY = image.y + image.height * focus.focusY;
  const radiusX = image.width * focus.radiusX;
  const radiusY = image.height * focus.radiusY;
  const minScale = 1.2;
  // Start with the established camera corridor. If its vertical ratio cannot
  // show the measured detail at minScale, progressively reclaim the unused
  // room above and below it. The side rail remains untouched and the complete
  // curator focus must still fit inside every candidate viewing area.
  const ordinaryTop = Math.max(76, margin);
  const ordinaryBottom = margin + 56;
  // Preserve every existing successful composition. Only after those fail,
  // try the minimum approach against the actual containment inequalities:
  // the preferred 52%/54% detail size is not a physical visibility limit.
  for (const minimumApproach of [false, true]) {
    for (let areaStep = 0; areaStep <= 4; areaStep += 1) {
      const progress = areaStep / 4;
      const topInset = ordinaryTop + (24 - ordinaryTop) * progress;
      const bottomInset = ordinaryBottom + (24 - ordinaryBottom) * progress;
      const free = {
        x: freeX,
        y: topInset,
        width: freeWidth,
        height: height - topInset - bottomInset,
      };
      if (free.height < 400) { onDiagnostic?.('camera-short-corridor', { free }); continue; }

      const preferredScale = Math.min(
        3.2, // Same maximum approach as the manual camera.
        free.width * 0.52 / (radiusX * 2),
        free.height * 0.54 / (radiusY * 2),
        free.width * 1.55 / image.width,
        free.height * 1.55 / image.height,
      );
      if (minimumApproach && preferredScale >= minScale) continue;
      const targetScale = minimumApproach ? minScale : preferredScale;
      if (targetScale < minScale) { onDiagnostic?.('camera-detail-scale', { free, targetScale, minScale }); continue; }

      const targetX = free.x + free.width * (panelSide === 'left' ? 0.35 + horizontalFocusBias : 0.5 + horizontalFocusBias);
      const targetY = free.y + free.height * 0.47;
      let boundsRejections = 0;
      let centeringRejections = 0;
      // Try progressively quieter approaches if the room boundaries constrain
      // the desired composition. This bounded search is deterministic, not an animation.
      for (let step = 0; step <= 12; step += 1) {
        const scale = targetScale - (targetScale - minScale) * step / 12;
        const minX = Math.max(width * (1 - scale), free.x - (centerX - radiusX) * scale);
        const maxX = Math.min(0, free.x + free.width - (centerX + radiusX) * scale);
        const minY = Math.max(height * (1 - scale), free.y - (centerY - radiusY) * scale);
        const maxY = Math.min(0, free.y + free.height - (centerY + radiusY) * scale);
        if (minX > maxX || minY > maxY) { boundsRejections += 1; continue; }

        const pose = clampMuseumCamera({
          scale,
          x: Math.min(maxX, Math.max(minX, targetX - centerX * scale)),
          y: Math.min(maxY, Math.max(minY, targetY - centerY * scale)),
        }, width, height);
        if (Math.abs(centerX * scale + pose.x - targetX) > free.width * 0.2
          || Math.abs(centerY * scale + pose.y - targetY) > free.height * 0.2) { centeringRejections += 1; continue; }
        onDiagnostic?.('camera-pose', { free, pose });
        return pose;
      }
      onDiagnostic?.('camera-no-contained-composition', { free, targetScale, boundsRejections, centeringRejections });
    }
  }
  return reject('camera-no-feasible-pose');
}
