import type { MuseumObservationFocus } from './museum-guided-camera.ts';

export interface MuseumGuidedObservation {
  id?: string;
  artworkId: string;
  title: string;
  note: string;
  evidence: 'documented' | 'visual';
  sourceLabel: string;
  sourceUrl: string;
  sources?: Array<{ label: string; url: string }>;
  focus: MuseumObservationFocus;
  /** Optional visual ellipse, contained in the focus bounds used by the camera. */
  irisRadii?: Pick<MuseumObservationFocus, 'radiusX' | 'radiusY'>;
  /** Only translations authored and reviewed by a curator are exposed here. */
  translations?: Partial<Record<'IT' | 'EN' | 'FR' | 'DE' | 'ES' | 'PT', { title?: string; note?: string }>>;
  referenceImage: { src: string; width: number; height: number; sha256?: string };
}

/** Verified metadata aliases, not a general relaxation of crop validation.
 * Bruegel's WebP is byte-identical to b884ab5 (2026-09-13), before the
 * 2026-10-10 curator records declared its height as 1766 instead of 1737.
 * Focus/iris coordinates are normalized on that same, unchanged source.
 * The regression test binds this exception to the versioned asset digest. */
export const MUSEUM_OBSERVATION_REFERENCE_COMPATIBILITY = [
  {
    src: '/images/seasonal/bruegel-return-herd.webp',
    recordedWidth: 2400,
    recordedHeight: 1766,
    naturalWidth: 2400,
    naturalHeight: 1737,
    sha256: '24e9f87b13742d5ed12194e09d6877000987ca9dce0613600352739a8840f193',
  },
] as const;

/**
 * The curator reference may describe the intended master dimensions while a
 * lossless web export differs by a few pixels. Keep coordinates usable only
 * when the same source is loaded and its aspect ratio still matches closely.
 */
export function isMuseumObservationReferenceImageReady(
  reference: MuseumGuidedObservation['referenceImage'],
  loaded: { src: string; naturalWidth: number; naturalHeight: number },
): boolean {
  if (loaded.src !== reference.src
    || !Number.isFinite(reference.width) || !Number.isFinite(reference.height)
    || !Number.isFinite(loaded.naturalWidth) || !Number.isFinite(loaded.naturalHeight)
    || reference.width <= 0 || reference.height <= 0 || loaded.naturalWidth <= 0 || loaded.naturalHeight <= 0) return false;

  const verifiedAlias = MUSEUM_OBSERVATION_REFERENCE_COMPATIBILITY.some(alias =>
    reference.src === alias.src
    && reference.width === alias.recordedWidth && reference.height === alias.recordedHeight
    && loaded.naturalWidth === alias.naturalWidth && loaded.naturalHeight === alias.naturalHeight
    && (!reference.sha256 || reference.sha256 === alias.sha256));
  if (verifiedAlias) return true;

  const referenceRatio = reference.width / reference.height;
  const loadedRatio = loaded.naturalWidth / loaded.naturalHeight;
  return Math.abs(loadedRatio / referenceRatio - 1) <= 0.01;
}

/** Local prototype data. Pixel measurements were made on these actual WebPs. */
export const MUSEUM_GUIDED_OBSERVATIONS: Readonly<Record<string, MuseumGuidedObservation>> = {
  'chase-gathering-autumn-flowers': {
    artworkId: 'chase-gathering-autumn-flowers',
    title: 'Accanto al parasole',
    note: 'In primo piano, una bambina siede nell’erba accanto a un parasole verde chiaro. Il vestito bianco, il cappellino e una macchia gialla sul grembo emergono fra le pennellate del prato. Davanti a lei compare un secchiello rosso; poco più indietro, un carretto arancione. Sono particolari descritti anche dalla National Gallery of Art nella presentazione visiva dell’opera.',
    evidence: 'documented',
    sourceLabel: 'National Gallery of Art',
    sourceUrl: 'https://www.nga.gov/artworks/157922-gathering-autumn-flowers',
    focus: { focusX: 1540 / 2400, focusY: 990 / 1307, radiusX: 400 / 2400, radiusY: 290 / 1307 },
    irisRadii: { radiusX: 330 / 2400, radiusY: 290 / 1307 },
    referenceImage: {
      src: '/images/seasonal/chase-gathering-autumn-flowers.webp', width: 2400, height: 1307,
      sha256: '2f6c0e4935973755843361cfc8deecdad2895409c222e3952ec61cd2f8623887',
    },
  },
  'millet-haystacks-autumn': {
    artworkId: 'millet-haystacks-autumn',
    title: 'Il gregge, dopo il raccolto',
    note: 'Una pecora china nell’erba porta lo sguardo al gregge in primo piano. Il Metropolitan Museum descrive questo momento dopo il raccolto: le spigolatrici si sono allontanate e le pecore restano a pascolare. La scheda segnala anche la stesura libera dell’ultimo Millet, con il disegno preparatorio ancora visibile soprattutto nei contorni dei covoni e degli animali.',
    evidence: 'documented',
    sourceLabel: 'The Metropolitan Museum of Art',
    sourceUrl: 'https://www.metmuseum.org/art/collection/search/437097',
    focus: { focusX: 1365 / 2400, focusY: 1475 / 1874, radiusX: 280 / 2400, radiusY: 265 / 1874 },
    referenceImage: {
      src: '/images/seasonal/millet-haystacks-autumn.webp', width: 2400, height: 1874,
      sha256: '35da86e3bfb354df6084c38231083dec9e5a3987495c5254d8a6dd5b153c6b62',
    },
  },
  'arcimboldo-lautomne-autumn': {
    artworkId: 'arcimboldo-lautomne-autumn',
    title: 'L’orecchio, un fungo',
    note: 'Nella zona dell’orecchio, un fungo disposto di taglio mostra le lamelle chiare, raccolte attorno a un piccolo centro tondeggiante. Il margine rossastro risalta fra gli acini scuri e il frutto rosato della guancia. Qui osserviamo soltanto la forma visibile nell’immagine: la scheda del Louvre documenta l’opera e le sue teste composte, senza attribuire un significato specifico a questo particolare.',
    evidence: 'visual',
    sourceLabel: 'Musée du Louvre',
    sourceUrl: 'https://collections.louvre.fr/ark:/53355/cl010065017',
    focus: { focusX: 1100 / 1959, focusY: 895 / 2400, radiusX: 200 / 1959, radiusY: 245 / 2400 },
    referenceImage: {
      src: '/images/seasonal/arcimboldo-lautomne-autumn.webp', width: 1959, height: 2400,
      sha256: '9d46d4ab861a433342cfffa548a46cb511075fbcdd9c2bdd534df25b6edfe56b',
    },
  },
};

/** An editor replacement/crop needs its own measured coordinates. */
export function getMuseumGuidedObservation(artworkId?: string, imageUrl?: string): MuseumGuidedObservation | undefined {
  if (!artworkId || !Object.hasOwn(MUSEUM_GUIDED_OBSERVATIONS, artworkId)) return undefined;
  const detail = MUSEUM_GUIDED_OBSERVATIONS[artworkId];
  return detail?.referenceImage.src === imageUrl ? detail : undefined;
}
