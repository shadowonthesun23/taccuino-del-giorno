import type { MuseumCameraPose } from './museum-camera.ts';
import { getMuseumGuidedObservationPose, type MuseumObservationDiagnostic, type MuseumObservationFocus, type MuseumObservationRect } from './museum-guided-camera.ts';

/** Keep the centered composition whenever it clears the measured wall plaques.
 * A small, bounded horizontal bias is considered only when the page otherwise
 * has no readable collision-free vertical interval. */
export function getMuseumGuidedObservationLayout({ width, height, image, focus, panel, labels, navigationHeight = 0, onDiagnostic }: {
  width: number;
  height: number;
  image: MuseumObservationRect;
  focus: MuseumObservationFocus;
  panel: MuseumObservationRect;
  labels: readonly MuseumObservationRect[];
  navigationHeight?: number;
  onDiagnostic?: MuseumObservationDiagnostic;
}): { pose: MuseumCameraPose; panelCenterY: number; panelMaxHeight: number; panelSide: 'left' | 'right' } | null {
  for (let step = 0; step <= 10; step += 1) {
    const horizontalFocusBias = step * 0.02;
    onDiagnostic?.('layout-attempt', { side: 'right', horizontalFocusBias, panel });
    const pose = getMuseumGuidedObservationPose({ width, height, image, focus, panel, horizontalFocusBias, onDiagnostic });
    if (!pose) continue;
    const placement = getMuseumObservationPanelPlacement({ width, height, panel, labels, pose, navigationHeight, onDiagnostic });
    if (placement) return { pose, panelCenterY: placement.centerY, panelMaxHeight: placement.maxHeight, panelSide: 'right' };
  }

  // At narrower desktops the wall plaques can occupy the complete vertical
  // corridor beside the artwork. Reversing the page to the empty side keeps
  // the original plaques in place and leaves the guided view usable.
  // Mirror the measured right inset so the fallback keeps the same breathing room.
  const leftPanel = { ...panel, x: Math.max(0, width - panel.x - panel.width) };
  onDiagnostic?.('layout-attempt', { side: 'left', panel: leftPanel });
  const pose = getMuseumGuidedObservationPose({ width, height, image, focus, panel: leftPanel, panelSide: 'left', onDiagnostic });
  if (pose) {
    const placement = getMuseumObservationPanelPlacement({ width, height, panel: leftPanel, labels, pose, navigationHeight, onDiagnostic });
    if (placement) return { pose, panelCenterY: placement.centerY, panelMaxHeight: placement.maxHeight, panelSide: 'left' };
  }
  return null;
}

/** The page is editorial; plaques stay at their original wall coordinates.
 * Prefer a readable height, then the nearest free vertical interval. */
export function getMuseumObservationPanelPlacement({ width, height, panel, labels, pose, navigationHeight = 0, onDiagnostic }: {
  width: number;
  height: number;
  panel: MuseumObservationRect;
  labels: readonly MuseumObservationRect[];
  pose: MuseumCameraPose;
  /** Measured external navigation plus its gap; zero preserves single notes. */
  navigationHeight?: number;
  onDiagnostic?: MuseumObservationDiagnostic;
}): { centerY: number; maxHeight: number } | null {
  if (![width, height, navigationHeight, ...Object.values(panel), ...Object.values(pose), ...labels.flatMap(rect => Object.values(rect))].every(Number.isFinite)
    || width <= 0 || height <= 0 || panel.x < 0 || panel.x + panel.width > width + 1
    || navigationHeight < 0 || panel.width <= 0 || panel.height <= 0 || pose.scale <= 0 || labels.some(rect => rect.width <= 0 || rect.height <= 0)) { onDiagnostic?.('panel-invalid-measurements'); return null; }
  const edge = 64;
  const gap = 18;
  const totalHeight = panel.height + navigationHeight;
  if (totalHeight > height - edge * 2) { onDiagnostic?.('panel-too-tall', { totalHeight, availableHeight: height - edge * 2 }); return null; }
  const obstacles = labels.map(rect => ({
    x: rect.x * pose.scale + pose.x,
    y: rect.y * pose.scale + pose.y,
    width: rect.width * pose.scale,
    height: rect.height * pose.scale,
  })).filter(rect => rect.width > 0 && rect.height > 0
    // A plaque clipped by the viewport edge should not block the page for a
    // negligible overlap at that same edge. Keep the existing 18px clearance
    // wherever the plaque and page share a visible horizontal span.
    && rect.x < panel.x + panel.width - gap && rect.x + rect.width > panel.x + gap
    && rect.y < height - edge && rect.y + rect.height > edge);
  const blocked = obstacles.map(rect => ({ top: Math.max(edge, rect.y - gap), bottom: Math.min(height - edge, rect.y + rect.height + gap) }))
    .sort((a, b) => a.top - b.top);
  const free: { top: number; bottom: number }[] = [];
  let cursor = edge;
  for (const interval of blocked) {
    if (interval.top > cursor) free.push({ top: cursor, bottom: interval.top });
    cursor = Math.max(cursor, interval.bottom);
  }
  if (cursor < height - edge) free.push({ top: cursor, bottom: height - edge });
  const minHeight = Math.min(320, panel.height) + navigationHeight;
  const candidates = free.filter(interval => interval.bottom - interval.top >= minHeight).map(interval => {
    const maxHeight = Math.min(totalHeight, interval.bottom - interval.top);
    const top = Math.max(interval.top, Math.min(interval.bottom - maxHeight, (height - maxHeight) / 2));
    return { centerY: top + maxHeight / 2, maxHeight: maxHeight - navigationHeight };
  }).sort((a, b) => b.maxHeight - a.maxHeight || Math.abs(a.centerY - height / 2) - Math.abs(b.centerY - height / 2));
  onDiagnostic?.(candidates.length ? 'panel-placement' : 'panel-no-readable-interval', { obstacles, free, minHeight, placement: candidates[0] });
  return candidates[0] ?? null;
}
