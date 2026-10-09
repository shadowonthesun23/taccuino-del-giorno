import { getLegacyMuseumCuratorialDetails, type MuseumCuratorialDetail } from './museum-curatorial-archive.ts';

/** Opt-in development fixtures, never written to the archive or database. */
export function getMuseumObservationDemo(artworkId: string, imageUrl: string): MuseumCuratorialDetail[] {
  const base = getLegacyMuseumCuratorialDetails().find(detail => detail.artworkId === artworkId && detail.referenceImage.src === imageUrl);
  if (!base) return [];
  const points = artworkId === 'arcimboldo-lautomne-autumn'
    ? [[0.56, 0.37], [0.55, 0.16], [0.49, 0.75]]
    : artworkId === 'chase-gathering-autumn-flowers' ? [[0.64, 0.75], [0.23, 0.32]] : [];
  return points.map(([focusX, focusY], index) => ({
    ...base,
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    isPrimary: index === 0,
    title: `Esempio locale — punto ${index + 1}`,
    note: `Tappa dimostrativa ${index + 1} di ${points.length}. Questo testo serve soltanto a provare lo spostamento dello sguardo, l’iride e la pagina curatoriale; non è un approfondimento editoriale e non viene salvato. ${index === 1 ? 'La nota è volutamente più lunga per verificare il ricalcolo della pagina. Puoi tornare alla tappa precedente oppure proseguire senza riportare la camera alla vista della sala. Le coordinate di questo esempio appartengono solo alla prova locale, mentre le note pubblicate rimangono intatte.' : 'Usa i comandi del percorso per passare al particolare seguente.'}`,
    evidence: 'visual',
    translations: undefined,
    focus: { focusX, focusY, radiusX: 0.12, radiusY: 0.13 },
    irisRadii: { radiusX: 0.1, radiusY: 0.11 },
  }));
}
