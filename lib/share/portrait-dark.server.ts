import sharp from 'sharp';
import { createPaperPixels } from './paper.server.ts';

export const DARK_SLIDE_ROTATION = -2;

/** The complete physical object, including rotation and shadow, is contained at
 * rest. Existing X/Y/Scale then move/zoom it inside the same portrait area. */
export function getDarkSlideDimensions(width: number, height: number) {
  const short = Math.min(width, height), border = short * 0.045, padding = short * 0.025;
  const angle = Math.abs(DARK_SLIDE_ROTATION) * Math.PI / 180;
  const frameWidth = width + border * 2, frameHeight = height + border * 2.4;
  return { width: Math.ceil(frameWidth * Math.cos(angle) + frameHeight * Math.sin(angle) + padding * 2),
    height: Math.ceil(frameHeight * Math.cos(angle) + frameWidth * Math.sin(angle) + padding * 2) };
}

/** Original photo in a lightly textured ivory mount, rotated as one object.
 * Source RGB/white stock are never cleaned, recoloured or inverted. */
export async function prepareDarkPortraitSlide(image: Buffer, width: number, height: number) {
  const short = Math.min(width, height), border = Math.max(2, Math.round(short * 0.045));
  const padding = Math.max(6, Math.round(short * 0.025));
  const frameWidth = width + border * 2, frameHeight = height + border + Math.round(border * 1.4);
  const photo = await sharp(image).resize(width, height, { fit: 'fill' }).ensureAlpha().png().toBuffer();
  const mount = await sharp(createPaperPixels(frameWidth, frameHeight, 'light'),
    { raw: { width: frameWidth, height: frameHeight, channels: 3 } }).ensureAlpha()
    .composite([{ input: photo, left: border, top: border }]).png().toBuffer();
  const rotated = await sharp(mount).rotate(DARK_SLIDE_ROTATION, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const objectWidth = rotated.info.width + padding * 2, objectHeight = rotated.info.height + padding * 2;
  const silhouette = Buffer.alloc(objectWidth * objectHeight);
  const shiftX = Math.round(padding * 0.16), shiftY = Math.round(padding * 0.25);
  for (let y = 0; y < rotated.info.height; y++) for (let x = 0; x < rotated.info.width; x++) {
    silhouette[(y + padding + shiftY) * objectWidth + x + padding + shiftX] = rotated.data[(y * rotated.info.width + x) * 4 + 3];
  }
  const blurred = await sharp(silhouette, { raw: { width: objectWidth, height: objectHeight, channels: 1 } })
    .blur(Math.max(1, padding * 0.33)).toColourspace('b-w').raw().toBuffer();
  const shadow = Buffer.alloc(objectWidth * objectHeight * 4);
  for (let pixel = 0; pixel < blurred.length; pixel++) shadow[pixel * 4 + 3] = Math.round(blurred[pixel] * 0.24);
  const result = await sharp(shadow, { raw: { width: objectWidth, height: objectHeight, channels: 4 } })
    .composite([{ input: rotated.data, raw: { width: rotated.info.width, height: rotated.info.height, channels: 4 }, left: padding, top: padding }])
    .raw().toBuffer();
  return { pixels: result, width: objectWidth, height: objectHeight, rotation: DARK_SLIDE_ROTATION };
}

/** Opaque scan margins and the mounted frame are visible parts of the object. */
export function getDarkPortraitBounds(pixels: Buffer, width: number, height: number) {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (pixels[(y * width + x) * 4 + 3] < 12) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < left ? undefined : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** Exact original RGBA source-over, shared with the complete mounted object. */
export function blendDarkPortraitPixels(paper: Buffer, portrait: Buffer, width: number, portraitWidth: number,
  portraitHeight: number, left: number, top: number): Buffer {
  const output = Buffer.from(paper);
  for (let y = 0; y < portraitHeight; y++) for (let x = 0; x < portraitWidth; x++) {
    const source = (y * portraitWidth + x) * 4, target = ((top + y) * width + left + x) * 3;
    const alpha = portrait[source + 3] / 255;
    for (let channel = 0; channel < 3; channel++) output[target + channel] = Math.round(paper[target + channel]
      + (portrait[source + channel] - paper[target + channel]) * alpha);
  }
  return output;
}
