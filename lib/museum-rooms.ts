export type MuseumRoomPreset = Readonly<{
  id: string;
  imageUrl: string;
  wallColor: string;
  active: boolean;
}>;

const SAGE_ROOM: MuseumRoomPreset = {
  id: 'sage',
  imageUrl: '/images/museum-room-sage.webp',
  wallColor: '#494b3c',
  active: true,
};

export const MUSEUM_ROOM_PRESETS: readonly MuseumRoomPreset[] = [
  SAGE_ROOM,
  {
    id: 'ivory',
    imageUrl: '/images/museum-room-ivory-oak.webp',
    wallColor: '#e8dfcc',
    // Temporarily active for local visual review with the existing room geometry.
    active: true,
  },
  {
    id: 'blue',
    imageUrl: '/images/museum-room-blue-limestone.webp',
    wallColor: '#506070',
    active: true,
  },
  {
    id: 'terra',
    imageUrl: '/images/museum-room-sienna-parquet.webp',
    wallColor: '#9a5c3f',
    active: true,
  },
  {
    id: 'mineral',
    imageUrl: '/images/museum-room-mineral-stone.webp',
    wallColor: '#c9c2b7',
    active: true,
  },
];

/** Stable across renders, languages and viewports; never depends on the local clock. */
export function getMuseumRoomPreset(
  dataIso = '',
  artworkId = '',
  presets: readonly MuseumRoomPreset[] = MUSEUM_ROOM_PRESETS,
): MuseumRoomPreset {
  const active = presets.filter((preset) => preset.active);
  if (active.length === 0) return SAGE_ROOM;
  const seed = `museum-room:${dataIso}:${artworkId}`;
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619) >>> 0;
  }
  return active[hash % active.length];
}
