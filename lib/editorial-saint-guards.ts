import type { VaticanSaintCandidate } from './vatican-saints.ts';

type GeneratedSaint = { source_saint_id: string; ruolo: string; anni: string; biografia: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function getSaintDisplayName(title: string, role: string): string {
  const normalizedTitle = title.replace(/\s+/gu, ' ').trim();
  const normalizedRole = role.replace(/\s+/gu, ' ').trim();
  if (!normalizedTitle) return '';

  if (normalizedRole) {
    const escapedRole = normalizedRole.replace(/[.*+?^$()|[\]\\]/gu, '\\function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
');
    const roleSuffix = new RegExp(`\\s*,\\s*${escapedRole}\\s*import type { VaticanSaintCandidate } from './vatican-saints.ts';

type GeneratedSaint = { source_saint_id: string; ruolo: string; anni: string; biografia: string };

, 'iu');
    if (roleSuffix.test(normalizedTitle)) {
      return normalizedTitle.replace(roleSuffix, '').trim();
    }
  }

  if (/^(?:san|santo|santa|beato|beata|venerabile|servo di dio|serva di dio)\b/iu.test(normalizedTitle)) {
    return normalizedTitle.split(',')[0]?.trim() || normalizedTitle;
  }

  return normalizedTitle;
}

export function isValidGeneratedSaintPayload(value: unknown, sourceAvailable: boolean): value is GeneratedSaint[] {
  if (!Array.isArray(value)) return false;
  if (!sourceAvailable) return value.length === 0;
  return value.length >= 1 && value.every((saint) => isRecord(saint)
    && Object.keys(saint).sort().join('|') === 'anni|biografia|ruolo|source_saint_id'
    && typeof saint.source_saint_id === 'string' && /^S0[1-3]$/u.test(saint.source_saint_id)
    && typeof saint.ruolo === 'string' && typeof saint.anni === 'string' && typeof saint.biografia === 'string');
}

export function isValidResolvedSaintList(value: unknown, sourceAvailable: boolean): boolean {
  return Array.isArray(value) && (!sourceAvailable || value.length > 0);
}

export function resolveGeneratedSaints(
  value: unknown,
  candidates: VaticanSaintCandidate[],
  sourceAvailable: boolean,
) {
  if (!isValidGeneratedSaintPayload(value, sourceAvailable)) throw new Error('Payload santi non valido.');
  if (!sourceAvailable) return [];
  const primary = candidates[0];
  const saint = value[0];
  if (!primary || !saint) throw new Error('Santo principale Vatican non disponibile.');
  return [{ nome: getSaintDisplayName(primary.title, saint.ruolo), ruolo: saint.ruolo, anni: saint.anni, biografia: saint.biografia }];
}
