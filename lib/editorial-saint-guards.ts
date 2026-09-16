import type { VaticanSaintCandidate } from './vatican-saints.ts';

type GeneratedSaint = { source_saint_id: string; ruolo: string; anni: string; biografia: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isValidGeneratedSaintPayload(value: unknown): value is GeneratedSaint[] {
  return Array.isArray(value) && value.length >= 1 && value.every((saint) => isRecord(saint)
    && Object.keys(saint).sort().join('|') === 'anni|biografia|ruolo|source_saint_id'
    && typeof saint.source_saint_id === 'string' && /^S0[1-3]$/u.test(saint.source_saint_id)
    && typeof saint.ruolo === 'string' && typeof saint.anni === 'string' && typeof saint.biografia === 'string');
}

export function resolveGeneratedSaints(value: unknown, candidates: VaticanSaintCandidate[]) {
  if (!isValidGeneratedSaintPayload(value)) throw new Error('Payload santi non valido.');
  return value.map((saint) => {
    const candidate = candidates.find((item) => item.id === saint.source_saint_id);
    if (!candidate) throw new Error(`ID santo sconosciuto: ${saint.source_saint_id}`);
    return { nome: candidate.title, ruolo: saint.ruolo, anni: saint.anni, biografia: saint.biografia };
  });
}
