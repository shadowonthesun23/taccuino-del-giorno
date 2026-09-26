import sharp from 'sharp';
import { DAILY_TRACE_OUTPUT_MAX_BYTES, DAILY_TRACE_UPLOAD_MAX_BYTES } from './daily-trace-storage.ts';

const FORMATS: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function validateDailyTraceUpload(file: File): Promise<
  | { ok: true; asset: { buffer: Buffer; width: number; height: number } }
  | { ok: false; error: string }
> {
  if (!Object.hasOwn(FORMATS, file.type)) {
    return { ok: false, error: 'Sono ammessi solo file JPEG, PNG o WebP.' };
  }
  if (file.size < 1 || file.size > DAILY_TRACE_UPLOAD_MAX_BYTES) {
    return { ok: false, error: 'L’immagine deve essere inferiore a 4 MB.' };
  }

  try {
    const input = Buffer.from(await file.arrayBuffer());
    const image = sharp(input, { limitInputPixels: 40_000_000 });
    const metadata = await image.metadata();
    if (metadata.format !== FORMATS[file.type] || !metadata.width || !metadata.height || (metadata.pages ?? 1) > 1) {
      return { ok: false, error: 'Il file non contiene un’immagine valida nel formato dichiarato.' };
    }
    const { data, info } = await image
      .rotate()
      .resize({ width: 2_400, height: 2_400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    if (data.byteLength > DAILY_TRACE_OUTPUT_MAX_BYTES) {
      return { ok: false, error: 'L’immagine convertita supera 4 MB.' };
    }
    return { ok: true, asset: { buffer: data, width: info.width, height: info.height } };
  } catch {
    return { ok: false, error: 'L’immagine è corrotta, non leggibile o troppo grande.' };
  }
}
