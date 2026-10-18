import sharp from 'sharp';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

// Offline, reproducible asset preparation. Original photographs are read-only.
const source = path.join(os.homedir(), 'Downloads/day-atlas-texture-overlays');
const destination = path.resolve('public/images/share-textures');
await mkdir(destination, { recursive: true });
// Explicit numbering stays stable when directory order or modification times change.
const originals = [
  'abstract-white-canvas-textures-surface.jpg',
  'smooth-stucco-wall.jpg',
  'smooth-white-plaster-wall.jpg',
  'smooth-white-stucco-wall.jpg',
];
const files = (await readdir(source)).filter(name => /\.jpe?g$/iu.test(name));
if (files.length !== 4 || originals.some(name => !files.includes(name))) throw new Error('Controllare i quattro JPEG sorgente prima di preparare gli asset.');
const report = [];
for (const [index, name] of originals.entries()) {
  const id = `texture-${String(index + 1).padStart(2, '0')}`;
  const input = path.join(source, name);
  const metadata = await sharp(input).metadata();
  for (const [format, height] of [['post', 1350], ['story', 1920]]) {
    const filename = `${id}-${format}.webp`;
    await sharp(input).rotate().resize(1080, height, { fit: 'cover', position: 'centre', kernel: 'lanczos3', withoutEnlargement: true })
      .webp({ quality: 88, effort: 6 }).toFile(path.join(destination, filename));
    report.push({ id, source: name, sourceWidth: metadata.width, sourceHeight: metadata.height,
      sourceBytes: (await stat(input)).size, filename, width: 1080, height, bytes: (await stat(path.join(destination, filename))).size });
  }
  const side = Math.min(600, metadata.width, metadata.height);
  const filename = `${id}-thumb.webp`;
  await sharp(input).rotate().extract({ left: Math.floor((metadata.width - side) / 2), top: Math.floor((metadata.height - side) / 2), width: side, height: side })
    .resize(96, 96, { kernel: 'lanczos3' }).webp({ quality: 82, effort: 6 }).toFile(path.join(destination, filename));
  report.push({ id, source: name, sourceWidth: metadata.width, sourceHeight: metadata.height,
    sourceBytes: (await stat(input)).size, filename, width: 96, height: 96, bytes: (await stat(path.join(destination, filename))).size });
}
await writeFile(path.join(destination, 'preparation.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
