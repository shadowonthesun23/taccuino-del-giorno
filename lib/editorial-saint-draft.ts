import type { ManualDayContent } from './manual-day';

export type EditorialSaintDraft = ManualDayContent['santi'];
export const MAX_EDITORIAL_SAINTS = 4;

export function emptyEditorialSaint(): EditorialSaintDraft[number] {
  return { nome: '', ruolo: '', anni: '', biografia: '' };
}

export function addEditorialSaint(saints: EditorialSaintDraft): EditorialSaintDraft {
  return saints.length >= MAX_EDITORIAL_SAINTS ? saints : [...saints, emptyEditorialSaint()];
}

export function updateEditorialSaint(
  saints: EditorialSaintDraft,
  index: number,
  field: keyof EditorialSaintDraft[number],
  value: string,
): EditorialSaintDraft {
  return saints.map((saint, saintIndex) => saintIndex === index ? { ...saint, [field]: value } : saint);
}

export function removeEditorialSaint(saints: EditorialSaintDraft, index: number): EditorialSaintDraft {
  return saints.filter((_, saintIndex) => saintIndex !== index);
}
