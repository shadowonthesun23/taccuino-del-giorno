export type PoemRepairPayload = {
  testo: string;
  autore: string;
  fonte: string;
  nota: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parsePoemRepairPayload(value: unknown): PoemRepairPayload {
  if (!isRecord(value)
    || Object.keys(value).sort().join('|') !== 'autore|fonte|nota|testo'
    || Object.values(value).some((field) => typeof field !== 'string')) {
    throw new Error('Il repair poesia non contiene lo schema richiesto.');
  }
  return value as PoemRepairPayload;
}
