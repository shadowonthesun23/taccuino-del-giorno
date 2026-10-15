import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { GOLD_NEOCLASSICAL_FRAME, MUSEUM_FRAME_PRESETS } from '../lib/museum-frames.ts';
import { makePeriodicRail } from './lib/museum-frame-texture.mjs';

// Deterministic photographic preparation; no synthesized ornament or resizing.
// --manifest permits preparing pending assets before activating their room definition.
// Run: node scripts/prepare-museum-frame.mjs [frame-id] [--manifest asset.json] [--lossless] [--check]
const args = process.argv.slice(2);
const lossless = args.includes('--lossless');
const manifestIndex = args.indexOf('--manifest');
const manifestPath = manifestIndex === -1 ? null : args[manifestIndex + 1];
if (manifestIndex !== -1 && (!manifestPath || manifestPath.startsWith('--'))) throw new Error('--manifest requires an asset JSON file.');
const frameId = args.find((argument, index) => !argument.startsWith('--') && (manifestIndex === -1 || index !== manifestIndex + 1)) ?? GOLD_NEOCLASSICAL_FRAME.id;
const definition = frameId === GOLD_NEOCLASSICAL_FRAME.id ? GOLD_NEOCLASSICAL_FRAME : MUSEUM_FRAME_PRESETS[frameId];
if (!definition) throw new Error(`Unknown frame: ${frameId}`);
const frame = manifestPath ? { ...definition, asset: JSON.parse(await readFile(manifestPath, 'utf8')) } : definition;
if (!frame.asset) throw new Error(`${frame.label}: awaiting its original asset and measured geometry; no files were written.`);
const { imageUrl, partsBaseUrl, geometry } = frame.asset;
const source = `public${imageUrl}`;
const output = `public${partsBaseUrl}`;
const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
if (info.width !== geometry.width || info.height !== geometry.height) throw new Error('Source dimensions differ from the measured geometry.');
const { aperture, cornerSize, blendSize, rails } = geometry;
const positiveInteger = value => Number.isInteger(value) && value > 0;
if (![aperture.left, aperture.top, aperture.right, aperture.bottom, cornerSize].every(positiveInteger)
  || aperture.left >= aperture.right || aperture.top >= aperture.bottom
  || aperture.right >= info.width || aperture.bottom >= info.height
  || cornerSize * 2 >= Math.min(info.width, info.height)
  || cornerSize <= Math.max(aperture.left, aperture.top, info.width - aperture.right, info.height - aperture.bottom)
  || !Number.isInteger(blendSize) || blendSize < 0 || blendSize >= cornerSize) {
  throw new Error('Invalid aperture, corner or blend geometry.');
}
for (const [name, crop] of Object.entries(rails)) {
  const length = name === 'top' || name === 'bottom' ? info.width : info.height;
  if (!positiveInteger(crop.start) || !positiveInteger(crop.end)
    || crop.start < cornerSize || crop.end > length - cornerSize || crop.start >= crop.end) {
    throw new Error(`${name}: the repeatable rail crop must exclude the corner ornaments.`);
  }
  if (crop.seamBlendSize !== undefined && (!Number.isInteger(crop.seamBlendSize)
    || crop.seamBlendSize < 2 || crop.seamBlendSize * 2 >= crop.end - crop.start)) {
    throw new Error(`${name}: invalid rail seam overlap.`);
  }
}
if (process.argv.includes('--check')) {
  console.log(`${frame.id}: source and crop geometry verified; no files written.`);
  process.exit(0);
}
await mkdir(output, { recursive: true });

for (const [name, left, top] of [
  ['top-left', 0, 0], ['top-right', info.width - cornerSize, 0],
  ['bottom-right', info.width - cornerSize, info.height - cornerSize], ['bottom-left', 0, info.height - cornerSize],
]) {
  const pixels = Buffer.alloc(cornerSize * cornerSize * 4);
  for (let y = 0; y < cornerSize; y++) for (let x = 0; x < cornerSize; x++) {
    const sx = left + x;
    const sy = top + y;
    const index = (y * cornerSize + x) * 4;
    data.copy(pixels, index, (sy * info.width + sx) * 4, (sy * info.width + sx) * 4 + 4);
    if (sx >= aperture.left && sx < aperture.right && sy >= aperture.top && sy < aperture.bottom) {
      pixels[index + 3] = 0;
    } else {
      // The measured blend zone must be entirely beyond that frame's ornament.
      const alongX = left ? cornerSize - 1 - x : x;
      const alongY = top ? cornerSize - 1 - y : y;
      const fade = blendSize ? Math.min(1, (cornerSize - 1 - Math.max(alongX, alongY)) / blendSize) : 1;
      pixels[index + 3] = Math.round(pixels[index + 3] * fade);
    }
  }
  await sharp(pixels, { raw: { width: cornerSize, height: cornerSize, channels: 4 } })
    .webp({ quality: 94, alphaQuality: 100, effort: 6, lossless }).toFile(`${output}/${name}.webp`);
}

for (const [name, horizontal, offset, thickness] of [
  ['top', true, 0, aperture.top], ['right', false, aperture.right, info.width - aperture.right],
  ['bottom', true, aperture.bottom, info.height - aperture.bottom], ['left', false, 0, aperture.left],
]) {
  // Optional overlap makes plain texture periodic instead of trusting similar ends.
  const { start, end, seamBlendSize } = rails[name];
  const region = horizontal
    ? { left: start, top: offset, width: end - start, height: thickness }
    : { left: offset, top: start, width: thickness, height: end - start };
  let image = sharp(source).extract(region);
  if (seamBlendSize !== undefined) {
    const { data: pixels, info: raw } = await image.raw().toBuffer({ resolveWithObject: true });
    const periodic = makePeriodicRail({ data: pixels, width: raw.width, height: raw.height,
      channels: raw.channels, horizontal, blendSize: seamBlendSize });
    image = sharp(Buffer.from(periodic.data), { raw: { width: periodic.width, height: periodic.height, channels: periodic.channels } });
  }
  await image.webp({ quality: 94, effort: 6, lossless }).toFile(`${output}/${name}.webp`);
  console.log(`${name}: ${JSON.stringify(region)}`);
}
