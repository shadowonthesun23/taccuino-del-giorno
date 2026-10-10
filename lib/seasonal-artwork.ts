import { getSeasonalArtworkStorageUrl, isSeasonalArtworkStoragePath } from './seasonal-artwork-storage.ts';
import { getSeason } from './date-utils.ts';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONAL_ARTWORK_SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const satisfies readonly SeasonId[];

export type SeasonalArtworkLinkKind = 'museum' | 'source';
export type SeasonalArtworkTone = 'bright' | 'balanced' | 'dense';

export interface SeasonalArtwork {
  id: string;
  title: string;
  ticketTitle: string;
  year: string;
  artist: string;
  collection: string;
  medium: string;
  imageUrl: string;
  sourceUrl: string;
  linkKind: SeasonalArtworkLinkKind;
  revealPosition: string;
  postcardPosition?: string;
  ticketAlignment: 'xMinYMin' | 'xMidYMin' | 'xMaxYMin' | 'xMinYMid' | 'xMidYMid' | 'xMaxYMid' | 'xMinYMax' | 'xMidYMax' | 'xMaxYMax';
  tone: SeasonalArtworkTone;
  /** Optional explicit provenance fields for the curator overlay. */
  museumUrl?: string;
  imageSourceUrl?: string;
  sourceLicenseStatus?: string;
  storagePath?: string;
  storageOriginalName?: string;
  storageByteSize?: number;
  storageWidth?: number;
  storageHeight?: number;
  season?: SeasonId;
  active?: boolean;
}

export interface SeasonalArtworkMetadataOverride {
  active?: boolean;
  title?: string;
  artist?: string;
  year?: string;
  collection?: string;
  medium?: string;
  museumUrl?: string | null;
  imageSourceUrl?: string | null;
  sourceLicenseStatus?: string;
  storagePath?: string | null;
  storageOriginalName?: string;
  storageByteSize?: number;
  storageWidth?: number;
  storageHeight?: number;
  season?: SeasonId;
  ticketTitle?: string;
  revealPosition?: string;
  postcardPosition?: string;
  ticketAlignment?: SeasonalArtwork['ticketAlignment'];
  tone?: SeasonalArtworkTone;
}

export interface SeasonalArtworkPeriodOverride {
  id: string;
  start?: string | null;
  end?: string | null;
  artworkIds?: string[];
}

export interface SeasonalArtworkConfig {
  artworks: Record<string, SeasonalArtworkMetadataOverride>;
  periods: Partial<Record<SeasonId, SeasonalArtworkPeriodOverride[]>>;
}

export interface SeasonalArtworkPeriod {
  id: string;
  label: string;
  start: string | null;
  end: string | null;
  artworkIds: readonly string[];
}

export interface SeasonalArtworkCollectionPeriod extends SeasonalArtworkPeriod {
  artworks: SeasonalArtwork[];
  activeCount: number;
}

export interface SeasonalArtworkCollection {
  season: SeasonId;
  artworks: SeasonalArtwork[];
  periods: SeasonalArtworkCollectionPeriod[];
}

export const EMPTY_SEASONAL_ARTWORK_CONFIG: SeasonalArtworkConfig = {
  artworks: {},
  periods: {},
};

export function removeUploadedArtworkConfig(
  current: SeasonalArtworkConfig,
  artworkId: string,
): SeasonalArtworkConfig {
  const remainingArtworks = Object.fromEntries(
    Object.entries(current.artworks).filter(([id]) => id !== artworkId),
  ) as SeasonalArtworkConfig['artworks'];
  const periods = Object.fromEntries(
    Object.entries(current.periods).map(([season, seasonPeriods]) => [
      season,
      seasonPeriods?.map((period) => ({
        ...period,
        ...(period.artworkIds ? { artworkIds: period.artworkIds.filter((id) => id !== artworkId) } : {}),
      })),
    ]),
  ) as SeasonalArtworkConfig['periods'];
  return { ...current, artworks: remainingArtworks, periods };
}

export const SEASONAL_ARTWORKS: Partial<Record<SeasonId, readonly SeasonalArtwork[]>> = {
  spring: [
    {
      id: 'botticelli-primavera',
      title: 'Primavera',
      ticketTitle: 'primavera',
      year: 'circa 1480',
      artist: 'Sandro Botticelli',
      collection: 'Gallerie degli Uffizi, Firenze',
      medium: 'Tempera grassa su tavola',
      imageUrl: '/images/seasonal/botticelli-primavera.webp',
      sourceUrl: 'https://www.uffizi.it/opere/botticelli-primavera',
      linkKind: 'museum',
      revealPosition: 'center center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
  ],
  summer: [
    {
      id: 'van-gogh-wheat-field-cypresses',
      title: 'Campo di grano con cipressi',
      ticketTitle: 'campo di grano con cipressi',
      year: '1889',
      artist: 'Vincent van Gogh',
      collection: 'The Metropolitan Museum of Art, New York',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/van-gogh-wheat-field-cypresses.webp',
      sourceUrl: 'https://www.metmuseum.org/art/collection/search/436535',
      linkKind: 'museum',
      revealPosition: 'center center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
    {
      id: 'van-gogh-summer-evening',
      title: 'Sera d’estate ad Arles',
      ticketTitle: 'sera d’estate ad arles',
      year: '1888',
      artist: 'Vincent van Gogh',
      collection: 'Kunst Museum Winterthur, Svizzera',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/van-gogh-summer-evening.webp',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Van_Gogh_-_Sommerabend.jpeg',
      linkKind: 'source',
      revealPosition: 'center center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
    {
      id: 'renoir-summer-landscape',
      title: 'Paesaggio estivo',
      ticketTitle: 'paesaggio estivo',
      year: '1875',
      artist: 'Pierre-Auguste Renoir',
      collection: 'Museo Nacional Thyssen-Bornemisza, Madrid',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/renoir-woman-parasol-garden.webp',
      sourceUrl: 'https://www.museothyssen.org/en/collection/artists/renoir-pierre-auguste/woman-parasol-garden',
      linkKind: 'museum',
      revealPosition: '48% 15%',
      ticketAlignment: 'xMidYMin',
      tone: 'bright',
    },
    {
      id: 'adie-floral-garden-steps',
      title: 'Steps through a floral garden',
      ticketTitle: 'steps through a floral garden',
      year: 'senza data',
      artist: 'Edith Helena Adie',
      collection: 'Collezione privata',
      medium: 'Acquerello su carta',
      imageUrl: '/images/seasonal/adie-floral-garden-steps.webp',
      sourceUrl: 'https://www.ebay.com/itm/224428114677',
      linkKind: 'source',
      revealPosition: 'center center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'bruegel-harvesters',
      title: 'I mietitori',
      ticketTitle: 'i mietitori',
      year: '1565',
      artist: 'Pieter Bruegel il Vecchio',
      collection: 'The Metropolitan Museum of Art, New York',
      medium: 'Olio su tavola',
      imageUrl: '/images/seasonal/bruegel-harvesters.webp',
      sourceUrl: 'https://www.metmuseum.org/art/collection/search/435809',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'constable-flatford-mill',
      title: 'Il Mulino di Flatford',
      ticketTitle: 'il mulino di flatford',
      year: '1816',
      artist: 'John Constable',
      collection: 'Tate Gallery, Londra',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/constable-flatford.webp',
      sourceUrl: 'https://www.tate.org.uk/art/artworks/constable-flatford-mill-scene-on-a-navigable-river-n01273',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'monet-papaveri',
      title: 'I papaveri di Vetheuil',
      ticketTitle: 'i papaveri di vetheuil',
      year: '1873',
      artist: 'Claude Monet',
      collection: 'Musée d\'Orsay, Parigi',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/monet-papaveri.webp',
      sourceUrl: 'https://www.musee-orsay.fr/it/opere/coquelicots-1010',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
    {
      id: 'fuller-golden-hour',
      title: 'The Golden Hour',
      ticketTitle: 'the golden hour',
      year: '1905',
      artist: 'Florence Fuller',
      collection: 'National Gallery of Australia, Canberra',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/fuller-golden-hour.webp',
      sourceUrl: 'https://nga.gov.au/on-demand/florence-fuller-a-golden-hour-c1905/',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
     {
      id: 'kandinsky-studio-carrozza',
      title: 'Kallmünz Studio naturale per la carrozza gialla',
      ticketTitle: 'kallmünz studio naturale per la carrozza gialla',
      year: '1903',
      artist: 'Wassily Kandinsky',
      collection: 'National Gallery of Australia, Canberra',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/kandinsky-studio-carrozza.webp',
      sourceUrl: 'https://www.meisterdrucke.it/stampe-d-arte/Wassily-Kandinsky/1343912/Kallm%C3%BCnz-%E',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
     {
      id: 'edward-hopper-risacca',
      title: 'Risacca',
      ticketTitle: 'risacca',
      year: '1939',
      artist: 'Edward Hopper',
      collection: 'National Gallery of Art, Washington',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/edward-hopper-risacca.webp',
      sourceUrl: 'https://www.nga.gov/artworks/131206-ground-swell',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'bright',
    },
     {
      id: 'vernet-summer-evening',
      title: 'Summer evening, landscape in Italy',
      ticketTitle: 'summer evening, landscape in italy',
      year: '1773',
      artist: 'Joseph Vernet',
      collection: 'The National Museum of Western Art, Tokyo',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/vernet-summer-evening.webp',
      sourceUrl: 'https://collection.nmwa.go.jp/en/P.1988-0002.html',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
     {
      id: 'friedrich-estate',
      title: 'L\'estate',
      ticketTitle: 'L\'estate',
      year: '1807',
      artist: 'Caspar David Friedrich',
      collection: 'Neue Pinakothek, Monaco di Baviera',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/friedrich-estate.webp',
      sourceUrl: 'https://www.sammlung.pinakothek.de/en/artwork/8eGVjAYGWQ',
      linkKind: 'museum',
      revealPosition: '56% bottom',
      ticketAlignment: 'xMidYMax',
      tone: 'balanced',
    },
    {
      id: 'sisley-estate-bougival',
      title: 'Estate a Bougival',
      ticketTitle: 'estate a bougival',
      year: '1876',
      artist: 'Alexandre-Emile Sisley',
      collection: 'Stiftung Sammlung E. G. Bührle, Zurigo',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/sisley-estate-bougival.webp',
      sourceUrl: 'https://buehrle.ch/en/artworks/summer-at-argenteuil-summer-at-bougival/',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
    {
      id: 'homer-breezing-up',
      title: 'Breezing Up (A Fair Wind)',
      ticketTitle: 'breezing up (a fair wind)',
      year: '1876',
      artist: 'Winslow Homer',
      collection: 'National Gallery of Art, Washington',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/homer-breezing-up.webp',
      sourceUrl: 'https://www.nga.gov/artworks/30228-breezing-fair-wind',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'koekkoek-summer-day-dutch',
      title: 'A summer\'s day on a Dutch river',
      ticketTitle: 'A summer\'s day on a Dutch river',
      year: '1865',
      artist: 'Hermanus Koekkoek',
      collection: 'Collezione privata',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/koekkoek-summer-day-dutch.webp',
      sourceUrl: 'https://www.christies.com/en/lot/lot-5847889',
      linkKind: 'source',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'bright',
    },
    {
      id: 'klimt-cottage-garden',
      title: 'Giardino di fiori',
      ticketTitle: 'Giardino di fiori',
      year: '1907',
      artist: 'Gustav Klimt',
      collection: 'Collezione privata',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/klimt-cottage-garden.webp',
      sourceUrl: 'https://www.sothebys.com/en/auctions/ecatalogue/2017/impressionist-modern-art-evening-sale-l17002/lot.11.html',
      linkKind: 'source',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
     {
      id: 'sisley-ponte-moret',
      title: 'Il ponte di Moret',
      ticketTitle: 'Il ponte di Moret',
      year: '1885',
      artist: 'Alfred Sisley',
      collection: 'Musee d\'Orsay, Parigi',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/sisley-ponte-moret.webp',
      sourceUrl: 'https://www.musee-orsay.fr/it/opere/pont-de-moret-effet-dorage-71058',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'godward-dolce-far-niente',
      title: 'Dolce Far Niente',
      ticketTitle: 'Dolce Far Niente',
      year: '1904',
      artist: 'John William Godward',
      collection: 'Collezione Privata',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/godward-dolce-far-niente.webp',
      sourceUrl: 'https://web.archive.org/web/20190808055855/http://www.the-athenaeum.org/art/detail.php?ID=128809',
      linkKind: 'source',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
    {
      id: 'monet-ninfee',
      title: 'Ninfee',
      ticketTitle: 'Ninfee',
      year: '1906',
      artist: 'Claude Monet',
      collection: 'Art Institute di Chicago',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/monet-ninfee.webp',
      sourceUrl: 'https://www.artic.edu/artworks/16568/water-lilies',
      linkKind: 'museum',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'sohlberg-notte-destate',
      title: 'Notte d\'estate',
      ticketTitle: 'Notte d\'estate',
      year: '1899',
      artist: 'Harald Sohlberg',
      collection: 'Museo Nazionale di Oslo',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/sohlberg-notte-destate.webp',
      sourceUrl: 'https://www.nasjonalmuseet.no/en/collection/object/NG.M.00525',
      linkKind: 'museum',
      revealPosition: 'center bottom',
      ticketAlignment: 'xMidYMid',
      tone: 'dense',
    },
    {
      id: 'tuxen-sommerdag-skagen',
      title: 'Un giorno d\'estate a Skagen Sønderstrand',
      ticketTitle: 'un giorno d\'estate a skagen sønderstrand',
      year: '1909',
      artist: 'Laurits Tuxen',
      collection: 'Collezione privata',
      medium: 'Olio su tela',
      imageUrl: '/images/seasonal/tuxen-sommerdag-skagen.webp',
      sourceUrl: '',
      linkKind: 'source',
      revealPosition: '56% center',
      ticketAlignment: 'xMidYMid',
      tone: 'balanced',
    },
  ],
  autumn: [
    {
      "id": "halle-vendanges-automne",
      "title": "Les Vendanges ou l’Automne",
      "ticketTitle": "les vendanges ou l’automne",
      "year": "1776",
      "artist": "Noël Hallé",
      "collection": "Château de Versailles, Petit Trianon",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/halle-vendanges-automne.webp",
      "sourceUrl": "https://pop.culture.gouv.fr/notice/joconde/000PE011716",
      "linkKind": "museum",
      "revealPosition": "50% 42%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "goya-vendimia-otono",
      "title": "La vendimia o El Otoño",
      "ticketTitle": "la vendimia o el otoño",
      "year": "1786",
      "artist": "Francisco de Goya",
      "collection": "Museo Nacional del Prado, Madrid",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/goya-vendimia-otono.webp",
      "sourceUrl": "https://www.museodelprado.es/coleccion/obra-de-arte/la-vendimia-o-el-otoo/3fdc2d25-e302-42ec-9ac5-6216ca7bfe74",
      "linkKind": "museum",
      "revealPosition": "50% 38%",
      "ticketAlignment": "xMidYMid",
      "tone": "bright"
    },
    {
      "id": "poussin-automne",
      "title": "L’Automne / La Grappe de Canaan",
      "ticketTitle": "l’automne / la grappe de canaan",
      "year": "1660–1664",
      "artist": "Nicolas Poussin",
      "collection": "Musée du Louvre, Parigi",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/poussin-automne.webp",
      "sourceUrl": "https://collections.louvre.fr/en/ark:/53355/cl010062440",
      "linkKind": "museum",
      "revealPosition": "50% 48%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "boucher-autumn",
      "title": "The Four Seasons: Autumn",
      "ticketTitle": "the four seasons: autumn",
      "year": "1755",
      "artist": "François Boucher",
      "collection": "The Frick Collection, New York",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/boucher-autumn.webp",
      "sourceUrl": "https://www.frick.org/exhibitions/yukhnovich/boucher_autumn",
      "linkKind": "museum",
      "revealPosition": "50% 42%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },

    {
      "id": "monet-autumn-argenteuil",
      "title": "Autumn Effect at Argenteuil",
      "ticketTitle": "autumn effect at argenteuil",
      "year": "1873",
      "artist": "Claude Monet",
      "collection": "The Courtauld Gallery, Londra",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/monet-autumn-argenteuil.webp",
      "sourceUrl": "https://gallerycollections.courtauld.ac.uk/object-p-1932-sc-274",
      "linkKind": "museum",
      "revealPosition": "52% center",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "levitan-golden-autumn",
      "title": "Golden Autumn",
      "ticketTitle": "golden autumn",
      "year": "1895",
      "artist": "Isaac Levitan",
      "collection": "State Tretyakov Gallery, Mosca",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/levitan-golden-autumn.webp",
      "sourceUrl": "https://www.tretyakovgallery.ru/",
      "linkKind": "museum",
      "revealPosition": "50% 52%",
      "ticketAlignment": "xMidYMid",
      "tone": "bright"
    },
    {
      "id": "church-autumn",
      "title": "Autumn",
      "ticketTitle": "autumn",
      "year": "1875",
      "artist": "Frederic Edwin Church",
      "collection": "Museo Nacional Thyssen-Bornemisza, Madrid",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/church-autumn.webp",
      "sourceUrl": "https://www.museothyssen.org/en/collection/artists/church-frederic-edwin/autumn",
      "linkKind": "museum",
      "revealPosition": "50% 48%",
      "ticketAlignment": "xMidYMid",
      "tone": "bright"
    },
    {
      "id": "valckenborch-autumn-september",
      "title": "Herbstlandschaft (September)",
      "ticketTitle": "herbstlandschaft (september)",
      "year": "1585",
      "artist": "Lucas van Valckenborch",
      "collection": "Kunsthistorisches Museum, Vienna",
      "medium": "Olio su tavola",
      "imageUrl": "/images/seasonal/valckenborch-autumn-september.webp",
      "sourceUrl": "https://www.khm.at/kunstwerke/herbstlandschaft-september-1994",
      "linkKind": "museum",
      "revealPosition": "52% 48%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "renoir-autumn-landscape",
      "title": "Autumn Landscape (Paysage d’automne)",
      "ticketTitle": "autumn landscape",
      "year": "ca. 1884",
      "artist": "Pierre-Auguste Renoir",
      "collection": "Barnes Foundation, Philadelphia",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/renoir-autumn-landscape.webp",
      "sourceUrl": "https://collection.barnesfoundation.org/objects/5087/details",
      "linkKind": "museum",
      "revealPosition": "50% 45%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "cole-catskill-early-autumn",
      "title": "View on the Catskill—Early Autumn",
      "ticketTitle": "view on the catskill—early autumn",
      "year": "1836–1837",
      "artist": "Thomas Cole",
      "collection": "The Metropolitan Museum of Art, New York",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/cole-catskill-early-autumn.webp",
      "sourceUrl": "https://www.metmuseum.org/art/collection/search/10501",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "millet-haystacks-autumn",
      "title": "Haystacks: Autumn",
      "ticketTitle": "haystacks: autumn",
      "year": "ca. 1874",
      "artist": "Jean-François Millet",
      "collection": "The Metropolitan Museum of Art, New York",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/millet-haystacks-autumn.webp",
      "sourceUrl": "https://www.metmuseum.org/art/collection/search/437097",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "chase-gathering-autumn-flowers",
      "title": "Gathering Autumn Flowers",
      "ticketTitle": "gathering autumn flowers",
      "year": "1894–1895",
      "artist": "William Merritt Chase",
      "collection": "National Gallery of Art, Washington",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/chase-gathering-autumn-flowers.webp",
      "sourceUrl": "https://www.nga.gov/artworks/157922-gathering-autumn-flowers",
      "linkKind": "museum",
      "revealPosition": "50% 42%",
      "ticketAlignment": "xMidYMid",
      "tone": "bright"
    },
    {
      "id": "homer-autumn-tree-tops",
      "title": "Autumn Tree Tops",
      "ticketTitle": "autumn tree tops",
      "year": "1873",
      "artist": "Winslow Homer",
      "collection": "Cooper Hewitt, Smithsonian Design Museum, New York",
      "medium": "Acquerello su carta",
      "imageUrl": "/images/seasonal/homer-autumn-tree-tops.webp",
      "sourceUrl": "https://collection.cooperhewitt.org/objects/18204465/",
      "linkKind": "museum",
      "revealPosition": "50% 45%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "bastien-lepage-october",
      "title": "October (Saison d’octobre)",
      "ticketTitle": "october",
      "year": "1878",
      "artist": "Jules Bastien-Lepage",
      "collection": "National Gallery of Victoria, Melbourne",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/bastien-lepage-october.webp",
      "sourceUrl": "https://www.ngv.vic.gov.au/explore/collection/work/3768/",
      "linkKind": "museum",
      "revealPosition": "50% 38%",
      "ticketAlignment": "xMidYMin",
      "tone": "dense"
    },
    {
      "id": "millais-autumn-leaves",
      "title": "Autumn Leaves",
      "ticketTitle": "autumn leaves",
      "year": "1856",
      "artist": "John Everett Millais",
      "collection": "Manchester Art Gallery",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/millais-autumn-leaves.webp",
      "sourceUrl": "https://manchesterartgallery.org/",
      "linkKind": "museum",
      "revealPosition": "50% 42%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "grimshaw-october-gold",
      "title": "October Gold",
      "ticketTitle": "october gold",
      "year": "1885",
      "artist": "John Atkinson Grimshaw",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/grimshaw-october-gold.webp",
      "sourceUrl": "https://www.sothebys.com/en/auctions/ecatalogue/2018/european-art-n09869/lot.37.html",
      "linkKind": "source",
      "revealPosition": "50% 46%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "klimt-beech-grove",
      "title": "Buchenwald I / Beech Grove I",
      "ticketTitle": "beech grove i",
      "year": "1902",
      "artist": "Gustav Klimt",
      "collection": "Albertinum – Galerie Neue Meister, Dresda",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/klimt-beech-grove.webp",
      "sourceUrl": "https://skd-online-collection.skd.museum/Details/Index/246365",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "bruegel-return-herd",
      "title": "The Return of the Herd (Autumn)",
      "ticketTitle": "the return of the herd",
      "year": "1565",
      "artist": "Pieter Bruegel il Vecchio",
      "collection": "Kunsthistorisches Museum, Vienna",
      "medium": "Olio su tavola",
      "imageUrl": "/images/seasonal/bruegel-return-herd.webp",
      "sourceUrl": "https://www.khm.at/",
      "linkKind": "museum",
      "revealPosition": "52% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "cropsey-hudson-autumn",
      "title": "Autumn — On the Hudson River",
      "ticketTitle": "autumn — on the hudson river",
      "year": "1860",
      "artist": "Jasper Francis Cropsey",
      "collection": "National Gallery of Art, Washington",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/cropsey-hudson-autumn.webp",
      "sourceUrl": "https://www.nga.gov/artworks/46474-autumn-hudson-river",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "bright"
    },
    {
      "id": "inness-october",
      "title": "October",
      "ticketTitle": "october",
      "year": "1882/1886",
      "artist": "George Inness",
      "collection": "LACMA, Los Angeles",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/inness-october.webp",
      "sourceUrl": "https://collections.lacma.org/object/3927",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "levitan-sokolniki",
      "title": "Autumn Day. Sokolniki",
      "ticketTitle": "autumn day. sokolniki",
      "year": "1879",
      "artist": "Isaac Levitan",
      "collection": "State Tretyakov Gallery, Mosca",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/levitan-sokolniki.webp",
      "sourceUrl": "https://www.tretyakovgallery.ru/",
      "linkKind": "museum",
      "revealPosition": "50% 38%",
      "ticketAlignment": "xMidYMin",
      "tone": "balanced"
    },
    {
      "id": "shishkin-autumn",
      "title": "Autumn",
      "ticketTitle": "autumn",
      "year": "1892",
      "artist": "Ivan Shishkin",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/shishkin-autumn.webp",
      "sourceUrl": "https://www.sothebys.com/",
      "linkKind": "source",
      "revealPosition": "50% 40%",
      "ticketAlignment": "xMidYMin",
      "tone": "dense"
    },
    {
      "id": "van-gogh-four-trees",
      "title": "Autumn Landscape with Four Trees",
      "ticketTitle": "autumn landscape with four trees",
      "year": "novembre 1885",
      "artist": "Vincent van Gogh",
      "collection": "Kröller-Müller Museum, Otterlo",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/van-gogh-four-trees.webp",
      "sourceUrl": "https://krollermuller.nl/",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "inness-near-village-october",
      "title": "Near the Village, October",
      "ticketTitle": "near the village, october",
      "year": "1892",
      "artist": "George Inness",
      "collection": "Cincinnati Art Museum",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/inness-near-village-october.webp",
      "sourceUrl": "https://collection.cincinnatiartmuseum.org/objects/108952/near-the-village-october",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "cropsey-sugar-loaf",
      "title": "Autumn Landscape, Sugar Loaf Mountain, Orange County, New York",
      "ticketTitle": "autumn landscape, sugar loaf mountain",
      "year": "ca. 1870–1875",
      "artist": "Jasper Francis Cropsey",
      "collection": "The Metropolitan Museum of Art, New York",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/cropsey-sugar-loaf.webp",
      "sourceUrl": "https://www.metmuseum.org/art/collection/search/10578",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "bright"
    },
    {
      "id": "van-gogh-red-vineyard",
      "title": "The Red Vineyard",
      "ticketTitle": "the red vineyard",
      "year": "novembre 1888",
      "artist": "Vincent van Gogh",
      "collection": "Pushkin State Museum of Fine Arts, Mosca",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/van-gogh-red-vineyard.webp",
      "sourceUrl": "https://www.conservation.pushkinmuseum.art/data/specprojects/van-gogh-red-vineyard/index-eng.html",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "cole-crawford-notch",
      "title": "A View of the Mountain Pass Called the Notch of the White Mountains (Crawford Notch)",
      "ticketTitle": "crawford notch",
      "year": "1839",
      "artist": "Thomas Cole",
      "collection": "National Gallery of Art, Washington",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/cole-crawford-notch.webp",
      "sourceUrl": "https://www.nga.gov/artworks/50727-view-mountain-pass-called-notch-white-mountains-crawford-notch",
      "linkKind": "museum",
      "revealPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "dense"
    },
    {
      "id": "gifford-october-catskills",
      "title": "October in the Catskills",
      "ticketTitle": "october in the catskills",
      "year": "1879",
      "artist": "Sanford Robinson Gifford",
      "collection": "High Museum of Art, Atlanta",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/gifford-october-catskills.webp",
      "sourceUrl": "https://high.org/collection/october-in-the-catskills/",
      "linkKind": "museum",
      "revealPosition": "50% 46%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },

    {
      "id": "richards-october",
      "title": "October",
      "ticketTitle": "october",
      "year": "1863",
      "artist": "William Trost Richards",
      "collection": "National Gallery of Art, Washington",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/richards-october.webp",
      "sourceUrl": "https://www.nga.gov/artworks/127263-october",
      "linkKind": "museum",
      "revealPosition": "50% 44%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "arcimboldo-lautomne-autumn",
      "title": "L’Automne / Autumn",
      "ticketTitle": "l’automne / autumn",
      "year": "1573",
      "artist": "Giuseppe Arcimboldo",
      "collection": "Musée du Louvre / Louvre-Lens",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/arcimboldo-lautomne-autumn.webp",
      "sourceUrl": "https://collections.louvre.fr/ark:/53355/cl010065017",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Arcimboldo_-_Les_saisons_-_L'automne.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://collections.louvre.fr/ark:/53355/cl010065017"
    },
    {
      "id": "courbet-forest-in-autumn",
      "title": "Forest in Autumn",
      "ticketTitle": "forest in autumn",
      "year": "1841",
      "artist": "Gustave Courbet",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/courbet-forest-in-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Forest_in_Autumn.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Forest_in_Autumn.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "sisley-autumn-banks-of-the-seine-near-bougival",
      "title": "Autumn: Banks of the Seine near Bougival",
      "ticketTitle": "autumn: banks of the seine near bougival",
      "year": "1873",
      "artist": "Alfred Sisley",
      "collection": "Montreal Museum of Fine Arts",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/sisley-autumn-banks-of-the-seine-near-bougival.webp",
      "sourceUrl": "https://www.mbam.qc.ca/en/works/4531/",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Alfred_Sisley,_L'automne_-_Bords_de_la_Seine_pres_Bougival_(Autumn_-_Banks_of_the_Seine_near_Bougival),_1873.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.mbam.qc.ca/en/works/4531/"
    },
    {
      "id": "inness-early-autumn-montclair",
      "title": "Early Autumn, Montclair",
      "ticketTitle": "early autumn, montclair",
      "year": "1891",
      "artist": "George Inness",
      "collection": "Delaware Art Museum",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/inness-early-autumn-montclair.webp",
      "sourceUrl": "https://emuseum.delart.org/objects/10344/early-autumn-montclair",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:George_Inness_-_Early_Autumn,_Montclair_(1891).jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://emuseum.delart.org/objects/10344/early-autumn-montclair"
    },
    {
      "id": "lacombe-autumn-the-chestnut-gatherers",
      "title": "Autumn: The Chestnut Gatherers",
      "ticketTitle": "autumn: the chestnut gatherers",
      "year": "1894",
      "artist": "Georges Lacombe",
      "collection": "Norton Simon Art Foundation",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/lacombe-autumn-the-chestnut-gatherers.webp",
      "sourceUrl": "https://www.nortonsimon.org/art/detail/M.1979.35.P",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Lacombe02.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.nortonsimon.org/art/detail/M.1979.35.P"
    },
    {
      "id": "ranson-vignes-la-vigne",
      "title": "Vignes / La Vigne",
      "ticketTitle": "vignes / la vigne",
      "year": "ca. 1902",
      "artist": "Paul Ranson",
      "collection": "Collezione privata",
      "medium": "Dipinto (tecnica non specificata dalla fonte)",
      "imageUrl": "/images/seasonal/ranson-vignes-la-vigne.webp",
      "sourceUrl": "https://www.musee-virtuel-vin.fr/de-vigne-en-vendange",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Vines_c1902_Paul_Ranson.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "robbins-autumn-leaves",
      "title": "Autumn Leaves",
      "ticketTitle": "autumn leaves",
      "year": "ca. 1870",
      "artist": "Ellen Robbins",
      "collection": "Philadelphia Museum of Art",
      "medium": "Acquerello e grafite su carta",
      "imageUrl": "/images/seasonal/robbins-autumn-leaves.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Ellen_Robbins_1870_Autumn_Leaves.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Ellen_Robbins_1870_Autumn_Leaves.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "courbet-la-mer-en-automne-autumn-sea",
      "title": "La Mer en automne / Autumn Sea",
      "ticketTitle": "la mer en automne / autumn sea",
      "year": "1867",
      "artist": "Gustave Courbet",
      "collection": "Ohara Museum of Art, Kurashiki",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/courbet-la-mer-en-automne-autumn-sea.webp",
      "sourceUrl": "https://artplatform.go.jp/collections/W1051289",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Gustave_Courbet_-_Autumn_Sea_-_Google_Art_Project.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "millais-chill-october",
      "title": "Chill October",
      "ticketTitle": "chill october",
      "year": "1870",
      "artist": "John Everett Millais",
      "collection": "Andrew Lloyd Webber Collection",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/millais-chill-october.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:John_Everett_Millais_-_Chill_October.JPG",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:John_Everett_Millais_-_Chill_October.JPG",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "grimshaw-autumn-glory-the-old-mill",
      "title": "Autumn Glory: The Old Mill",
      "ticketTitle": "autumn glory: the old mill",
      "year": "1869",
      "artist": "John Atkinson Grimshaw",
      "collection": "Leeds Art Gallery",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/grimshaw-autumn-glory-the-old-mill.webp",
      "sourceUrl": "https://news.leeds.gov.uk/news/artist-s-beautiful-painting-is-a-classic-seasonal-masterpiece",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:John_Atkinson_Grimshaw_(1836-1893)_-_Autumn_Glory,_The_Old_Mill_-_LEEAG.PA.1947.0021.0002_-_Leeds_Art_Gallery.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "gauguin-autumn-at-pont-aven-the-aven-running-through-pont-aven",
      "title": "Autumn at Pont-Aven (The Aven Running through Pont-Aven)",
      "ticketTitle": "autumn at pont-aven (the aven running through pont-aven)",
      "year": "1888",
      "artist": "Paul Gauguin",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/gauguin-autumn-at-pont-aven-the-aven-running-through-pont-aven.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Gauguin_1888_L%27Automne_%C3%A0_Pont-Aven.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Gauguin_1888_L%27Automne_%C3%A0_Pont-Aven.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "monet-stacks-of-wheat-end-of-day-autumn",
      "title": "Stacks of Wheat (End of Day, Autumn)",
      "ticketTitle": "stacks of wheat (end of day, autumn)",
      "year": "1890–1891",
      "artist": "Claude Monet",
      "collection": "Art Institute of Chicago",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/monet-stacks-of-wheat-end-of-day-autumn.webp",
      "sourceUrl": "https://publications.artic.edu/node/135601",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Claude_Monet_-_Stacks_of_Wheat_(End_of_Day,_Autumn)_-_1933.444_-_Art_Institute_of_Chicago.jpg",
      "sourceLicenseStatus": "CC0 1.0 / Public domain; https://creativecommons.org/publicdomain/zero/1.0/",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://publications.artic.edu/node/135601"
    },
    {
      "id": "inness-sunny-autumn-day",
      "title": "Sunny Autumn Day",
      "ticketTitle": "sunny autumn day",
      "year": "1892",
      "artist": "George Inness",
      "collection": "Cleveland Museum of Art",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/inness-sunny-autumn-day.webp",
      "sourceUrl": "https://www.clevelandart.org/art/1956.578",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:'Sunny_Autumn_Day'_by_George_Inness,_1892.JPG",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.clevelandart.org/art/1956.578"
    },
    {
      "id": "pissarro-automne-peupliers-eragny-autumn-poplars-eragny",
      "title": "Automne, Peupliers, Éragny / Autumn, Poplars, Eragny",
      "ticketTitle": "automne, peupliers, éragny / autumn, poplars, eragny",
      "year": "1894",
      "artist": "Camille Pissarro",
      "collection": "Denver Art Museum",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/pissarro-automne-peupliers-eragny-autumn-poplars-eragny.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Camille_Pissarro_-_Automne,_Peupliers,_Eragny_(Autumn,_Poplars,_Eragny)_-_Google_Art_Project.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Camille_Pissarro_-_Automne,_Peupliers,_Eragny_(Autumn,_Poplars,_Eragny)_-_Google_Art_Project.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "hodler-herbstabend-autumn-evening",
      "title": "Herbstabend / Autumn Evening",
      "ticketTitle": "herbstabend / autumn evening",
      "year": "1892–1893",
      "artist": "Ferdinand Hodler",
      "collection": "Musée d’art et d’histoire de Neuchâtel",
      "medium": "Olio e tempera su tela",
      "imageUrl": "/images/seasonal/hodler-herbstabend-autumn-evening.webp",
      "sourceUrl": "https://archiv.ub.uni-heidelberg.de/artdok/8514/1/Baetschmann_Hodler_Maler_1989.pdf",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Hodler_-_Herbstabend_-_1892.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "slavicek-brizova-nalada-birch-mood-birch-forest",
      "title": "Břízová nálada / Birch Mood (Birch Forest)",
      "ticketTitle": "břízová nálada / birch mood (birch forest)",
      "year": "1897",
      "artist": "Antonín Slavíček",
      "collection": "National Gallery Prague",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/slavicek-brizova-nalada-birch-mood-birch-forest.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:B%C5%99%C3%ADzov%C3%A1_n%C3%A1lada,_1897.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:B%C5%99%C3%ADzov%C3%A1_n%C3%A1lada,_1897.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "klimt-tannenwald-i-fir-wood-i",
      "title": "Tannenwald I / Fir Wood I",
      "ticketTitle": "tannenwald i / fir wood i",
      "year": "1901",
      "artist": "Gustav Klimt",
      "collection": "Kunsthaus Zug – Stiftung Sammlung Kamm",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/klimt-tannenwald-i-fir-wood-i.webp",
      "sourceUrl": "https://artsandculture.google.com/asset/fir-forest-i-gustav-klimt/OwFAS4PZPSbejw?hl=en",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Klimt-tannenwald.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "brendekilde-wooded-path-in-autumn",
      "title": "Wooded Path in Autumn",
      "ticketTitle": "wooded path in autumn",
      "year": "1902",
      "artist": "Hans Andersen Brendekilde",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/brendekilde-wooded-path-in-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:H._A._Brendekilde_-_A_wooded_path_in_autumn_(1902).jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:H._A._Brendekilde_-_A_wooded_path_in_autumn_(1902).jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "osslund-hosten-autumn",
      "title": "Hösten / Autumn",
      "ticketTitle": "hösten / autumn",
      "year": "1907",
      "artist": "Helmer Osslund",
      "collection": "Nationalmuseum, Stoccolma",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/osslund-hosten-autumn.webp",
      "sourceUrl": "https://collection.nationalmuseum.se/sv/collection/item/23420/",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Helmer_Osslund_-_Autumn_-_Google_Art_Project.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://collection.nationalmuseum.se/sv/collection/item/23420/"
    },
    {
      "id": "kandinsky-herbst-in-bayern-autumn-in-bavaria",
      "title": "Herbst in Bayern / Autumn in Bavaria",
      "ticketTitle": "herbst in bayern / autumn in bavaria",
      "year": "1908",
      "artist": "Wassily Kandinsky",
      "collection": "Centre Pompidou, Parigi",
      "medium": "Olio su carta su cartone",
      "imageUrl": "/images/seasonal/kandinsky-herbst-in-bayern-autumn-in-bavaria.webp",
      "sourceUrl": "https://www.wassilykandinsky.net/work-295.php",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Vassily_Kandinsky,_1908_-_Autumn_in_Bavaria.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "harrison-november",
      "title": "November",
      "ticketTitle": "november",
      "year": "1881",
      "artist": "Lowell Birge Harrison",
      "collection": "Musée des Beaux-Arts de Rennes",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/harrison-november.webp",
      "sourceUrl": "https://www.didatticarte.it/Blog/?page_id=18984",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Lowell_Birge_Harrison_Novembre.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "grimshaw-autumn-regrets",
      "title": "Autumn Regrets",
      "ticketTitle": "autumn regrets",
      "year": "1882",
      "artist": "John Atkinson Grimshaw",
      "collection": "Shipley Art Gallery, Gateshead",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/grimshaw-autumn-regrets.webp",
      "sourceUrl": "https://www.thehistoryofart.org/john-atkinson-grimshaw/paintings-and-artworks/",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:John_Atkinson_Grimshaw_(1836-1893)_-_Autumn_Regrets_-_TWCMS_,_B4945_-_Shipley_Art_Gallery.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "gogh-avenue-of-poplars-in-autumn",
      "title": "Avenue of Poplars in Autumn",
      "ticketTitle": "avenue of poplars in autumn",
      "year": "ottobre 1884",
      "artist": "Vincent van Gogh",
      "collection": "Van Gogh Museum, Amsterdam",
      "medium": "Olio su tela su tavola",
      "imageUrl": "/images/seasonal/gogh-avenue-of-poplars-in-autumn.webp",
      "sourceUrl": "https://artsandculture.google.com/asset/avenue-of-poplars-in-autumn-vincent-van-gogh/QgFiPp1kFTVYcw",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Populierenlaan_in_de_herfst_-_s0141M1977_-_Van_Gogh_Museum.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "gogh-the-mulberry-tree",
      "title": "The Mulberry Tree",
      "ticketTitle": "the mulberry tree",
      "year": "October 1889",
      "artist": "Vincent van Gogh",
      "collection": "Norton Simon Museum, Pasadena",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/gogh-the-mulberry-tree.webp",
      "sourceUrl": "https://www.nortonsimon.org/art/detail/M.1976.09.P",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Vincent_van_Gogh_-_Moerbeiboom.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "munch-autumn-landscape",
      "title": "Autumn Landscape",
      "ticketTitle": "autumn landscape",
      "year": "1940–1943",
      "artist": "Edvard Munch",
      "collection": "Munch Museum, Oslo",
      "medium": "Guazzo su cartone",
      "imageUrl": "/images/seasonal/munch-autumn-landscape.webp",
      "sourceUrl": "https://www.munch.no/en/object/MM.M.00990",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Munch_-_Autumn_Landscape,_1940%E2%80%931943,_MM.M.00990.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "east-autumn-in-the-valley-of-the-ouse-sussex",
      "title": "Autumn in the Valley of the Ouse, Sussex",
      "ticketTitle": "autumn in the valley of the ouse, sussex",
      "year": "ca. 1905",
      "artist": "Alfred East",
      "collection": "Oldham Art Gallery",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/east-autumn-in-the-valley-of-the-ouse-sussex.webp",
      "sourceUrl": "https://oro.open.ac.uk/107685/1/The%20landscape%20painter%20and%20etcher%20Sir%20Alfred%20East%20%281845-1913%29%20R.A.%20and%20the%20myth%20of%20Japan%20in%20late%20nineteenth-century%20Britain.pdf",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Alfred_East_(1844-1913)_-_Autumn_in_the_Valley_of_the_Ouse,_Sussex_-_8.07_-_Gallery_Oldham.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "philipsen-late-autumn-day-in-the-jgersborg-deer-park-north-of-copenhagen",
      "title": "Late Autumn Day in the Jægersborg Deer Park, North of Copenhagen",
      "ticketTitle": "late autumn day in the jægersborg deer park, north of copenhagen",
      "year": "1886",
      "artist": "Theodor Philipsen",
      "collection": "Statens Museum for Kunst, Copenhagen",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/philipsen-late-autumn-day-in-the-jgersborg-deer-park-north-of-copenhagen.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Theodor_Philipsen,_En_sen_efter%C3%A5rsdag_i_Dyrehaven_Solskin,_1886,_KMS1950,_Statens_Museum_for_Kunst.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Theodor_Philipsen,_En_sen_efter%C3%A5rsdag_i_Dyrehaven_Solskin,_1886,_KMS1950,_Statens_Museum_for_Kunst.jpg",
      "sourceLicenseStatus": "CC0 1.0 / Public domain; https://creativecommons.org/publicdomain/zero/1.0/",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "harris-croham-hurst-surrey-the-last-blush-of-autumn",
      "title": "Croham Hurst, Surrey, ‘The Last Blush of Autumn’",
      "ticketTitle": "croham hurst, surrey, ‘the last blush of autumn’",
      "year": "1893",
      "artist": "George Harris",
      "collection": "Museum of Croydon",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/harris-croham-hurst-surrey-the-last-blush-of-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:George_Harris_(d.1896)_-_Croham_Hurst,_Surrey,_'The_Last_Blush_of_Autumn'_-_M-1993-845_-_Museum_of_Croydon.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:George_Harris_(d.1896)_-_Croham_Hurst,_Surrey,_'The_Last_Blush_of_Autumn'_-_M-1993-845_-_Museum_of_Croydon.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "homer-autumn-1877",
      "title": "Autumn",
      "ticketTitle": "autumn",
      "year": "1877",
      "artist": "Winslow Homer",
      "collection": "National Gallery of Art, Washington",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/homer-autumn-1877.webp",
      "sourceUrl": "https://www.nga.gov/artworks/66420-autumn",
      "linkKind": "museum",
      "imageSourceUrl": "https://www.nga.gov/artworks/66420-autumn",
      "sourceLicenseStatus": "Courtesy National Gallery of Art, Washington; CC0 1.0 / Public Domain; https://creativecommons.org/publicdomain/zero/1.0/; https://www.nga.gov/terms-and-notices",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.nga.gov/artworks/66420-autumn"
    },
    {
      "id": "short-new-forest-in-autumn",
      "title": "New Forest in Autumn",
      "ticketTitle": "new forest in autumn",
      "year": "1919",
      "artist": "Frederick Golden Short",
      "collection": "Collezione privata",
      "medium": "Olio su tavola",
      "imageUrl": "/images/seasonal/short-new-forest-in-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:New_Forest_in_Autumn,_1919_-_Frederick_Golden_Short.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:New_Forest_in_Autumn,_1919_-_Frederick_Golden_Short.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "murphy-autumn",
      "title": "Autumn",
      "ticketTitle": "autumn",
      "year": "1900",
      "artist": "John Francis Murphy",
      "collection": "Huntington Museum of Art",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/murphy-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Autumn_by_John_Francis_Murphy,_1900,_oil_on_canvas_-_Huntington_Museum_of_Art_-_DSC05192.JPG",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Autumn_by_John_Francis_Murphy,_1900,_oil_on_canvas_-_Huntington_Museum_of_Art_-_DSC05192.JPG",
      "sourceLicenseStatus": "CC0 1.0 / Public domain; https://creativecommons.org/publicdomain/zero/1.0/",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "raffaelli-street-in-asnieres",
      "title": "Street in Asnières",
      "ticketTitle": "street in asnières",
      "year": "fine XIX secolo",
      "artist": "Jean-François Raffaëlli",
      "collection": "Collocazione non stabilita dalla fonte",
      "medium": "Dipinto (tecnica non specificata dalla fonte)",
      "imageUrl": "/images/seasonal/raffaelli-street-in-asnieres.webp",
      "sourceUrl": "https://artvee.com/dl/street-in-asnieres/",
      "linkKind": "source",
      "imageSourceUrl": "https://artvee.com/dl/street-in-asnieres/",
      "sourceLicenseStatus": "Public domain; riuso consentito: https://artvee.com/terms-of-service/",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "ruszczyc-pustka-stare-gniazdo-wind-in-autumn-emptiness",
      "title": "Pustka (Stare gniazdo) / Wind in Autumn (Emptiness)",
      "ticketTitle": "pustka (stare gniazdo) / wind in autumn (emptiness)",
      "year": "1901",
      "artist": "Ferdynand Ruszczyc",
      "collection": "Lithuanian Art Museum",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/ruszczyc-pustka-stare-gniazdo-wind-in-autumn-emptiness.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Ferdynand_Ruszczyc_-_Pustka_(1901).jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Ferdynand_Ruszczyc_-_Pustka_(1901).jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "metcalf-autumn-glory",
      "title": "Autumn Glory",
      "ticketTitle": "autumn glory",
      "year": "senza data",
      "artist": "Willard Leroy Metcalf",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/metcalf-autumn-glory.webp",
      "sourceUrl": "https://www.sothebys.com/en/auctions/ecatalogue/2017/american-art-n09688/lot.109.html",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Willard_Leroy_Metcalf_Autum_Glory.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "sargent-autumn-leaves",
      "title": "Autumn Leaves",
      "ticketTitle": "autumn leaves",
      "year": "1913",
      "artist": "John Singer Sargent",
      "collection": "National Gallery of Victoria, Melbourne",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/sargent-autumn-leaves.webp",
      "sourceUrl": "https://www.ngv.vic.gov.au/explore/collection/work/4336/",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Sargent_-_Autumn_leaves,_1913,_586-2.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.ngv.vic.gov.au/explore/collection/work/4336/"
    },
    {
      "id": "renoir-versailles",
      "title": "Versailles",
      "ticketTitle": "versailles",
      "year": "1900–1905",
      "artist": "Pierre-Auguste Renoir",
      "collection": "The Metropolitan Museum of Art, New York",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/renoir-versailles.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Auguste_Renoir,_Versailles,_1900%E2%80%931905.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Auguste_Renoir,_Versailles,_1900%E2%80%931905.jpg",
      "sourceLicenseStatus": "CC0 1.0 / Public domain; https://creativecommons.org/publicdomain/zero/1.0/",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "moras-herbstwald-autumn-forest",
      "title": "Herbstwald / Autumn Forest",
      "ticketTitle": "herbstwald / autumn forest",
      "year": "senza data",
      "artist": "Walter Moras",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/moras-herbstwald-autumn-forest.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Walter_Moras_-_Herbstwald_(2).jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Walter_Moras_-_Herbstwald_(2).jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "munch-the-arbour-in-late-autumn",
      "title": "The Arbour in Late Autumn",
      "ticketTitle": "the arbour in late autumn",
      "year": "1926–1930",
      "artist": "Edvard Munch",
      "collection": "Munch Museum, Oslo",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/munch-the-arbour-in-late-autumn.webp",
      "sourceUrl": "https://www.munch.no/en/object/MM.M.00547",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Edvard_Munch_-_The_Arbour_in_Late_Autumn_-_MM.M.00547_-_Munch_Museum.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.munch.no/en/object/MM.M.00547"
    },
    {
      "id": "sisley-white-hoarfrost-saint-martins-summer",
      "title": "White Hoarfrost, Saint Martin’s Summer",
      "ticketTitle": "white hoarfrost, saint martin’s summer",
      "year": "1874",
      "artist": "Alfred Sisley",
      "collection": "Museum Barberini, Potsdam",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/sisley-white-hoarfrost-saint-martins-summer.webp",
      "sourceUrl": "https://sammlung.museum-barberini.de/en/MB-Sis-03_alfred-sisley-white-hoarfrost-saint-martin-s-summer",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Alfred_Sisley_White_Hoarfrost_Saint_Martin's_Summer_1874.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://sammlung.museum-barberini.de/en/MB-Sis-03_alfred-sisley-white-hoarfrost-saint-martin-s-summer"
    },
    {
      "id": "corot-italian-landscape-near-marino-in-autumn",
      "title": "Italian Landscape near Marino in Autumn",
      "ticketTitle": "italian landscape near marino in autumn",
      "year": "1826–1827",
      "artist": "Camille Corot",
      "collection": "Städel Museum, Frankfurt",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/corot-italian-landscape-near-marino-in-autumn.webp",
      "sourceUrl": "https://sammlung.staedelmuseum.de/en/work/italian-landscape-near-marino-in-autumn",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Italian_Landscape_near_Marino_in_Autumn_(SM_1499).png",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://sammlung.staedelmuseum.de/en/work/italian-landscape-near-marino-in-autumn"
    },
    {
      "id": "monet-grainstacks-white-frost-effect",
      "title": "Grainstacks, White Frost Effect",
      "ticketTitle": "grainstacks, white frost effect",
      "year": "1889",
      "artist": "Claude Monet",
      "collection": "Hill-Stead Museum, Farmington",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/monet-grainstacks-white-frost-effect.webp",
      "sourceUrl": "https://hillstead.org/education/hill-stead-student-essay-prize/",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Monet_-_Grainstacks,_White_Frost_Effect_(1889)_Google_Art_Project.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://hillstead.org/education/hill-stead-student-essay-prize/"
    },
    {
      "id": "gogh-avenue-of-poplars-at-sunset",
      "title": "Avenue of Poplars at Sunset",
      "ticketTitle": "avenue of poplars at sunset",
      "year": "ottobre 1884",
      "artist": "Vincent van Gogh",
      "collection": "Kröller-Müller Museum, Otterlo",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/gogh-avenue-of-poplars-at-sunset.webp",
      "sourceUrl": "https://krollermuller.nl/en/collection/vincent-van-gogh-lane-of-poplars-at-sunset-km-100-120",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Van_Gogh_-Pappelallee_bei_Sonnenuntergang.jpeg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://krollermuller.nl/en/collection/vincent-van-gogh-lane-of-poplars-at-sunset-km-100-120"
    },
    {
      "id": "gogh-ravine",
      "title": "Ravine",
      "ticketTitle": "ravine",
      "year": "1889",
      "artist": "Vincent van Gogh",
      "collection": "Museum of Fine Arts, Boston",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/gogh-ravine.webp",
      "sourceUrl": "https://www.mfa.org/collections/europe/missing-van-gogh-discovered",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Vincent_van_Gogh_-_Ravine.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.mfa.org/collections/europe/missing-van-gogh-discovered"
    },
    {
      "id": "pissarro-the-cabbage-field-pontoise",
      "title": "The Cabbage Field, Pontoise",
      "ticketTitle": "the cabbage field, pontoise",
      "year": "1873",
      "artist": "Camille Pissarro",
      "collection": "Museo Nacional Thyssen-Bornemisza, Madrid",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/pissarro-the-cabbage-field-pontoise.webp",
      "sourceUrl": "https://www.museothyssen.org/en/collection/artists/pissarro-camille/cabbage-field-pontoise",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Camille_Pissarro_-_Le_champ_de_chou,_Pontoise.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.museothyssen.org/en/collection/artists/pissarro-camille/cabbage-field-pontoise"
    },
    {
      "id": "cezanne-autumn-landscape-barnes",
      "title": "Autumn Landscape (Paysage d’automne)",
      "ticketTitle": "autumn landscape (paysage d’automne)",
      "year": "1883–1885",
      "artist": "Paul Cézanne",
      "collection": "Barnes Foundation, Philadelphia",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/cezanne-autumn-landscape-barnes.webp",
      "sourceUrl": "https://collection.barnesfoundation.org/objects/6061/details",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Paul_C%C3%A9zanne_-_Autumn_Landscape_(Paysage_d'automne)_-_BF911_-_Barnes_Foundation.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://collection.barnesfoundation.org/objects/6061/details"
    },
    {
      "id": "monet-the-bodmer-oak-fontainebleau-forest",
      "title": "The Bodmer Oak, Fontainebleau Forest",
      "ticketTitle": "the bodmer oak, fontainebleau forest",
      "year": "1865",
      "artist": "Claude Monet",
      "collection": "The Metropolitan Museum of Art, New York",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/monet-the-bodmer-oak-fontainebleau-forest.webp",
      "sourceUrl": "https://www.metmuseum.org/art/collection/search/437131",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Monet_-_the-bodmer-oak-fontainebleau.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.metmuseum.org/art/collection/search/437131"
    },
    {
      "id": "gauguin-les-alyscamps",
      "title": "Les Alyscamps",
      "ticketTitle": "les alyscamps",
      "year": "1888",
      "artist": "Paul Gauguin",
      "collection": "Musée d’Orsay, Parigi",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/gauguin-les-alyscamps.webp",
      "sourceUrl": "https://www.musee-orsay.fr/it/opere/les-alyscamps-276",
      "linkKind": "museum",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Paul_Gauguin_085.jpg",
      "sourceLicenseStatus": "Public domain / PD-Art; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced",
      "museumUrl": "https://www.musee-orsay.fr/it/opere/les-alyscamps-276"
    },
    {
      "id": "pissarro-big-walnut-autumn-morning-eragny",
      "title": "The Big Walnut Tree, Autumn Morning, Éragny",
      "ticketTitle": "the big walnut tree, autumn morning, éragny",
      "year": "1897",
      "artist": "Camille Pissarro",
      "collection": "Pushkin State Museum of Fine Arts, Mosca",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/pissarro-big-walnut-autumn-morning-eragny.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Camille_Pissarro_-_Le_grand_noyer,_matin_d'automne,_%C3%89ragny_(Pushkin_Museum).jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Camille_Pissarro_-_Le_grand_noyer,_matin_d'automne,_%C3%89ragny_(Pushkin_Museum).jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "polenov-golden-autumn",
      "title": "Golden Autumn",
      "ticketTitle": "golden autumn",
      "year": "1893",
      "artist": "Vasily Polenov",
      "collection": "State Memorial History, Art and Natural Museum-Reserve V. D. Polenov, Tula Region",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/polenov-golden-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Zolotaja_osen_by_Vasiliy_Polenov.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Zolotaja_osen_by_Vasiliy_Polenov.jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "monet-autumn-on-seine-argenteuil",
      "title": "Autumn on the Seine, Argenteuil",
      "ticketTitle": "autumn on the seine, argenteuil",
      "year": "1873",
      "artist": "Claude Monet",
      "collection": "High Museum of Art, Atlanta",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/monet-autumn-on-seine-argenteuil.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Claude_Monet_-_Automne_sur_la_Seine_Argenteuil_(1873).jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Claude_Monet_-_Automne_sur_la_Seine_Argenteuil_(1873).jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "sisley-bank-seine-autumn-1876",
      "title": "Bank of the Seine in Autumn",
      "ticketTitle": "bank of the seine in autumn",
      "year": "1876",
      "artist": "Alfred Sisley",
      "collection": "Städel Museum, Frankfurt",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/sisley-bank-seine-autumn-1876.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Bank_of_the_Seine_in_Autumn_(SM_1350).png",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Bank_of_the_Seine_in_Autumn_(SM_1350).png",
      "sourceLicenseStatus": "Public Domain Mark / source Städel Museum; https://creativecommons.org/publicdomain/mark/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "cassatt-autumn-portrait-lydia",
      "title": "Autumn, Portrait of Lydia Cassatt",
      "ticketTitle": "autumn, portrait of lydia cassatt",
      "year": "1880",
      "artist": "Mary Cassatt",
      "collection": "Petit Palais — Musée des Beaux-Arts de la Ville de Paris",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/cassatt-autumn-portrait-lydia.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Mary_Cassatt,_Automne,_portrait_de_Lydia_Cassatt,_1880,_ppp706,_Petit_Palais.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Mary_Cassatt,_Automne,_portrait_de_Lydia_Cassatt,_1880,_ppp706,_Petit_Palais.jpg",
      "sourceLicenseStatus": "CC0 1.0 — Paris Musées; https://creativecommons.org/publicdomain/zero/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "caillebotte-small-arm-seine-autumn",
      "title": "The Small Arm of the Seine in Autumn",
      "ticketTitle": "the small arm of the seine in autumn",
      "year": "ca. 1890",
      "artist": "Gustave Caillebotte",
      "collection": "Collection Bemberg, Toulouse",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/caillebotte-small-arm-seine-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Bemberg_Fondation_Toulouse_-_Le_petit_bras_de_la_Seine_en_automne_-_Gustave_Caillebotte_ca1890_Inv.2034_65.5x54.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Bemberg_Fondation_Toulouse_-_Le_petit_bras_de_la_Seine_en_automne_-_Gustave_Caillebotte_ca1890_Inv.2034_65.5x54.jpg",
      "sourceLicenseStatus": "Didier Descouens / Wikimedia Commons — CC BY-SA 4.0; https://creativecommons.org/licenses/by-sa/4.0/; conversione WebP e riduzione dell’immagine originaria",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "munch-autumn-colours",
      "title": "Autumn Colours",
      "ticketTitle": "autumn colours",
      "year": "1916–1920",
      "artist": "Edvard Munch",
      "collection": "Munch Museum, Oslo",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/munch-autumn-colours.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Munch_-_Autumn_Colours,_1916%E2%80%9320,_MM.M.00686.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Munch_-_Autumn_Colours,_1916%E2%80%9320,_MM.M.00686.jpg",
      "sourceLicenseStatus": "The Munch Museum — CC BY 4.0; https://creativecommons.org/licenses/by/4.0/; conversione WebP e riduzione dell’immagine originaria; fonte museo: https://foto.munchmuseet.no/",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "shishkin-autumn-krestovsky-island",
      "title": "Autumn on Krestovsky Island",
      "ticketTitle": "autumn on krestovsky island",
      "year": "1892",
      "artist": "Ivan Shishkin",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/shishkin-autumn-krestovsky-island.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Autumn_on_Krestovsky_Island_(Shishkin).jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Autumn_on_Krestovsky_Island_(Shishkin).jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "munch-autumn-ploughing",
      "title": "Autumn Ploughing",
      "ticketTitle": "autumn ploughing",
      "year": "1919",
      "artist": "Edvard Munch",
      "collection": "National Museum of Art, Architecture and Design, Oslo",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/munch-autumn-ploughing.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Edvard_Munch_-_Autumn_Ploughing_-_NG.M.01863_-_National_Museum_of_Art,_Architecture_and_Design.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Edvard_Munch_-_Autumn_Ploughing_-_NG.M.01863_-_National_Museum_of_Art,_Architecture_and_Design.jpg",
      "sourceLicenseStatus": "National Museum of Art, Architecture and Design / Nasjonalmuseet — CC BY 4.0; https://creativecommons.org/licenses/by/4.0/; conversione WebP e riduzione del master digitale ufficiale",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "shishkin-rowan-trees-autumn",
      "title": "Rowan Trees in Autumn",
      "ticketTitle": "rowan trees in autumn",
      "year": "1892",
      "artist": "Ivan Shishkin",
      "collection": "Collezione privata",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/shishkin-rowan-trees-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:%D0%98%D0%B2%D0%B0%D0%BD_%D0%98._%D0%A8%D0%B8%D1%88%D0%BA%D0%B8%D0%BD_-_%D0%A0%D1%8F%D0%B1%D0%B8%D0%BD%D1%8B_%D0%BE%D1%81%D0%B5%D0%BD%D1%8C%D1%8E.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:%D0%98%D0%B2%D0%B0%D0%BD_%D0%98._%D0%A8%D0%B8%D1%88%D0%BA%D0%B8%D0%BD_-_%D0%A0%D1%8F%D0%B1%D0%B8%D0%BD%D1%8B_%D0%BE%D1%81%D0%B5%D0%BD%D1%8C%D1%8E.jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; verificato sulla pagina Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "kuindzhi-autumn-mud",
      "title": "Autumn Mud",
      "ticketTitle": "autumn mud",
      "year": "1872",
      "artist": "Arkhip Kuindzhi",
      "collection": "State Russian Museum, Saint Petersburg",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/kuindzhi-autumn-mud.webp",
      "sourceUrl": "https://rmgallery.rusmuseumvrm.ru/ru/5379",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Kuindzhi_The_autumn_slush.jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; riproduzione pulita Commons; anno 1872 verificato dal Russian Museum",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "daubigny-autumnal-floodplain-landscape",
      "title": "Autumnal Floodplain Landscape (Herbstliche Aulandschaft)",
      "ticketTitle": "autumnal floodplain landscape (herbstliche aulandschaft)",
      "year": "1867",
      "artist": "Charles-François Daubigny",
      "collection": "Belvedere, Vienna",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/daubigny-autumnal-floodplain-landscape.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Charles-Fran%C3%A7ois_Daubigny_-_Herbstliche_Aulandschaft_-_4467_-_%C3%96sterreichische_Galerie_Belvedere.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Charles-Fran%C3%A7ois_Daubigny_-_Herbstliche_Aulandschaft_-_4467_-_%C3%96sterreichische_Galerie_Belvedere.jpg",
      "sourceLicenseStatus": "Österreichische Galerie Belvedere / Wikimedia Commons — CC BY-SA 4.0; https://creativecommons.org/licenses/by-sa/4.0/; conversione WebP e riduzione dell’immagine originaria",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    },
    {
      "id": "friedrich-forest-late-autumn",
      "title": "Forest in Late Autumn (Wald im Spätherbst)",
      "ticketTitle": "forest in late autumn (wald im spätherbst)",
      "year": "1835",
      "artist": "Caspar David Friedrich",
      "collection": "Angermuseum, Erfurt",
      "medium": "Olio su tela",
      "imageUrl": "/images/seasonal/friedrich-forest-late-autumn.webp",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Wald_im_Sp%C3%A4therbst.jpg",
      "linkKind": "source",
      "imageSourceUrl": "https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Wald_im_Sp%C3%A4therbst.jpg",
      "sourceLicenseStatus": "Public Domain / PD-Art; https://creativecommons.org/publicdomain/mark/1.0/; The Yorck Project, riproduzione frontale verificata su Commons",
      "revealPosition": "50% 50%",
      "postcardPosition": "50% 50%",
      "ticketAlignment": "xMidYMid",
      "tone": "balanced"
    }
  ],
};

const EARLY_AUTUMN_ARTWORK_IDS = [
  "halle-vendanges-automne",
  "goya-vendimia-otono",
  "monet-autumn-argenteuil",
  "levitan-golden-autumn",
  "poussin-automne",
  "valckenborch-autumn-september",
  "cole-catskill-early-autumn",
  "renoir-autumn-landscape",
  "church-autumn",
  "homer-autumn-tree-tops",
  "arcimboldo-lautomne-autumn",
  "courbet-forest-in-autumn",
  "sisley-autumn-banks-of-the-seine-near-bougival",
  "pissarro-big-walnut-autumn-morning-eragny",
  "millet-haystacks-autumn",
  "chase-gathering-autumn-flowers",
  "boucher-autumn",
  "inness-early-autumn-montclair",
  "lacombe-autumn-the-chestnut-gatherers",
  "ranson-vignes-la-vigne",
  "robbins-autumn-leaves",
  "polenov-golden-autumn",
  "bastien-lepage-october"
] as const;

const FULL_AUTUMN_ARTWORK_IDS = [
  "millais-autumn-leaves",
  "courbet-la-mer-en-automne-autumn-sea",
  "grimshaw-october-gold",
  "millais-chill-october",
  "klimt-beech-grove",
  "bruegel-return-herd",
  "grimshaw-autumn-glory-the-old-mill",
  "cropsey-hudson-autumn",
  "inness-october",
  "monet-autumn-on-seine-argenteuil",
  "levitan-sokolniki",
  "gauguin-autumn-at-pont-aven-the-aven-running-through-pont-aven",
  "shishkin-autumn",
  "monet-stacks-of-wheat-end-of-day-autumn",
  "van-gogh-four-trees",
  "inness-sunny-autumn-day",
  "inness-near-village-october",
  "pissarro-automne-peupliers-eragny-autumn-poplars-eragny",
  "cropsey-sugar-loaf",
  "hodler-herbstabend-autumn-evening",
  "van-gogh-red-vineyard",
  "sisley-bank-seine-autumn-1876",
  "cole-crawford-notch",
  "slavicek-brizova-nalada-birch-mood-birch-forest",
  "gifford-october-catskills",
  "klimt-tannenwald-i-fir-wood-i",
  "richards-october",
  "brendekilde-wooded-path-in-autumn",
  "osslund-hosten-autumn",
  "kandinsky-herbst-in-bayern-autumn-in-bavaria",
  "cassatt-autumn-portrait-lydia"
] as const;

const LATE_AUTUMN_ARTWORK_IDS = [
  "harrison-november",
  "grimshaw-autumn-regrets",
  "gogh-avenue-of-poplars-in-autumn",
  "gogh-the-mulberry-tree",
  "munch-autumn-landscape",
  "east-autumn-in-the-valley-of-the-ouse-sussex",
  "philipsen-late-autumn-day-in-the-jgersborg-deer-park-north-of-copenhagen",
  "harris-croham-hurst-surrey-the-last-blush-of-autumn",
  "caillebotte-small-arm-seine-autumn",
  "homer-autumn-1877",
  "short-new-forest-in-autumn",
  "munch-autumn-colours",
  "murphy-autumn",
  "raffaelli-street-in-asnieres",
  "ruszczyc-pustka-stare-gniazdo-wind-in-autumn-emptiness",
  "metcalf-autumn-glory",
  "shishkin-autumn-krestovsky-island",
  "munch-autumn-ploughing",
  "shishkin-rowan-trees-autumn",
  "kuindzhi-autumn-mud",
  "daubigny-autumnal-floodplain-landscape",
  "sargent-autumn-leaves",
  "renoir-versailles",
  "friedrich-forest-late-autumn",
  "moras-herbstwald-autumn-forest",
  "munch-the-arbour-in-late-autumn",
  "sisley-white-hoarfrost-saint-martins-summer",
  "corot-italian-landscape-near-marino-in-autumn",
  "monet-grainstacks-white-frost-effect",
  "gogh-avenue-of-poplars-at-sunset",
  "gogh-ravine",
  "pissarro-the-cabbage-field-pontoise",
  "cezanne-autumn-landscape-barnes",
  "monet-the-bodmer-oak-fontainebleau-forest",
  "gauguin-les-alyscamps"
] as const;

const DEFAULT_SEASONAL_PERIODS: Record<SeasonId, readonly SeasonalArtworkPeriod[]> = {
  spring: [
    {
      id: 'spring',
      label: 'Intera stagione',
      start: '03-21',
      end: '06-20',
      artworkIds: (SEASONAL_ARTWORKS.spring ?? []).map((artwork) => artwork.id),
    },
  ],
  summer: [
    {
      id: 'summer',
      label: 'Intera stagione',
      start: '06-21',
      end: '09-22',
      artworkIds: (SEASONAL_ARTWORKS.summer ?? []).map((artwork) => artwork.id),
    },
  ],
  autumn: [
    { id: 'early-autumn', label: 'Inizio autunno', start: '09-23', end: '10-15', artworkIds: EARLY_AUTUMN_ARTWORK_IDS },
    { id: 'full-autumn', label: 'Pieno autunno', start: '10-16', end: '11-15', artworkIds: FULL_AUTUMN_ARTWORK_IDS },
    { id: 'late-autumn', label: 'Tardo autunno', start: '11-16', end: '12-20', artworkIds: LATE_AUTUMN_ARTWORK_IDS },
  ],
  winter: [
    {
      id: 'winter',
      label: 'Intera stagione',
      start: '12-21',
      end: '03-20',
      artworkIds: (SEASONAL_ARTWORKS.winter ?? []).map((artwork) => artwork.id),
    },
  ],
};

const SEASONAL_ARTWORK_IDS = new Set(
  Object.values(SEASONAL_ARTWORKS).flatMap((artworks) => artworks?.map((artwork) => artwork.id) ?? []),
);

const SEASONAL_TEXT_FIELDS = ['title', 'artist', 'year', 'collection', 'medium'] as const;
const SEASONAL_URL_FIELDS = ['museumUrl', 'imageSourceUrl'] as const;
const SEASONAL_ARTWORK_TICKET_ALIGNMENTS = new Set<SeasonalArtwork['ticketAlignment']>([
  'xMinYMin', 'xMidYMin', 'xMaxYMin',
  'xMinYMid', 'xMidYMid', 'xMaxYMid',
  'xMinYMax', 'xMidYMax', 'xMaxYMax',
]);
const SEASONAL_ARTWORK_TONES = new Set<SeasonalArtworkTone>(['bright', 'balanced', 'dense']);
const SEASON_IDS = new Set<SeasonId>(['spring', 'summer', 'autumn', 'winter']);

export function getSeasonalArtworkPostcardPosition(
  artwork: Pick<SeasonalArtwork, 'postcardPosition' | 'revealPosition'>,
): string {
  return artwork.postcardPosition ?? artwork.revealPosition ?? 'center center';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(value: object | undefined, key: string): boolean {
  return Boolean(value && Object.prototype.hasOwnProperty.call(value, key));
}

function sanitizeText(value: unknown, maximum: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().slice(0, maximum);
  return normalized || undefined;
}

function sanitizeMonthDay(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim();
  if (!/^\d{2}-\d{2}$/u.test(normalized)) return undefined;

  const [month, day] = normalized.split('-').map(Number);
  const date = new Date(Date.UTC(2028, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return normalized;
}

function sanitizeSeasonalUrl(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().slice(0, 2_000);
  if (!normalized) return null;

  try {
    const url = new URL(normalized);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function sanitizeStoragePath(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (!isSeasonalArtworkStoragePath(value)) return undefined;
  return value;
}

function sanitizePositiveInteger(value: unknown, maximum: number): number | undefined {
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > maximum) return undefined;
  return Number(value);
}

function sanitizeSeasonId(value: unknown): SeasonId | undefined {
  return typeof value === 'string' && SEASON_IDS.has(value as SeasonId) ? value as SeasonId : undefined;
}

function sanitizeUploadedArtworkId(value: string): boolean {
  return /^seasonal-[a-f0-9-]{20,100}$/u.test(value);
}

function sanitizeArtworkOverride(
  id: string,
  rawOverride: Record<string, unknown>,
): SeasonalArtworkMetadataOverride | undefined {
  const override: SeasonalArtworkMetadataOverride = {};
  if (typeof rawOverride.active === 'boolean') override.active = rawOverride.active;
  const textLimits = { title: 240, artist: 180, year: 80, collection: 240, medium: 180 } as const;
  for (const field of SEASONAL_TEXT_FIELDS) {
    const normalized = sanitizeText(rawOverride[field], textLimits[field]);
    if (normalized) override[field] = normalized;
  }
  const sourceLicenseStatus = sanitizeText(rawOverride.sourceLicenseStatus, 180);
  if (sourceLicenseStatus) override.sourceLicenseStatus = sourceLicenseStatus;
  for (const field of SEASONAL_URL_FIELDS) {
    if (!hasOwn(rawOverride, field)) continue;
    const normalized = sanitizeSeasonalUrl(rawOverride[field]);
    if (normalized !== undefined) override[field] = normalized;
  }

  if (hasOwn(rawOverride, 'storagePath')) {
    const storagePath = sanitizeStoragePath(rawOverride.storagePath);
    if (storagePath !== undefined) override.storagePath = storagePath;
  }
  const storageOriginalName = sanitizeText(rawOverride.storageOriginalName, 240);
  if (storageOriginalName) override.storageOriginalName = storageOriginalName;
  const storageByteSize = sanitizePositiveInteger(rawOverride.storageByteSize, 4 * 1024 * 1024);
  if (storageByteSize !== undefined) override.storageByteSize = storageByteSize;
  const storageWidth = sanitizePositiveInteger(rawOverride.storageWidth, 6_000);
  if (storageWidth !== undefined) override.storageWidth = storageWidth;
  const storageHeight = sanitizePositiveInteger(rawOverride.storageHeight, 6_000);
  if (storageHeight !== undefined) override.storageHeight = storageHeight;

  const season = sanitizeSeasonId(rawOverride.season);
  if (season) override.season = season;
  const ticketTitle = sanitizeText(rawOverride.ticketTitle, 240);
  if (ticketTitle) override.ticketTitle = ticketTitle;
  const revealPosition = sanitizeText(rawOverride.revealPosition, 80);
  if (revealPosition) override.revealPosition = revealPosition;
  const postcardPosition = sanitizeText(rawOverride.postcardPosition, 80);
  if (postcardPosition) override.postcardPosition = postcardPosition;
  if (typeof rawOverride.ticketAlignment === 'string' && SEASONAL_ARTWORK_TICKET_ALIGNMENTS.has(rawOverride.ticketAlignment as SeasonalArtwork['ticketAlignment'])) {
    override.ticketAlignment = rawOverride.ticketAlignment as SeasonalArtwork['ticketAlignment'];
  }
  if (typeof rawOverride.tone === 'string' && SEASONAL_ARTWORK_TONES.has(rawOverride.tone as SeasonalArtworkTone)) {
    override.tone = rawOverride.tone as SeasonalArtworkTone;
  }

  if (!SEASONAL_ARTWORK_IDS.has(id)) {
    const isCompleteUploadedRecord = sanitizeUploadedArtworkId(id)
      && Boolean(override.season)
      && Boolean(override.storagePath)
      && Boolean(override.title)
      && Boolean(override.artist)
      && override.imageSourceUrl;
    if (!isCompleteUploadedRecord) return undefined;
  }

  return Object.keys(override).length > 0 ? override : undefined;
}

export function sanitizeSeasonalArtworkConfig(value: unknown): SeasonalArtworkConfig {
  if (!isRecord(value)) return { ...EMPTY_SEASONAL_ARTWORK_CONFIG };

  const artworks: Record<string, SeasonalArtworkMetadataOverride> = {};
  if (isRecord(value.artworks)) {
    for (const [id, rawOverride] of Object.entries(value.artworks)) {
      if (!isRecord(rawOverride)) continue;
      const override = sanitizeArtworkOverride(id, rawOverride);
      if (override) artworks[id] = override;
    }
  }

  const periods: Partial<Record<SeasonId, SeasonalArtworkPeriodOverride[]>> = {};
  if (isRecord(value.periods)) {
    for (const season of Object.keys(DEFAULT_SEASONAL_PERIODS) as SeasonId[]) {
      const rawPeriods = value.periods[season];
      if (!Array.isArray(rawPeriods)) continue;

      const knownPeriodIds = new Set(DEFAULT_SEASONAL_PERIODS[season].map((period) => period.id));
      const knownArtworkIds = new Set([
        ...SEASONAL_ARTWORK_IDS,
        ...Object.keys(artworks),
      ]);
      const sanitizedPeriods = rawPeriods.flatMap((rawPeriod) => {
        if (!isRecord(rawPeriod) || typeof rawPeriod.id !== 'string' || !knownPeriodIds.has(rawPeriod.id)) return [];
        const period: SeasonalArtworkPeriodOverride = { id: rawPeriod.id };
        for (const field of ['start', 'end'] as const) {
          if (!hasOwn(rawPeriod, field)) continue;
          const normalized = sanitizeMonthDay(rawPeriod[field]);
          if (normalized !== undefined) period[field] = normalized;
        }
        if (hasOwn(rawPeriod, 'artworkIds') && Array.isArray(rawPeriod.artworkIds)) {
          period.artworkIds = [...new Set(rawPeriod.artworkIds.filter((id): id is string => (
            typeof id === 'string' && knownArtworkIds.has(id)
          )))];
        }
        return Object.keys(period).length > 1 ? [period] : [];
      });

      if (sanitizedPeriods.length > 0) periods[season] = sanitizedPeriods;
    }
  }

  return { artworks, periods };
}

export function getSeasonalArtworkPeriods(
  season: SeasonId,
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): SeasonalArtworkPeriod[] {
  const overrides = config.periods[season] ?? [];
  const periods = DEFAULT_SEASONAL_PERIODS[season].map((period) => {
    const override = overrides.find((candidate) => candidate.id === period.id);
    return {
      ...period,
      start: override && hasOwn(override, 'start') ? override.start ?? null : period.start,
      end: override && hasOwn(override, 'end') ? override.end ?? null : period.end,
      artworkIds: override && hasOwn(override, 'artworkIds')
        ? override.artworkIds ?? []
        : period.artworkIds,
    };
  });

  const seenArtworkIds = new Set<string>();
  return periods.map((period) => ({
    ...period,
    artworkIds: period.artworkIds.filter((id) => {
      if (seenArtworkIds.has(id)) return false;
      seenArtworkIds.add(id);
      return true;
    }),
  }));
}

function resolveUrlField(
  artwork: SeasonalArtwork,
  override: SeasonalArtworkMetadataOverride | undefined,
  field: 'museumUrl' | 'imageSourceUrl',
): string {
  if (hasOwn(override, field)) return override?.[field] ?? '';

  if (field === 'museumUrl') {
    return artwork.museumUrl ?? (artwork.linkKind === 'museum' ? artwork.sourceUrl : '');
  }
  return artwork.imageSourceUrl ?? (artwork.linkKind === 'source' ? artwork.sourceUrl : '');
}

export function resolveSeasonalArtwork(
  artwork: SeasonalArtwork,
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): SeasonalArtwork {
  const override = config.artworks[artwork.id];
  const museumUrl = resolveUrlField(artwork, override, 'museumUrl');
  const imageSourceUrl = resolveUrlField(artwork, override, 'imageSourceUrl');
  const hasExplicitUrlOverride = hasOwn(override, 'museumUrl') || hasOwn(override, 'imageSourceUrl');

  const storagePath = hasOwn(override, 'storagePath')
    ? override?.storagePath ?? undefined
    : artwork.storagePath;
  const storageUrl = storagePath ? getSeasonalArtworkStorageUrl(storagePath) : '';

  return {
    ...artwork,
    ...Object.fromEntries(
      SEASONAL_TEXT_FIELDS.flatMap((field) => (
        typeof override?.[field] === 'string' ? [[field, override[field]]] : []
      )),
    ),
    ...(typeof override?.ticketTitle === 'string' ? { ticketTitle: override.ticketTitle } : {}),
    ...(typeof override?.revealPosition === 'string' ? { revealPosition: override.revealPosition } : {}),
    ...(typeof override?.postcardPosition === 'string' ? { postcardPosition: override.postcardPosition } : {}),
    ...(override?.ticketAlignment ? { ticketAlignment: override.ticketAlignment } : {}),
    ...(override?.tone ? { tone: override.tone } : {}),
    museumUrl: museumUrl || undefined,
    imageSourceUrl: imageSourceUrl || undefined,
    sourceLicenseStatus: override?.sourceLicenseStatus ?? artwork.sourceLicenseStatus,
    storagePath,
    storageOriginalName: override?.storageOriginalName ?? artwork.storageOriginalName,
    storageByteSize: override?.storageByteSize ?? artwork.storageByteSize,
    storageWidth: override?.storageWidth ?? artwork.storageWidth,
    storageHeight: override?.storageHeight ?? artwork.storageHeight,
    season: override?.season ?? artwork.season,
    imageUrl: storageUrl || artwork.imageUrl,
    sourceUrl: museumUrl || imageSourceUrl || (hasExplicitUrlOverride ? '' : artwork.sourceUrl),
    linkKind: museumUrl ? 'museum' : 'source',
    active: override?.active ?? artwork.active ?? true,
  };
}

function createUploadedSeasonalArtwork(
  id: string,
  entry: SeasonalArtworkMetadataOverride,
): SeasonalArtwork | undefined {
  if (!entry.season || !entry.storagePath || !entry.title || !entry.artist || !entry.imageSourceUrl) return undefined;
  const museumUrl = entry.museumUrl ?? undefined;
  const imageSourceUrl = entry.imageSourceUrl;
  const title = entry.title;
  return {
    id,
    title,
    ticketTitle: entry.ticketTitle ?? title.toLocaleLowerCase('it-IT'),
    year: entry.year ?? 'senza data',
    artist: entry.artist,
    collection: entry.collection ?? 'Collocazione non indicata',
    medium: entry.medium ?? 'Tecnica non indicata',
    imageUrl: getSeasonalArtworkStorageUrl(entry.storagePath),
    sourceUrl: museumUrl || imageSourceUrl,
    linkKind: museumUrl ? 'museum' : 'source',
    revealPosition: entry.revealPosition ?? '50% 50%',
    postcardPosition: entry.postcardPosition ?? entry.revealPosition ?? '50% 50%',
    ticketAlignment: entry.ticketAlignment ?? 'xMidYMid',
    tone: entry.tone ?? 'balanced',
    museumUrl,
    imageSourceUrl,
    sourceLicenseStatus: entry.sourceLicenseStatus,
    storagePath: entry.storagePath,
    storageOriginalName: entry.storageOriginalName,
    storageByteSize: entry.storageByteSize,
    storageWidth: entry.storageWidth,
    storageHeight: entry.storageHeight,
    season: entry.season,
    active: entry.active !== false,
  };
}

function getUploadedSeasonalArtworks(
  season: SeasonId | undefined,
  config: SeasonalArtworkConfig,
): SeasonalArtwork[] {
  return Object.entries(config.artworks).flatMap(([id, entry]) => {
    if (SEASONAL_ARTWORK_IDS.has(id) || (season && entry.season !== season)) return [];
    const artwork = createUploadedSeasonalArtwork(id, entry);
    return artwork ? [artwork] : [];
  });
}

export function sanitizeSeasonalArtworkPreview(value: unknown): SeasonalArtwork | undefined {
  if (!isRecord(value)) return undefined;
  const requiredFields = ['id', 'title', 'ticketTitle', 'year', 'artist', 'collection', 'medium', 'imageUrl', 'sourceUrl', 'linkKind', 'revealPosition', 'ticketAlignment', 'tone'] as const;
  if (requiredFields.some((field) => typeof value[field] !== 'string')) return undefined;
  if (!(value.imageUrl as string).startsWith('/') && !(value.imageUrl as string).startsWith('https://')) return undefined;
  if (value.linkKind !== 'museum' && value.linkKind !== 'source') return undefined;
  if (!SEASONAL_ARTWORK_TICKET_ALIGNMENTS.has(value.ticketAlignment as SeasonalArtwork['ticketAlignment'])) return undefined;
  if (!SEASONAL_ARTWORK_TONES.has(value.tone as SeasonalArtworkTone)) return undefined;

  return {
    id: value.id as string,
    title: value.title as string,
    ticketTitle: value.ticketTitle as string,
    year: value.year as string,
    artist: value.artist as string,
    collection: value.collection as string,
    medium: value.medium as string,
    imageUrl: value.imageUrl as string,
    sourceUrl: value.sourceUrl as string,
    linkKind: value.linkKind as SeasonalArtworkLinkKind,
    revealPosition: value.revealPosition as string,
    postcardPosition: typeof value.postcardPosition === 'string' ? value.postcardPosition : undefined,
    ticketAlignment: value.ticketAlignment as SeasonalArtwork['ticketAlignment'],
    tone: value.tone as SeasonalArtworkTone,
    museumUrl: typeof value.museumUrl === 'string' ? value.museumUrl : undefined,
    imageSourceUrl: typeof value.imageSourceUrl === 'string' ? value.imageSourceUrl : undefined,
    sourceLicenseStatus: typeof value.sourceLicenseStatus === 'string' ? value.sourceLicenseStatus : undefined,
    storagePath: typeof value.storagePath === 'string' && isSeasonalArtworkStoragePath(value.storagePath) ? value.storagePath : undefined,
    storageOriginalName: typeof value.storageOriginalName === 'string' ? value.storageOriginalName : undefined,
    storageByteSize: typeof value.storageByteSize === 'number' ? value.storageByteSize : undefined,
    storageWidth: typeof value.storageWidth === 'number' ? value.storageWidth : undefined,
    storageHeight: typeof value.storageHeight === 'number' ? value.storageHeight : undefined,
    season: sanitizeSeasonId(value.season),
    active: value.active !== false,
  };
}

export function getSeasonalArtworkById(
  id: string,
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): SeasonalArtwork | undefined {
  for (const artworks of Object.values(SEASONAL_ARTWORKS)) {
    const artwork = artworks?.find((candidate) => candidate.id === id);
    if (artwork) return resolveSeasonalArtwork(artwork, config);
  }
  const uploadedArtwork = getUploadedSeasonalArtworks(undefined, config).find((artwork) => artwork.id === id);
  return uploadedArtwork ? resolveSeasonalArtwork(uploadedArtwork, config) : undefined;
}

export function getSeasonalArtworkCollection(
  season: SeasonId,
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): SeasonalArtworkCollection {
  const artworks = [
    ...(SEASONAL_ARTWORKS[season] ?? []),
    ...getUploadedSeasonalArtworks(season, config),
  ].map((artwork) => resolveSeasonalArtwork(artwork, config));
  const artworkById = new Map(artworks.map((artwork) => [artwork.id, artwork]));
  const periods = getSeasonalArtworkPeriods(season, config).map((period) => {
    const periodArtworks = period.artworkIds
      .map((id) => artworkById.get(id))
      .filter((artwork): artwork is SeasonalArtwork => Boolean(artwork));
    return {
      ...period,
      artworks: periodArtworks,
      activeCount: periodArtworks.filter((artwork) => artwork.active !== false).length,
    };
  });

  return { season, artworks, periods };
}

/** Complete season catalog for cross-season editor indexes and validation. */
export function getAllSeasonalArtworkCatalog(
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): SeasonalArtwork[] {
  const byId = new Map<string, SeasonalArtwork>();
  for (const season of SEASONAL_ARTWORK_SEASONS) {
    for (const artwork of getSeasonalArtworkCollection(season, config).artworks) {
      if (!byId.has(artwork.id)) byId.set(artwork.id, { ...artwork, season: artwork.season ?? season });
    }
  }
  return [...byId.values()];
}

function isMonthDayWithinRange(value: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  return start <= end
    ? value >= start && value <= end
    : value >= start || value <= end;
}

function dayOffsetFromPeriodStart(dataIso: string, start: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(dataIso);
  if (!match) return 0;
  const [, yearValue, monthValue, dayValue] = match;
  const year = Number(yearValue);
  const current = Date.UTC(year, Number(monthValue) - 1, Number(dayValue));
  const [startMonth, startDay] = start.split('-').map(Number);
  let startYear = year;
  if (`${monthValue}-${dayValue}` < start) startYear -= 1;
  const periodStart = Date.UTC(startYear, startMonth - 1, startDay);
  return Math.max(0, Math.floor((current - periodStart) / 86_400_000));
}

function getArtworkForDateFromPeriods(
  dataIso: string,
  collection: SeasonalArtworkCollection,
): SeasonalArtwork | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!match) return undefined;

  const monthDay = `${match[2]}-${match[3]}`;
  const period = collection.periods.find((candidate) => (
    candidate.artworkIds.length > 0
    && isMonthDayWithinRange(monthDay, candidate.start, candidate.end)
  ));
  if (!period?.start) return undefined;

  const activeArtworks = period.artworks.filter((artwork) => artwork.active !== false);
  if (!activeArtworks.length) return undefined;
  const dayOffset = dayOffsetFromPeriodStart(dataIso, period.start);
  return activeArtworks[dayOffset % activeArtworks.length];
}

function hashDate(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getSeasonalArtwork(
  season: SeasonId,
  dataIso = 'seasonal-default',
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): SeasonalArtwork | undefined {
  const collection = getSeasonalArtworkCollection(season, config);
  const assignedIds = new Set(collection.periods.flatMap((period) => period.artworkIds));
  const artworks = collection.artworks
    .filter((artwork) => assignedIds.has(artwork.id))
    .filter((artwork) => artwork.active !== false);
  if (!artworks.length) return undefined;
  if (artworks.length === 1) return artworks[0];

  const scheduledArtwork = getArtworkForDateFromPeriods(dataIso, collection);
  if (scheduledArtwork) return scheduledArtwork;

  // Respect the curated autumn windows exactly outside configured periods.
  if (season === 'autumn' && /^\d{4}-\d{2}-\d{2}$/.test(dataIso)) return undefined;

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!dateMatch) return artworks[hashDate(`${season}:${dataIso}`) % artworks.length];

  const [, year, month, day] = dateMatch;
  const orderedArtworks = [...artworks].sort((first, second) => (
    hashDate(`${season}:${year}:${first.id}`) - hashDate(`${season}:${year}:${second.id}`)
  ));
  const utcDay = Math.floor(Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86_400_000);

  return orderedArtworks[((utcDay % orderedArtworks.length) + orderedArtworks.length) % orderedArtworks.length];
}

/** Resolve every calendar date on which an artwork wins the public rotation in a reference year. */
export function getSeasonalArtworkDatesForYear(
  artworkId: string,
  year: number,
  config: SeasonalArtworkConfig = EMPTY_SEASONAL_ARTWORK_CONFIG,
): string[] {
  if (!artworkId || !Number.isInteger(year) || year < 1000 || year > 9999) return [];
  const firstDay = Date.UTC(year, 0, 1);
  const dayCount = (Date.UTC(year + 1, 0, 1) - firstDay) / 86_400_000;
  const dates: string[] = [];

  for (let offset = 0; offset < dayCount; offset += 1) {
    const date = new Date(firstDay + offset * 86_400_000).toISOString().slice(0, 10);
    if (getSeasonalArtwork(getSeason(date), date, config)?.id === artworkId) dates.push(date);
  }

  return dates;
}

const ARTWORK_TRANSLATIONS: Record<string, { title?: string; collection?: string; year?: string }> = {
  "halle-vendanges-automne": {"title":"Les Vendanges ou l’Automne","collection":"Château de Versailles, Petit Trianon"},
  "goya-vendimia-otono": {"title":"La vendimia o El Otoño","collection":"Museo Nacional del Prado, Madrid"},
  "poussin-automne": {"title":"L’Automne / La Grappe de Canaan","collection":"Musée du Louvre, Paris"},
  "boucher-autumn": {"title":"The Four Seasons: Autumn","collection":"The Frick Collection, New York"},

  "monet-autumn-argenteuil": {"title":"Autumn Effect at Argenteuil","collection":"The Courtauld Gallery, London"},
  "levitan-golden-autumn": {"title":"Golden Autumn","collection":"State Tretyakov Gallery, Moscow"},
  "church-autumn": {"title":"Autumn","collection":"Museo Nacional Thyssen-Bornemisza, Madrid"},
  "valckenborch-autumn-september": {"title":"Herbstlandschaft (September)","collection":"Kunsthistorisches Museum, Vienna"},
  "renoir-autumn-landscape": {"title":"Autumn Landscape (Paysage d’automne)","collection":"Barnes Foundation, Philadelphia"},
  "cole-catskill-early-autumn": {"title":"View on the Catskill—Early Autumn","collection":"The Metropolitan Museum of Art, New York"},
  "millet-haystacks-autumn": {"title":"Haystacks: Autumn","collection":"The Metropolitan Museum of Art, New York"},
  "chase-gathering-autumn-flowers": {"title":"Gathering Autumn Flowers","collection":"National Gallery of Art, Washington"},
  "homer-autumn-tree-tops": {"title":"Autumn Tree Tops","collection":"Cooper Hewitt, Smithsonian Design Museum, New York"},
  "bastien-lepage-october": {"title":"October (Saison d’octobre)","collection":"National Gallery of Victoria, Melbourne"},
  "millais-autumn-leaves": {"title":"Autumn Leaves","collection":"Manchester Art Gallery"},
  "grimshaw-october-gold": {"title":"October Gold","collection":"Collezione privata"},
  "klimt-beech-grove": {"title":"Buchenwald I / Beech Grove I","collection":"Albertinum – Galerie Neue Meister, Dresden"},
  "bruegel-return-herd": {"title":"The Return of the Herd (Autumn)","collection":"Kunsthistorisches Museum, Vienna"},
  "cropsey-hudson-autumn": {"title":"Autumn — On the Hudson River","collection":"National Gallery of Art, Washington"},
  "inness-october": {"title":"October","collection":"LACMA, Los Angeles"},
  "levitan-sokolniki": {"title":"Autumn Day. Sokolniki","collection":"State Tretyakov Gallery, Moscow"},
  "shishkin-autumn": {"title":"Autumn","collection":"Collezione privata"},
  "van-gogh-four-trees": {"title":"Autumn Landscape with Four Trees","collection":"Kröller-Müller Museum, Otterlo"},
  "inness-near-village-october": {"title":"Near the Village, October","collection":"Cincinnati Art Museum"},
  "cropsey-sugar-loaf": {"title":"Autumn Landscape, Sugar Loaf Mountain, Orange County, New York","collection":"The Metropolitan Museum of Art, New York"},
  "van-gogh-red-vineyard": {"title":"The Red Vineyard","collection":"Pushkin State Museum of Fine Arts, Moscow"},
  "cole-crawford-notch": {"title":"A View of the Mountain Pass Called the Notch of the White Mountains (Crawford Notch)","collection":"National Gallery of Art, Washington"},
  "gifford-october-catskills": {"title":"October in the Catskills","collection":"High Museum of Art, Atlanta"},
  "richards-october": {"title":"October","collection":"National Gallery of Art, Washington"},
  'botticelli-primavera': {
    title: 'Primavera',
    collection: 'Uffizi Gallery, Florence',
  },
  'van-gogh-wheat-field-cypresses': {
    title: 'A Wheatfield with Cypresses',
    collection: 'The Metropolitan Museum of Art, New York',
  },
  'van-gogh-summer-evening': {
    title: 'Summer Evening',
    collection: 'Kunst Museum Winterthur, Switzerland',
  },
  'renoir-summer-landscape': {
    title: 'Summer Landscape',
    collection: 'Museo Nacional Thyssen-Bornemisza, Madrid',
  },
  'adie-floral-garden-steps': {
    title: 'Steps through a Floral Garden',
    year: 'undated',
    collection: 'Private collection',
  },
  'bruegel-harvesters': {
    title: 'The Harvesters',
    collection: 'The Metropolitan Museum of Art, New York',
  },
  'constable-flatford-mill': {
    title: 'Flatford Mill (Scene on a Navigable River)',
    collection: 'Tate Britain, London',
  },
  'monet-papaveri': {
    title: 'Poppies',
    collection: "Musée d'Orsay, Paris",
  },
  'fuller-golden-hour': {
    title: 'A Golden Hour',
    collection: 'National Gallery of Australia, Canberra',
  },
  'kandinsky-studio-carrozza': {
    title: 'Kallmünz - Nature Study for the Yellow Coach',
    collection: 'National Gallery of Australia, Canberra',
  },
  'edward-hopper-risacca': {
    title: 'Ground Swell',
    collection: 'National Gallery of Art, Washington',
  },
  'vernet-summer-evening': {
    title: 'Summer Evening, Landscape in Italy',
    collection: 'The National Museum of Western Art, Tokyo',
  },
  'friedrich-estate': {
    title: 'Summer',
    collection: 'Neue Pinakothek, Munich',
  },
  'sisley-estate-bougival': {
    title: 'Summer at Bougival',
    collection: 'Stiftung Sammlung E. G. Bührle, Zurich',
  },
  'homer-breezing-up': {
    title: 'Breezing Up (A Fair Wind)',
    collection: 'National Gallery of Art, Washington',
  },
  'koekkoek-summer-day-dutch': {
    title: "A Summer's Day on a Dutch River",
    collection: 'Private collection',
  },
  'klimt-cottage-garden': {
    title: 'Cottage Garden',
    collection: 'Private collection',
  },
  'sisley-ponte-moret': {
    title: 'The Bridge at Moret',
    collection: "Musée d'Orsay, Paris",
  },
  'godward-dolce-far-niente': {
    title: 'Dolce Far Niente',
    collection: 'Private collection',
  },
  'monet-ninfee': {
    title: 'Water Lilies',
    collection: 'Art Institute of Chicago',
  },
  'sohlberg-notte-destate': {
    title: 'Summer Night',
    collection: 'National Museum, Oslo',
  },
  'tuxen-sommerdag-skagen': {
    title: 'A Summer\'s Day at Skagen Sønderstrand',
    collection: 'Private collection',
  },
};

export function getLocalizedSeasonalArtwork(
  artwork: SeasonalArtwork | undefined,
  language: string,
): SeasonalArtwork | undefined {
  if (!artwork || language === 'IT') return artwork;
  
  const translation = ARTWORK_TRANSLATIONS[artwork.id];
  if (!translation) return artwork;
  
  return {
    ...artwork,
    title: translation.title || artwork.title,
    collection: translation.collection || artwork.collection,
    year: translation.year || artwork.year,
  };
}
