import { createWordSharePayload } from './word.ts';

// Exact read-only snapshot from /api/oggi?data=2026-10-05. No editorial note is shared.
export const DEV_WORD = createWordSharePayload({
  parola_giorno: {
    parola: 'Sodalità',
    definizione: 'Vincolo profondo di comunanza, amicizia e solidarietà che unisce persone capaci di riconoscersi compagne nello stesso cammino.',
    etimologia: 'Dal latino sodalitas, derivato da sodalis, «compagno, sodale». In origine indicava l’appartenenza a un’associazione o a una comunità; per estensione è diventata la comunanza che nasce dalla condivisione di ideali, responsabilità o destino.',
    esempio: 'La loro non era soltanto vicinanza: nella difficoltà avevano scoperto una sodalità capace di trasformare il cammino di ciascuno in un cammino comune.',
    nota: '',
  },
}, {
  date: '2026-10-05',
});

// Synthetic pagination stress fixture: only repetitions of the real saved text.
// It is explicitly identified as a technical fixture, never as a new daily record.
export const DEV_LONG_WORD = {
  ...DEV_WORD,
  definition: Array(6).fill(DEV_WORD.definition).join('\r\n\r\n'),
  etymology: Array(6).fill(DEV_WORD.etymology).join('\r\n\r\n'),
  example: Array(6).fill(DEV_WORD.example).join('\r\n\r\n'),
};

export const DEV_WORD_CASES = [
  { key: 'sodalita', label: 'Sodalità · 5 ottobre 2026', payload: DEV_WORD },
  { key: 'word-stress', label: 'Stress multipagina · ripetizioni del testo reale', payload: DEV_LONG_WORD },
] as const;
