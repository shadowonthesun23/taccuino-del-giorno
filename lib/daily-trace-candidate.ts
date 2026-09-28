import type { DailyTraceCandidate, DailyTraceProvider, DailyTraceRelevanceLevel } from '@/lib/types';

export type DailyTraceCandidateRejection = 'invalid-record' | 'unsupported-provider' | 'missing-title' | 'missing-id' | 'unsafe-image-url' | 'missing-source-page' | 'incompatible-rights';

export type DailyTraceCandidateNormalization =
  | { candidate: DailyTraceCandidate; rejectionReason: null }
  | { candidate: null; rejectionReason: DailyTraceCandidateRejection };

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim().slice(0, maxLength) : '';
}

function safeHttpsUrl(value: unknown): string {
  const candidate = text(value, 2_000);
  if (!candidate) return '';
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function relevanceLevel(value: unknown): DailyTraceRelevanceLevel | undefined {
  return value === 'exact-date' || value === 'event' || value === 'year' || value === 'person' || value === 'theme'
    ? value
    : undefined;
}

export function isReusableCommonsLicense(value: string): boolean {
  const normalized = value.normalize('NFKC').toLocaleLowerCase('en').replace(/[–—]/gu, '-');
  if (!normalized || /\b(?:nc|nd)\b|non.?commercial|no.?derivatives|all rights reserved|unknown/u.test(normalized)) return false;
  if (/public domain|domaine public|public domain mark|\bcc0\b/u.test(normalized)) return true;
  return /\bcc[- ]by(?:-sa| sa)?(?:\s|$|[-\d])/u.test(normalized)
    || /creativecommons\s+attribution(?:\s+share alike)?/u.test(normalized);
}

export function normalizeDailyTraceCandidate(value: unknown): DailyTraceCandidateNormalization {
  if (!record(value)) return { candidate: null, rejectionReason: 'invalid-record' };
  const provider = value.provider === 'gallica' || value.provider === 'europeana' || value.provider === 'commons'
    ? value.provider as DailyTraceProvider
    : null;
  if (!provider) return { candidate: null, rejectionReason: 'unsupported-provider' };
  const title = text(value.title, 240);
  if (!title) return { candidate: null, rejectionReason: 'missing-title' };
  const id = text(value.id, 400);
  if (!id) return { candidate: null, rejectionReason: 'missing-id' };
  const imageUrl = safeHttpsUrl(value.imageUrl);
  if (!imageUrl) return { candidate: null, rejectionReason: 'unsafe-image-url' };
  const linkUrl = safeHttpsUrl(value.linkUrl);
  const provenance = safeHttpsUrl(value.provenance);
  const rights = text(value.rights, 320);
  const normalizedRelevanceLevel = relevanceLevel(value.relevanceLevel);
  if (provider === 'commons') {
    if (!linkUrl || !provenance) return { candidate: null, rejectionReason: 'missing-source-page' };
    if (!isReusableCommonsLicense(rights)) return { candidate: null, rejectionReason: 'incompatible-rights' };
  }
  return {
    rejectionReason: null,
    candidate: {
      enabled: true,
      title,
      type: text(value.type, 120),
      dateLabel: text(value.dateLabel, 120),
      source: text(value.source, 240),
      description: text(value.description, 1_000),
      imageUrl,
      linkUrl,
      linkLabel: text(value.linkLabel, 120),
      credit: text(value.credit, 240),
      id,
      provider,
      rights,
      relevanceReason: text(value.relevanceReason, 320),
      ...(normalizedRelevanceLevel ? { relevanceLevel: normalizedRelevanceLevel } : {}),
      provenance,
    },
  };
}
