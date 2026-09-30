import type { InstagramStyle } from './instagram';
import { INSTAGRAM_STYLES } from './instagram.ts';

export type InstagramDraft = { version: 1; text: string; thought: string; style: InstagramStyle; manual: boolean };
export const instagramDraftKey = (date: string) => `dayatlas-social-instagram-v1-${date}`;

export function parseInstagramDraft(value: string | null): InstagramDraft | null {
  try {
    const draft = JSON.parse(value || 'null');
    return draft?.version === 1 && typeof draft.text === 'string' && draft.text.length <= 20000
      && typeof draft.thought === 'string' && draft.thought.length <= 1000
      && INSTAGRAM_STYLES.includes(draft.style) && typeof draft.manual === 'boolean' ? draft : null;
  } catch { return null; }
}

export function updateInstagramDraftThought(draft: InstagramDraft, thought: string, automatic: string): InstagramDraft {
  return { ...draft, thought, text: draft.manual ? draft.text : automatic };
}
