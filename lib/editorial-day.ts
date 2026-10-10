import { applyEditorialContentOverrides, sanitizeEditorialContentOverrides } from './editorial-content';
import { getEditorialAuthorImage, getStoredEditorialShareReveals, getStoredEditorialShareStyles, getStoredQuotePortraitConfig, sanitizeEditorialMediaCrops, sanitizeEditorialMediaOverrides } from './editorial-media';
import type { AuthorMetadata } from './author-metadata';
import type { DatiTaccuino } from './types';

/** The persisted editorial record is the publication boundary for Home and Social. */
export function resolvePublishedEditorialDay(
  row: DatiTaccuino & { generation_mode?: string },
  contentOverrides: unknown,
  mediaOverrides: unknown,
  mediaCrops: unknown,
  authorMetadata: AuthorMetadata,
) {
  const content = sanitizeEditorialContentOverrides(contentOverrides);
  const media = sanitizeEditorialMediaOverrides(mediaOverrides);
  const day = row.generation_mode === 'manual' ? row : applyEditorialContentOverrides(row, content);
  const authorImage = getEditorialAuthorImage(media, authorMetadata.imageUrl ?? day.foto_autore_url);
  return {
    data: {
      ...day,
      foto_autore_url: authorImage || null,
      autore_data_nascita: authorMetadata.birthDate ?? day.autore_data_nascita ?? null,
      autore_data_decesso: authorMetadata.deathDate ?? day.autore_data_decesso ?? null,
      autore_genere: authorMetadata.gender,
      editorial_share_reveals: getStoredEditorialShareReveals(mediaCrops),
      editorial_share_styles: getStoredEditorialShareStyles(mediaCrops),
      editorial_quote_portrait: getStoredQuotePortraitConfig(mediaCrops),
    } as DatiTaccuino,
    media,
    crops: sanitizeEditorialMediaCrops(mediaCrops),
    content: row.generation_mode === 'manual' ? {} : content,
  };
}
