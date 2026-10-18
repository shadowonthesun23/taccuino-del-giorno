type Coordinates = { x: number; y: number; scale: number };
export type ArchivePortraitPosition = Coordinates & { version?: 2; legacy?: Coordinates };
export const DEFAULT_ARCHIVE_PORTRAIT_POSITION: ArchivePortraitPosition = { x: 50, y: 50, scale: 1 };

export function sanitizeArchivePortraitPosition(value: unknown): ArchivePortraitPosition {
  const position = value && typeof value === 'object' ? value as Partial<ArchivePortraitPosition> & { zoom?: unknown } : {};
  const axis = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, value)) : 50;
  const scale = position.scale ?? position.zoom;
  return { x: axis(position.x), y: axis(position.y),
    scale: typeof scale === 'number' && Number.isFinite(scale) ? Math.min(1.8, Math.max(1, scale)) : 1,
    ...(position.version === 2 ? { version: 2 as const } : {}),
    ...(position.legacy ? { legacy: { x: axis(position.legacy.x), y: axis(position.legacy.y),
      scale: sanitizeArchivePortraitPosition({ scale: position.legacy.scale }).scale } } : {}) };
}

// Preserve the source-image point at the centre of the old 160×72 viewport.
// x/y are percentages of overflow, NOT source-image focal coordinates.
export function resolveArchivePortraitPosition(value: unknown, image: { width: number; height: number }) {
  const position = sanitizeArchivePortraitPosition(value);
  if (position.version === 2 || !value) return { position, limited: false };
  if (!(image.width > 0 && image.height > 0) || !Number.isFinite(image.width + image.height)) {
    return { position, limited: true };
  }
  const oldScale = Math.max(160 / image.width, 72 / image.height) * position.scale;
  const newScale = Math.max(68 / image.width, 92 / image.height) * position.scale;
  let limited = false;
  const axis = (size: number, oldFrame: number, newFrame: number, percent: number) => {
    const focal = (oldFrame / 2 + (size * oldScale - oldFrame) * percent / 100) / oldScale;
    const overflow = size * newScale - newFrame;
    const offset = focal * newScale - newFrame / 2;
    if (offset < -0.001 || offset > overflow + 0.001) limited = true;
    return overflow > 0.000001 ? Math.max(0, Math.min(100, offset / overflow * 100)) : 50;
  };
  const converted = { x: axis(image.width, 160, 68, position.x),
    y: axis(image.height, 72, 92, position.y), scale: position.scale, version: 2 as const,
    legacy: position.legacy ?? { x: position.x, y: position.y, scale: position.scale } };
  return { position: converted, limited };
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
    ...position,
    x: overflowX > 0.5 ? position.x - delta.x / overflowX * 100 : position.x,
    y: overflowY > 0.5 ? position.y - delta.y / overflowY * 100 : position.y,
    scale: position.scale,
  });
}
