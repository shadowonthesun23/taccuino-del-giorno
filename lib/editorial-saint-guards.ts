import type { VaticanSaintCandidate } from './vatican-saints.ts';

type GeneratedSaint = {
  source_saint_id: string;
  ruolo?: string;
  anni?: string;
  biografia?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
}

function getRoleFromTitle(title: string): string {
  const normalized = title.replace(/\s+/gu, ' ').trim();
  const comma = normalized.indexOf(',');
  return comma >= 0 ? normalized.slice(comma + 1).trim() : '';
}

export function getSaintDisplayName(title: string, role: string): string {
  const normalizedTitle = title.replace(/\s+/gu, ' ').trim();
  const normalizedRole = role.replace(/\s+/gu, ' ').trim();
  if (!normalizedTitle) return '';

  if (normalizedRole) {
    const separatorIndex = normalizedTitle.lastIndexOf(', ');
    if (separatorIndex >= 0) {
      const suffix = normalizedTitle.slice(separatorIndex + 2).trim();
      if (suffix.localeCompare(normalizedRole, 'it', { sensitivity: 'base' }) === 0) {
        return normalizedTitle.slice(0, separatorIndex).trim();
      }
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
  if (value.length === 0) return true;

  const ids = new Set<string>();
  return value.every((saint) => {
    if (!isRecord(saint)) return false;
    const id = typeof saint.source_saint_id === 'string' ? saint.source_saint_id : '';
    if (!/^S0[1-3]$/u.test(id) || ids.has(id)) return false;
    ids.add(id);
    for (const field of ['ruolo', 'anni', 'biografia'] as const) {
      if (field in saint && typeof saint[field] !== 'string') return false;
    }
    return Object.keys(saint).every((key) => ['source_saint_id', 'ruolo', 'anni', 'biografia'].includes(key));
  });
}

export function isValidResolvedSaintList(value: unknown, _sourceAvailable: boolean): boolean {
  return Array.isArray(value);
}

export function resolveGeneratedSaints(
  value: unknown,
  candidates: VaticanSaintCandidate[],
  sourceAvailable: boolean,
) {
  if (!sourceAvailable) return [];
  const primary = candidates[0];
  if (!primary) return [];

  const entries = Array.isArray(value) ? value.filter(isRecord) : [];
  const saint = entries.find((entry) => entry.source_saint_id === 'S01');
  const role = text(saint?.ruolo) || getRoleFromTitle(primary.title);
  const years = text(saint?.anni);
  const biography = text(saint?.biografia) || text(primary.summary);

  return [{
    nome: getSaintDisplayName(primary.title, role),
    ruolo: role,
    anni: years,
    biografia: biography,
  }];
}
