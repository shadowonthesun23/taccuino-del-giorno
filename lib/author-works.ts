export type AuthorWork = {
  id: string;
  title: string;
  originalTitle?: string;
  year?: string;
  type?: string;
  cover?: string;
  description?: string;
  note?: string;
  sourceDescription?: string;
  openLibraryWorkId?: string;
  openLibraryCoverId?: number;
  isbn10?: string;
  isbn13?: string;
  googleBooksId?: string;
  source?: 'openlibrary' | 'googlebooks' | 'manual';
};

export type AuthorWorksCollection = {
  authorName: string;
  subtitle?: string;
  quote?: string;
  featuredWorkId?: string;
  works: AuthorWork[];
};

export const PAVESE_WORKS_COLLECTION: AuthorWorksCollection = {
  authorName: 'Cesare Pavese',
  subtitle: 'Una selezione essenziale per entrare nella sua voce.',
  quote: 'Sei libri, sei soglie per attraversare paesaggio, memoria e solitudine.',
  featuredWorkId: 'la-luna-e-i-falo',
  works: [
    {
      id: 'dialoghi-con-leuco',
      title: 'Dialoghi con Leucò',
      year: '1947',
      type: 'dialoghi',
      description: 'Ventisette conversazioni brevi riportano il mito alla misura inquieta dell’uomo. Dei, eroi e mortali parlano di destino, desiderio e perdita con una voce insieme antica e modernissima.',
      note: 'Il mito non come evasione, ma come forma segreta dell’esperienza.',
      openLibraryWorkId: 'OL135288W',
      openLibraryCoverId: 15231385,
      isbn10: '8806151606',
      isbn13: '9788806151607',
      source: 'openlibrary',
    },
    {
      id: 'il-mestiere-di-vivere',
      title: 'Il mestiere di vivere',
      year: '1952',
      type: 'diario',
      cover: 'https://covers.openlibrary.org/b/id/10864224-L.jpg?default=false',
      description: 'Appunti, letture e interrogazioni private compongono il laboratorio più intimo dello scrittore. Una cronaca lucidissima del lavoro letterario e della fatica quotidiana di abitare se stessi.',
      note: 'Una voce senza riparo, consegnata alla pagina giorno dopo giorno.',
      openLibraryWorkId: 'OL135275W',
      openLibraryCoverId: 10864224,
      isbn10: '8806153234',
      isbn13: '9788806153236',
      source: 'openlibrary',
    },
    {
      id: 'la-luna-e-i-falo',
      title: 'La luna e i falò',
      year: '1950',
      type: 'romanzo',
      cover: 'https://covers.openlibrary.org/b/id/8019310-L.jpg?default=false',
      description: 'Un uomo torna nelle Langhe, il paese della sua infanzia, e ritrova un mondo che non esiste più. Tra memorie, assenze e incontri, Pavese racconta la fine di un’epoca e la ricerca dolorosa di un’appartenenza.',
      note: 'Tornare significa misurare la distanza fra il ricordo e ciò che resta.',
      openLibraryWorkId: 'OL10422862W',
      openLibraryCoverId: 8019310,
      isbn10: '8806325167',
      isbn13: '9788806325169',
      source: 'openlibrary',
    },
    {
      id: 'la-casa-in-collina',
      title: 'La casa in collina',
      year: '1948',
      type: 'romanzo',
      cover: 'https://covers.openlibrary.org/b/id/14997669-L.jpg?default=false',
      description: 'Durante la guerra Corrado osserva Torino dalla collina, sospeso fra rifugio e responsabilità. Il paesaggio domestico diventa il luogo di una scelta morale che non può più essere rimandata.',
      note: 'Una coscienza appartata davanti alla Storia che irrompe.',
      openLibraryWorkId: 'OL135270W',
      openLibraryCoverId: 14997669,
      isbn10: '8806118293',
      isbn13: '9788806118297',
      source: 'openlibrary',
    },
    {
      id: 'paesi-tuoi',
      title: 'Paesi tuoi',
      year: '1941',
      type: 'romanzo',
      description: 'La campagna piemontese appare aspra, sensuale e ferita agli occhi di un uomo venuto dalla città. Nel contrasto fra mondi diversi cresce una tensione elementare, fino al suo esito più tragico.',
      note: 'La terra è presenza viva: nutre, trattiene e non dimentica.',
      openLibraryWorkId: 'OL10422863W',
      isbn10: '880639990X',
      isbn13: '9788806399900',
      source: 'openlibrary',
    },
    {
      id: 'verra-la-morte',
      title: 'Verrà la morte e avrà i tuoi occhi',
      year: '1951',
      type: 'poesie',
      cover: 'https://covers.openlibrary.org/b/id/10870255-L.jpg?default=false',
      description: 'Una raccolta estrema e trattenuta, pubblicata dopo la morte dell’autore. L’amore, la solitudine e il congedo trovano una lingua scarna, musicale, capace di restare a lungo nella memoria.',
      note: 'Pochi versi, una luce nuda, il silenzio subito dopo.',
      openLibraryWorkId: 'OL10867192W',
      openLibraryCoverId: 10870255,
      isbn10: '8806026267',
      isbn13: '9788806026264',
      source: 'openlibrary',
    },
  ],
};

export const AUTHOR_WORKS_COLLECTIONS: readonly AuthorWorksCollection[] = [
  PAVESE_WORKS_COLLECTION,
];

export function normalizeAuthorWorksName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('it')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getAuthorWorksCollection(authorName: string) {
  const normalizedAuthorName = normalizeAuthorWorksName(authorName);
  return AUTHOR_WORKS_COLLECTIONS.find(
    (collection) => normalizeAuthorWorksName(collection.authorName) === normalizedAuthorName,
  );
}
