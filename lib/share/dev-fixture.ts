import { createPoemSharePayload } from './poem.ts';

// Read-only snapshot from /api/oggi?data=2026-10-05, including its editorial note.
// Keeping it local makes the preview independent of live data and generation services.
export const DEV_POEM = createPoemSharePayload({
  poesia: {
    autore: 'Rabindranath Tagore',
    fonte: 'Gitanjali, 36 (1916)',
    testo: 'Questa è la mia preghiera, Signore: colpisci alla radice la povertà del mio cuore.\nDammi la forza di portare con leggerezza le mie gioie e i miei dolori.\nDammi la forza di rendere fecondo il mio amore nel servizio.\nDammi la forza di non rinnegare mai il povero né piegarmi davanti alla forza insolente.\nDammi la forza di levare la mente al di sopra delle piccole cose quotidiane.\nE dammi la forza di consegnare con amore la mia forza alla tua volontà.',
    nota: 'Tagore porta sul piano spirituale ciò che Diderot affida all’arte e alla coscienza morale: non distogliere lo sguardo da chi soffre e trasformare la sensibilità in azione. La richiesta di rendere «fecondo il mio amore nel servizio» e di non rinnegare il povero sviluppa, in un’altra cultura e in un’altra epoca, la stessa esigenza di responsabilità verso l’altro.',
  },
}, {
  date: '2026-10-05', title: 'Gitanjali, 36',
  url: 'https://dayatlas.vercel.app/?data=2026-10-05#poesia',
});

export function isSharePreviewEnabled(): boolean {
  return process.env.NODE_ENV === 'development';
}
