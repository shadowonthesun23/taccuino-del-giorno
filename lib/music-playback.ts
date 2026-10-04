import type { MusicTrack } from './music-tracks.ts';

export interface MusicAudio {
  src: string;
  currentTime: number;
  loop: boolean;
  pause(): void;
  load(): void;
  removeAttribute(name: string): void;
}

/** One existing home audio element for the entire ordered collection. */
export class MusicPlaybackSequence {
  private index = 0;
  private items: MusicTrack[];
  revision = 0;
  private readonly audio: MusicAudio;
  private readonly onChange: (track: MusicTrack | null) => void;
  private readonly resume: () => void;

  constructor(
    audio: MusicAudio,
    tracks: MusicTrack[],
    onChange: (track: MusicTrack | null) => void,
    resume: () => void,
  ) {
    this.audio = audio;
    this.onChange = onChange;
    this.resume = resume;
    this.items = tracks;
    audio.loop = false;
    this.load(false);
  }

  get tracks() { return this.items; }
  get currentTrack() { return this.items[this.index] ?? null; }

  private load(continuePlaying: boolean) {
    this.revision += 1;
    this.audio.pause();
    this.audio.currentTime = 0;
    if (this.currentTrack) this.audio.src = this.currentTrack.audioUrl;
    else this.audio.removeAttribute('src');
    this.audio.load();
    this.onChange(this.currentTrack);
    if (continuePlaying && this.currentTrack) this.resume();
  }

  replace(tracks: MusicTrack[], continuePlaying: boolean) {
    this.items = tracks;
    this.index = 0;
    this.load(continuePlaying);
  }

  select(id: string, continuePlaying: boolean) {
    const index = this.items.findIndex((track) => track.id === id);
    if (index < 0) return false;
    if (index === this.index) return true;
    this.index = index;
    this.load(continuePlaying);
    return true;
  }

  ended(continuePlaying: boolean) {
    const next = this.items[this.index + 1];
    if (!next) {
      this.audio.pause();
      return false;
    }
    return this.select(next.id, continuePlaying);
  }
}
