export type AuthorMetadata = {
  imageUrl: string | null;
  birthDate: string | null;
  deathDate: string | null;
  gender: 'male' | 'female' | 'unknown';
  wikidataId?: string | null;
  aliases?: string[];
};

export type AuthorAnniversary = {
  kind: 'birth' | 'death';
  year: string;
};

export type AuthorBiographicalMetadata = Pick<AuthorMetadata, 'birthDate' | 'deathDate' | 'gender'>;

type WikidataClaim = {
  rank?: string;
  mainsnak?: {
    datavalue?: {
      value?: {
        time?: unknown;
        id?: unknown;
      };
    };
  };
};

const AUTHOR_METADATA_TIMEOUT_MS = 4_000;

function parseWikidataDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^[+−-](\d+)-(\d{2})-(\d{2})/u.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  if (!Number.isInteger(year) || year < 1 || year > 9999) return null;
  return `${String(year).padStart(4, '0')}-${match[2]}-${match[3]}`;
}

function getWikidataClaimDate(claims: unknown): string | null {
  if (!Array.isArray(claims)) return null;
  const typedClaims = claims as WikidataClaim[];
  const claim = typedClaims.find((entry) => entry?.rank === 'preferred') ?? typedClaims[0];
  return parseWikidataDate(claim?.mainsnak?.datavalue?.value?.time);
}

function getWikidataGender(claims: unknown): AuthorMetadata['gender'] {
  if (!Array.isArray(claims)) return 'unknown';
  const typedClaims = claims as WikidataClaim[];
  const claim = typedClaims.find((entry) => entry?.rank === 'preferred') ?? typedClaims[0];
  const id = claim?.mainsnak?.datavalue?.value?.id;
  return id === 'Q6581097' ? 'male' : id === 'Q6581072' ? 'female' : 'unknown';
}

export function validateAuthorAnniversaryDescription(
  description: string,
  anniversary: AuthorAnniversary,
  gender: AuthorMetadata['gender'],
): string[] {
  const expected = anniversary.kind === 'birth'
    ? gender === 'male' ? 'Nato' : gender === 'female' ? 'Nata' : 'Nato/Nata'
    : gender === 'male' ? 'Scomparso' : gender === 'female' ? 'Scomparsa' : 'Scomparso/Scomparsa';
  const match = /^(Nato|Nata) in questo giorno nel (\d{4})\s*[,.:—-]/iu.exec(description);
  const deathMatch = /^(Scomparso|Scomparsa) in questa data nel (\d{4})\s*[,.:—-]/iu.exec(description);
  const actual = anniversary.kind === 'birth' ? match : deathMatch;
  const allowed = gender === 'unknown'
    ? anniversary.kind === 'birth' ? ['nato', 'nata'] : ['scomparso', 'scomparsa']
    : [expected.toLocaleLowerCase('it-IT')];
  return actual && actual[2] === anniversary.year && allowed.includes(actual[1].toLocaleLowerCase('it-IT'))
    ? []
    : [`la descrizione deve indicare "${expected} ${anniversary.kind === 'birth' ? 'in questo giorno' : 'in questa data'} nel ${anniversary.year}" per la figura verificata`];
}

function getSummaryLifeDates(description: unknown, extract: unknown): Pick<AuthorMetadata, 'birthDate' | 'deathDate'> {
  const summary = [description, extract]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');
  const match = /\b(\d{4})\s*[–—-]\s*(\d{4})\b/u.exec(summary);

  return {
    birthDate: match?.[1] ?? null,
    deathDate: match?.[2] ?? null,
  };
}

export function getAuthorAnniversary(dataIso: string, metadata: AuthorBiographicalMetadata | AuthorMetadata): AuthorAnniversary | null {
  const [, month, day] = dataIso.split('-');
  if (!month || !day) return null;

  const matchesDate = (date: string | null) => Boolean(
    date && new RegExp('^\\d{4}-' + month + '-' + day + '$', 'u').test(date),
  );

  if (matchesDate(metadata.birthDate)) {
    return { kind: 'birth', year: metadata.birthDate!.slice(0, 4) };
  }
  if (matchesDate(metadata.deathDate)) {
    return { kind: 'death', year: metadata.deathDate!.slice(0, 4) };
  }
  return null;
}

export async function getAuthorMetadata(nomeAutore: string): Promise<AuthorMetadata> {
  const emptyMetadata: AuthorMetadata = { imageUrl: null, birthDate: null, deathDate: null, gender: 'unknown' };
  if (!nomeAutore.trim()) return emptyMetadata;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AUTHOR_METADATA_TIMEOUT_MS);

  try {
    const encoded = encodeURIComponent(nomeAutore);
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`,
      {
        headers: { 'User-Agent': 'TaccuinoDelGiorno/1.0' },
        next: { revalidate: 86400 },
        signal: controller.signal,
      },
    );
    if (!res.ok) return emptyMetadata;

    const json = await res.json() as {
      thumbnail?: { source?: unknown };
      originalimage?: { source?: unknown };
      wikibase_item?: unknown;
      description?: unknown;
      extract?: unknown;
      title?: unknown;
    };
    const summaryDates = getSummaryLifeDates(json.description, json.extract);
    let birthDate = summaryDates.birthDate;
    let deathDate = summaryDates.deathDate;
    let gender: AuthorMetadata['gender'] = 'unknown';
    const wikidataId = typeof json.wikibase_item === 'string' && /^Q\d+$/u.test(json.wikibase_item) ? json.wikibase_item : null;
    const aliases = new Set<string>([nomeAutore.trim()]);
    if (typeof json.title === 'string') aliases.add(json.title.replace(/_/gu, ' '));

    if (wikidataId) {
      try {
        const wikidataRes = await fetch(
          `https://www.wikidata.org/wiki/Special:EntityData/${wikidataId}.json`,
          {
            headers: { 'User-Agent': 'TaccuinoDelGiorno/1.0' },
            next: { revalidate: 86400 },
            signal: controller.signal,
          },
        );
        if (wikidataRes.ok) {
          const wikidataJson = await wikidataRes.json() as {
            entities?: Record<string, {
              claims?: Record<string, unknown>;
              labels?: Record<string, { value?: unknown }>;
              aliases?: Record<string, { value?: unknown }[]>;
            }>;
          };
          const entity = wikidataJson.entities?.[wikidataId];
          const claims = entity?.claims;
          for (const value of [...Object.values(entity?.labels ?? {}), ...Object.values(entity?.aliases ?? {}).flat()]) {
            if (typeof value.value === 'string' && value.value.trim()) aliases.add(value.value.trim());
          }
          birthDate = getWikidataClaimDate(claims?.P569) ?? birthDate;
          deathDate = getWikidataClaimDate(claims?.P570) ?? deathDate;
          gender = getWikidataGender(claims?.P21);
        }
      } catch {
        // The Wikipedia summary fallback still gives us the portrait and, when available, the years.
      }
    }

    return {
      imageUrl: typeof json.thumbnail?.source === 'string'
        ? json.thumbnail.source
        : typeof json.originalimage?.source === 'string'
          ? json.originalimage.source
          : null,
      birthDate,
      deathDate,
      gender,
      wikidataId,
      aliases: [...aliases],
    };
  } catch {
    return emptyMetadata;
  } finally {
    clearTimeout(timeout);
  }
}
