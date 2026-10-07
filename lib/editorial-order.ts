export const EDITORIAL_SECTIONS = [
  { id: 'author', label: 'Figura' },
  { id: 'quote', label: 'Citazione' },
  { id: 'word', label: 'Parola' },
  { id: 'poem', label: 'Poesia' },
  { id: 'bible', label: 'Bibbia' },
  { id: 'saints', label: 'Santo' },
  { id: 'events', label: 'Accadde oggi' },
  { id: 'trace', label: 'Traccia del giorno' },
  { id: 'music', label: 'Musica' },
  { id: 'art', label: 'Arte' },
] as const;

export type EditorialSectionId = typeof EDITORIAL_SECTIONS[number]['id'];

export const EDITORIAL_MEDIA_FIELDS = [
  { id: 'autore', label: 'Figura del giorno', hint: 'Ritratto o fotografia d’archivio.' },
  { id: 'santi', label: 'Santi', hint: 'Icona, dipinto o immagine del santo.' },
  { id: 'poesia', label: 'Ritratto del poeta', hint: 'Immagine del poeta, indipendente dalla Figura del giorno.' },
  { id: 'musica', label: 'Musica', hint: 'Copertina dell’album o del brano.' },
  { id: 'apod', label: 'Foto astronomica', hint: 'Un’immagine astronomica alternativa.' },
  { id: 'opera', label: 'Opera del giorno', hint: 'Immagine dell’opera da usare nella tavola.' },
] as const;
