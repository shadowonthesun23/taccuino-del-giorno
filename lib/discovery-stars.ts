import type { LanguageCode } from './types';

type LocalizedText = Record<LanguageCode, string>;
export interface DiscoveryStar {
  id: string;
  astronomicalName: string;
  names: LocalizedText;
  constellation: LocalizedText;
  hr: number;
  raHours: number;
  decDegrees: number;
  epoch: 2000;
  magnitude: number;
  /** Projected RA motion (cos(dec) * dRA/dt), in arcseconds/year, as in BSC V/50. */
  pmRaCosDecArcsecYear: number;
  pmDecArcsecYear: number;
  coordinateSourceUrl: string;
  nameSourceUrl: string;
  noteSourceUrl: string;
  asset: string;
  note: LocalizedText;
}

const text = (IT: string, EN: string, FR: string, DE: string, ES: string, PT: string): LocalizedText => ({ IT, EN, FR, DE, ES, PT });
const names = (name: string): LocalizedText => text(name, name, name, name, name, name);
const coordinateSourceUrl = 'https://cdsarc.cds.unistra.fr/ftp/V/50/catalog.gz';
const nameSourceUrl = 'https://iauarchive.eso.org/public/themes/naming_stars/';
const astrometry = { epoch: 2000, coordinateSourceUrl, nameSourceUrl } as const;

/** Six HR records checked directly against Yale BSC V/50 (5th revised ed.).
 * RA/Dec: J2000 equinox AND epoch, FK5. V magnitude is a catalog value,
 * not a live measurement (some of these stars are variable or multiple).
 * Artistic assets are symbolic, not stellar surface photographs.
 */
export const DISCOVERY_STARS: readonly DiscoveryStar[] = [
  {
    ...astrometry, id: 'sirius', astronomicalName: 'Sirius', hr: 2491,
    names: text('Sirio', 'Sirius', 'Sirius', 'Sirius', 'Sirio', 'Sírius'),
    constellation: text('Cane Maggiore', 'Canis Major', 'Grand Chien', 'Großer Hund', 'Can Mayor', 'Cão Maior'),
    raHours: 6.752472222222222, decDegrees: -16.71611111111111, magnitude: -1.46,
    pmRaCosDecArcsecYear: -0.553, pmDecArcsecYear: -1.205,
    asset: 'star-sirius.webp',
    note: text('«Ardente» in greco; in Egitto annunciava le piene del Nilo.', 'Greek for “scorching”; in Egypt it heralded the Nile flood.', '« Ardente » pour les Grecs ; son retour annonçait la crue du Nil.', 'Griechisch: «glühend». Ihre Rückkehr kündigte die Nilflut an.', '«Ardiente» en griego; en Egipto anunciaba la crecida del Nilo.', '«Ardente» para os gregos; seu retorno anunciava a cheia do Nilo.'),
    noteSourceUrl: 'https://supernova.eso.org/exhibition/images/0107_B_nile-flooding-CCfinal/?lang=en',
  },
  {
    ...astrometry, id: 'vega', astronomicalName: 'Vega', hr: 7001, names: names('Vega'),
    constellation: text('Lira', 'Lyra', 'Lyre', 'Leier', 'Lira', 'Lira'),
    raHours: 18.615638888888892, decDegrees: 38.78361111111111, magnitude: 0.03,
    pmRaCosDecArcsecYear: 0.202, pmDecArcsecYear: 0.286,
    asset: 'star-vega.webp',
    note: text('Nel nome arabo sopravvive un’aquila che scende in picchiata.', 'Its Arabic name preserves an eagle swooping down from the sky.', 'Son nom arabe garde le souvenir d’un aigle qui fond du ciel.', 'Im arabischen Namen lebt ein Adler im Sturzflug weiter.', 'Su nombre árabe conserva un águila que desciende en picado.', 'No nome árabe sobrevive uma águia que desce em mergulho.'),
    noteSourceUrl: 'https://iauarchive.eso.org/public/images/detail/ann22042r/',
  },
  {
    ...astrometry, id: 'arcturus', astronomicalName: 'Arcturus', hr: 5340,
    names: text('Arturo', 'Arcturus', 'Arcturus', 'Arktur', 'Arturo', 'Arcturo'),
    constellation: text('Boote', 'Boötes', 'Bouvier', 'Bärenhüter', 'Boyero', 'Boieiro'),
    raHours: 14.261027777777779, decDegrees: 19.1825, magnitude: -0.04,
    pmRaCosDecArcsecYear: -1.093, pmDecArcsecYear: -1.998,
    asset: 'star-arcturus.webp',
    note: text('Gli antichi Greci la chiamarono «guardiano dell’Orsa».', 'The ancient Greeks named it the “guardian of the Bear”.', 'Les Grecs anciens l’appelaient le « gardien de l’Ourse ».', 'Die alten Griechen nannten ihn den «Hüter des Bären».', 'Los antiguos griegos la llamaron «guardián de la Osa».', 'Os antigos gregos a chamaram de «guardião da Ursa».'),
    noteSourceUrl: 'https://divulgazione.uai.it/index.php/Nomi_delle_stelle#Bootes_.28Bovaro.29',
  },
  {
    ...astrometry, id: 'aldebaran', astronomicalName: 'Aldebaran', hr: 1457,
    names: text('Aldebaran', 'Aldebaran', 'Aldébaran', 'Aldebaran', 'Aldebarán', 'Aldebarã'),
    constellation: text('Toro', 'Taurus', 'Taureau', 'Stier', 'Tauro', 'Touro'),
    raHours: 4.5986666666666665, decDegrees: 16.509166666666665, magnitude: 0.85,
    pmRaCosDecArcsecYear: 0.063, pmDecArcsecYear: -0.190,
    asset: 'star-aldebaran.webp',
    note: text('Dall’arabo, «colei che segue»: in cielo insegue le Pleiadi.', 'Arabic for “the follower”: it trails the Pleiades across the sky.', 'De l’arabe, « celle qui suit » : elle poursuit les Pléiades.', 'Arabisch: «die Folgende». Sie folgt den Plejaden am Himmel.', 'Del árabe, «la que sigue»: persigue a las Pléyades en el cielo.', 'Do árabe, «a que segue»: acompanha as Plêiades no céu.'),
    noteSourceUrl: 'https://divulgazione.uai.it/index.php/Nomi_delle_stelle#Taurus_.28Toro.29',
  },
  {
    ...astrometry, id: 'antares', astronomicalName: 'Antares', hr: 6134,
    names: text('Antares', 'Antares', 'Antarès', 'Antares', 'Antares', 'Antares'),
    constellation: text('Scorpione', 'Scorpius', 'Scorpion', 'Skorpion', 'Escorpio', 'Escorpião'),
    raHours: 16.490111111111112, decDegrees: -26.431944444444447, magnitude: 0.96,
    pmRaCosDecArcsecYear: -0.010, pmDecArcsecYear: -0.020,
    asset: 'star-antares.webp',
    note: text('Il rosso la rese «rivale di Ares», il Marte dei Greci.', 'Its red hue made it the “rival of Ares”, the Greek Mars.', 'Son rouge en fit la « rivale d’Arès », le Mars des Grecs.', 'Ihr Rot machte sie zur «Rivalin des Ares», des griechischen Mars.', 'Su rojo la hizo «rival de Ares», el Marte de los griegos.', 'Seu vermelho a fez «rival de Ares», o Marte dos gregos.'),
    noteSourceUrl: 'https://www.si.edu/object/antares:saam_1980.36.13',
  },
  {
    ...astrometry, id: 'capella', astronomicalName: 'Capella', hr: 1708,
    names: names('Capella'),
    constellation: text('Auriga', 'Auriga', 'Cocher', 'Fuhrmann', 'Auriga', 'Cocheiro'),
    raHours: 5.2781666666666665, decDegrees: 45.99805555555556, magnitude: 0.08,
    pmRaCosDecArcsecYear: 0.076, pmDecArcsecYear: -0.425,
    asset: 'star-capella.webp',
    note: text('È la «capretta» latina: tre stelle vicine sono i Capretti.', 'Latin for “little goat”, with three nearby stars called the Kids.', 'La « petite chèvre » latine côtoie trois étoiles, les Chevreaux.', 'Das lateinische «Zicklein» steht neben drei Sternen, den «Kids».', 'La «cabrita» latina tiene cerca tres estrellas, los Cabritos.', 'A «cabrita» latina tem perto três estrelas, os Cabritinhos.'),
    noteSourceUrl: 'https://science.nasa.gov/resource/whats-up-february-2023-skywatching-tips-from-nasa/',
  },
];
