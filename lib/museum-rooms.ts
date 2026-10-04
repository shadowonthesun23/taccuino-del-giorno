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
    // TODO: add the definitive ivory/oak shell with matching geometry, then activate.
    active: false,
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
