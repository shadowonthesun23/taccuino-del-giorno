export type ArchivePortraitPosition = { x: number; y: number; scale: number };
export const DEFAULT_ARCHIVE_PORTRAIT_POSITION: ArchivePortraitPosition = { x: 50, y: 50, scale: 1 };

export function sanitizeArchivePortraitPosition(value: unknown): ArchivePortraitPosition {
  const position = value && typeof value === 'object' ? value as Partial<ArchivePortraitPosition> & { zoom?: unknown } : {};
  const axis = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, value)) : 50;
  const scale = position.scale ?? position.zoom;
  return { x: axis(position.x), y: axis(position.y),
    scale: typeof scale === 'number' && Number.isFinite(scale) ? Math.min(1.8, Math.max(1, scale)) : 1 };
}

export function getArchivePortraitImageStyle(value: unknown) {
  const { x, y, scale } = sanitizeArchivePortraitPosition(value);
  const focalPoint = `${x}% ${y}%`;
  // Matching position and transform origin anchors the selected focal point.
  // For an image dimension D in a viewport B, its visible offset is
  // -(scale * D - B) * position: both axes pan within the scaled overflow.
  return { objectPosition: focalPoint, transformOrigin: focalPoint, transform: `scale(${scale})` };
}

// Match the total overflow, including zoom, so the photograph follows the pointer.
export function dragArchivePortraitPosition(
  start: ArchivePortraitPosition, delta: { x: number; y: number },
  frame: { width: number; height: number }, image: { width: number; height: number },
): ArchivePortraitPosition {
  if (image.width <= 0 || image.height <= 0) return sanitizeArchivePortraitPosition(start);
  const position = sanitizeArchivePortraitPosition(start);
  const scale = Math.max(frame.width / image.width, frame.height / image.height) * position.scale;
  const overflowX = image.width * scale - frame.width;
  const overflowY = image.height * scale - frame.height;
  return sanitizeArchivePortraitPosition({
    x: overflowX > 0.5 ? position.x - delta.x / overflowX * 100 : position.x,
    y: overflowY > 0.5 ? position.y - delta.y / overflowY * 100 : position.y,
    scale: position.scale,
  });
}
