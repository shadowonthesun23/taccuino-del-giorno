import { getRomeDateIso } from './date-utils.ts';
import { isValidIsoDay } from './public-urls.ts';
import type { LanguageCode } from './types';

const locales: Record<LanguageCode, string> = {
  IT: 'it-IT', EN: 'en-GB', FR: 'fr-FR', DE: 'de-DE', ES: 'es-ES', PT: 'pt-PT',
};

/** Explicit days are calendar dates; only the fallback reads the clock in Rome. */
export function getLoadingDateLabel(requestedDate: string | null | undefined, language: LanguageCode, now = new Date()): string {
  const iso = isValidIsoDay(requestedDate) ? requestedDate : getRomeDateIso(now);
  return new Intl.DateTimeFormat(locales[language], {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00Z`));
}
