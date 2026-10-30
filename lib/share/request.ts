import { formatShareDate } from './metadata.ts';
import { isSharePalette, isShareTexture, SHARE_BACKGROUNDS } from './background.ts';
import { isSameOriginRequest } from '../editor-origin.ts';
import type { ShareImageRequest } from './home.ts';
import type { ShareArtwork, ShareCardStyle, SharePayload } from './types.ts';
import { getAvailableShareCardStyles, normalizeShareCardStyleConfig } from './card-style.ts';
import { getPublicShareUrl } from '../public-urls.ts';
import { normalizeEditorialMediaValue, sanitizeEditorialMediaCrop } from '../editorial-media.ts';
import { normalizeShareReveal } from './reveal.ts';
import { normalizeQuotePortraitPosition, QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH, sanitizeQuotePortraitConfig, type QuotePortraitPosition, type QuoteShareVariant } from './quote-portrait.ts';

// Existing manual editorial images may contain up to 700k of encoded raster.
export const MAX_SHARE_REQUEST_BYTES = 800_000;
const MAX_QUOTE_PORTRAIT_REQUEST_BYTES = MAX_SHARE_REQUEST_BYTES + QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH;
const MAX_TEXT_LENGTH = 16_000;
const MAX_PERSONAL_SIGNATURE_DATA_URL_LENGTH = 200_000;

export class ShareRequestError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.name = 'ShareRequestError'; this.status = status; }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ShareRequestError('Richiesta Share non valida.');
  return value as Record<string, unknown>;
}
function text(value: unknown, name: string, maximum: number, required = false): string {
  if (typeof value !== 'string' || (required && !value.trim()) || value.length > maximum || /\u0000/u.test(value)) {
    throw new ShareRequestError(`Campo Share non valido: ${name}.`, value && typeof value === 'string' && value.length > maximum ? 413 : 400);
  }
  return value;
}

function parseShareArtwork(value: unknown): ShareArtwork | undefined {
  if (value === undefined) return undefined;
  const image = record(value);
  const imageUrl = normalizeEditorialMediaValue(text(image.imageUrl, 'imageUrl', 700_000, true));
  const crop = sanitizeEditorialMediaCrop(image.crop);
  if (!imageUrl || !crop) throw new ShareRequestError('Iconografia Share non valida.');
  const credit = text(image.credit, 'credit', 3_000);
  return { imageUrl, crop, credit: /inserita manualmente/iu.test(credit) ? '' : credit };
}

/** Whitelist fields without changing any editorial text; optional notes never reach an export. */
export function parseShareImageRequest(input: unknown): ShareImageRequest {
  const value = record(input), data = record(value.payload), options = record(value.options);
  const validSeal = data.type === 'word' ? ['day', 'editorial'].includes(String(data.seal)) : data.seal === 'editorial';
  if (!['poem', 'bible', 'quote', 'word', 'saint'].includes(String(data.type)) || !validSeal) {
    throw new ShareRequestError('Contenuto Share non supportato.');
  }
  const imageFormat = options.imageFormat ?? 'jpeg';
  if (options.palette !== undefined && (!isSharePalette(options.palette) || SHARE_BACKGROUNDS[options.palette].theme !== options.theme)) {
    throw new ShareRequestError('Fondo Share non valido.');
  }
  if (options.texture !== undefined && !isShareTexture(options.texture)) throw new ShareRequestError('Texture Share non valida.');
  if (!['post', 'story'].includes(String(options.format)) || !['light', 'dark'].includes(String(options.theme))
    || !['jpeg', 'png'].includes(String(imageFormat))) {
    throw new ShareRequestError('Formato o tema Share non supportato.');
  }
  if (data.type === 'quote' ? !['editorial', 'signature'].includes(String(options.composition)) : options.composition !== undefined) {
    throw new ShareRequestError('Composizione Share non valida.');
  }
  if (options.quoteVariant !== undefined && (data.type !== 'quote' || !['standard', 'portrait'].includes(String(options.quoteVariant)))) {
    throw new ShareRequestError('Variante Citazione non valida.');
  }
  let portraitPosition: QuotePortraitPosition | undefined;
  if (options.portraitPosition !== undefined) {
    if (data.type !== 'quote' || options.quoteVariant !== 'portrait') throw new ShareRequestError('Posizione ritratto non valida.');
    const position = record(options.portraitPosition);
    if (!['imageOffsetX', 'imageOffsetY', 'imageScale'].every(field => typeof position[field] === 'number' && Number.isFinite(position[field]))) {
      throw new ShareRequestError('Posizione ritratto non valida.');
    }
    portraitPosition = normalizeQuotePortraitPosition(position);
  }
  if (options.cardStyle !== undefined && (!['saint', 'poem'].includes(String(data.type)) || !['base', 'classic', 'material'].includes(String(options.cardStyle)))) {
    throw new ShareRequestError('Stile Share non valido.');
  }
  if (data.personal !== undefined && (data.type !== 'poem' || data.personal !== true)) throw new ShareRequestError('Contenuto personale Share non valido.');
  if (data.hideHeading !== undefined && (data.personal !== true || data.hideHeading !== true)) throw new ShareRequestError('Intestazione personale Share non valida.');
  if (data.hideHeadingAuthor !== undefined && (data.personal !== true || data.hideHeadingAuthor !== true)) throw new ShareRequestError('Firma personale in alto non valida.');
  if (data.hideFooterDate !== undefined && (data.personal !== true || data.hideFooterDate !== true)) throw new ShareRequestError('Impostazione della data nel footer non valida.');
  let personalEyebrow: NonNullable<Extract<SharePayload, { type: 'poem' }>['personalEyebrow']> | undefined;
  if (data.personalEyebrow !== undefined) {
    if (data.personal !== true) throw new ShareRequestError('Etichetta personale Share non valida.');
    const eyebrow = record(data.personalEyebrow);
    if (!['display', 'editorial', 'mono'].includes(String(eyebrow.font))
      || typeof eyebrow.fontSize !== 'number' || !Number.isInteger(eyebrow.fontSize) || eyebrow.fontSize < 10 || eyebrow.fontSize > 48
      || (eyebrow.hidden !== undefined && typeof eyebrow.hidden !== 'boolean')) {
      throw new ShareRequestError('Stile dell’etichetta personale non valido.');
    }
    personalEyebrow = {
      text: text(eyebrow.text, 'eyebrowText', 100),
      font: eyebrow.font as 'display' | 'editorial' | 'mono',
      fontSize: eyebrow.fontSize,
      ...(eyebrow.hidden === true ? { hidden: true } : {}),
    };
  }
  let personalSignature: { type: 'text'; text: string } | { type: 'image'; imageDataUrl: string } | undefined;
  if (data.personalSignature !== undefined) {
    if (data.personal !== true) throw new ShareRequestError('Firma personale Share non valida.');
    const signature = record(data.personalSignature);
    if (signature.type === 'text') {
      personalSignature = { type: 'text', text: text(signature.text, 'signatureText', 300, true) };
    } else if (signature.type === 'image') {
      const imageDataUrl = text(signature.imageDataUrl, 'signatureImage', MAX_PERSONAL_SIGNATURE_DATA_URL_LENGTH, true);
      if (!/^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/u.test(imageDataUrl)) {
        throw new ShareRequestError('La firma deve essere un PNG o WebP trasparente.');
      }
      personalSignature = { type: 'image', imageDataUrl };
    } else throw new ShareRequestError('Tipo di firma personale non supportato.');
  }
  if (options.bodyFontSize !== undefined && (data.type !== 'poem' || data.personal !== true
    || typeof options.bodyFontSize !== 'number' || !Number.isInteger(options.bodyFontSize)
    || options.bodyFontSize < 22 || options.bodyFontSize > 56)) {
    throw new ShareRequestError('Grandezza del testo personale non valida.');
  }
  const date = text(data.date, 'date', 10, true);
  try { formatShareDate(date); } catch { throw new ShareRequestError('Data Share non valida.'); }
  const submittedUrl = text(data.url, 'url', 2_048, true);
  try {
    const parsed = new URL(submittedUrl);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
  } catch { throw new ShareRequestError('URL Share non valido.'); }
  const url = getPublicShareUrl(data.type as SharePayload['type'], date);
  const common = { date, url, seal: 'editorial' as const };
  let payload: SharePayload;
  if (data.type === 'saint') {
    if (!Array.isArray(data.saints) || !data.saints.length || data.saints.length > 20) throw new ShareRequestError('Santi Share non validi.');
    const saints = data.saints.map(item => {
      const saint = record(item);
      return { name: text(saint.name, 'name', 1_000, true), role: text(saint.role, 'role', 1_000),
        years: text(saint.years, 'years', 300), biography: text(saint.biography, 'biography', MAX_TEXT_LENGTH) };
    });
    const artwork = parseShareArtwork(data.artwork);
    payload = { ...common, type: 'saint', saints, ...(artwork ? { artwork } : {}),
      ...(data.shareReveal !== undefined ? { shareReveal: normalizeShareReveal(data.shareReveal) } : {}),
      ...(data.shareStyles !== undefined ? { shareStyles: normalizeShareCardStyleConfig(record(data.shareStyles)) } : {}) };
  } else if (data.type === 'word') {
    payload = {
      date, url, type: 'word', seal: data.seal as 'day' | 'editorial',
      lemma: text(data.lemma, 'lemma', 1_000, true), definition: text(data.definition, 'definition', MAX_TEXT_LENGTH, true),
      ...(data.etymology !== undefined ? { etymology: text(data.etymology, 'etymology', MAX_TEXT_LENGTH) } : {}),
      ...(data.example !== undefined ? { example: text(data.example, 'example', MAX_TEXT_LENGTH) } : {}),
    };
  } else if (data.type === 'quote') {
    // A malformed/unavailable optional portrait must not prevent the standard quote export.
    const portraitImageUrl = normalizeEditorialMediaValue(data.portraitImageUrl);
    const portraitConfig = sanitizeQuotePortraitConfig(data.portraitConfig);
    payload = {
      ...common, type: 'quote', dayAuthor: text(data.dayAuthor, 'dayAuthor', 300),
      quoteAuthor: text(data.quoteAuthor, 'quoteAuthor', 300, true), quoteText: text(data.quoteText, 'quoteText', MAX_TEXT_LENGTH, true),
      quoteSource: text(data.quoteSource, 'quoteSource', 1_000), shortBio: text(data.shortBio, 'shortBio', 2_000),
      ...(portraitImageUrl ? { portraitImageUrl } : {}),
      ...(Object.keys(portraitConfig).length ? { portraitConfig } : {}),
    };
  } else {
    const editorial = {
      ...common, label: text(data.label, 'label', 100, true), body: text(data.body, 'body', MAX_TEXT_LENGTH, true),
      source: text(data.source, 'source', 1_000),
      ...(data.title !== undefined ? { title: text(data.title, 'title', 1_000) } : {}),
    };
    if (data.type === 'poem') {
      const artwork = parseShareArtwork(data.artwork);
      payload = { ...editorial, type: 'poem', author: text(data.author, 'author', 300, data.personal !== true),
        ...(data.personal === true ? { personal: true as const } : {}),
        ...(data.hideHeading === true ? { hideHeading: true as const } : {}),
        ...(data.hideHeadingAuthor === true ? { hideHeadingAuthor: true as const } : {}),
        ...(data.hideFooterDate === true ? { hideFooterDate: true as const } : {}),
        ...(personalEyebrow ? { personalEyebrow } : {}),
        ...(personalSignature ? { personalSignature } : {}),
        ...(artwork ? { artwork } : {}),
        ...(data.shareReveal !== undefined ? { shareReveal: normalizeShareReveal(data.shareReveal) } : {}),
        ...(data.shareStyles !== undefined ? { shareStyles: normalizeShareCardStyleConfig(record(data.shareStyles)) } : {}) };
    } else payload = { ...editorial, type: 'bible' };
  }
  if ((payload.type === 'saint' || payload.type === 'poem') && options.cardStyle !== undefined
    && !getAvailableShareCardStyles(payload).includes(options.cardStyle as ShareCardStyle)) {
    throw new ShareRequestError('Stile Share non disponibile per questa giornata.');
  }
  return {
    payload,
    options: { format: options.format as 'post' | 'story', theme: options.theme as 'light' | 'dark',
      imageFormat: imageFormat as 'jpeg' | 'png',
      ...(isSharePalette(options.palette) ? { palette: options.palette } : {}),
      ...(isShareTexture(options.texture) ? { texture: options.texture } : {}),
      ...(typeof options.bodyFontSize === 'number' ? { bodyFontSize: options.bodyFontSize } : {}),
      ...(data.type === 'quote' ? { composition: options.composition as 'editorial' | 'signature' } : {}),
      ...(data.type === 'quote' && options.quoteVariant !== undefined ? { quoteVariant: options.quoteVariant as QuoteShareVariant } : {}),
      ...(portraitPosition ? { portraitPosition } : {}),
      ...((data.type === 'saint' || data.type === 'poem') && options.cardStyle !== undefined ? { cardStyle: options.cardStyle as ShareCardStyle } : {}) },
  };
}

export async function readShareImageRequest(request: Request): Promise<ShareImageRequest> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new ShareRequestError('La richiesta deve contenere JSON.', 415);
  }
  const origin = request.headers.get('origin');
  if (!isSameOriginRequest(origin, request.url, request.headers) || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new ShareRequestError('Origine Share non consentita.', 403);
  }
  const claimedLength = Number(request.headers.get('content-length'));
  if (claimedLength > MAX_QUOTE_PORTRAIT_REQUEST_BYTES) throw new ShareRequestError('Contenuto Share troppo grande.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ShareRequestError('Richiesta Share vuota.');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > MAX_QUOTE_PORTRAIT_REQUEST_BYTES) {
        await reader.cancel();
        throw new ShareRequestError('Contenuto Share troppo grande.', 413);
      }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const exceedsStandardLimit = Math.max(length, claimedLength) > MAX_SHARE_REQUEST_BYTES;
  let parsed: ShareImageRequest;
  try { parsed = parseShareImageRequest(JSON.parse(new TextDecoder().decode(bytes))); }
  catch (error) {
    if (exceedsStandardLimit) throw new ShareRequestError('Contenuto Share troppo grande.', 413);
    if (error instanceof ShareRequestError) throw error;
    throw new ShareRequestError('JSON Share non valido.');
  }
  // Published Quote payloads carry the bounded signature even when sharing slide 1 alone.
  if (exceedsStandardLimit && !(parsed.payload.type === 'quote'
    && parsed.payload.portraitConfig?.signature?.imageUrl)) throw new ShareRequestError('Contenuto Share troppo grande.', 413);
  return parsed;
}
