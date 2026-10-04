import assert from 'node:assert/strict';
import test from 'node:test';
import { AUDIO_ASSETS, HOME_AMBIENT_METADATA } from '../lib/audio-config.ts';
import { hasMusicMoments, LEGACY_MUSIC_TRACK, MAX_MUSIC_TRACKS, moveMusicTrack, normalizeMusicTracks, serializeMusicTracks, type MusicTrack } from '../lib/music-tracks.ts';
import { MusicPlaybackSequence, type MusicAudio } from '../lib/music-playback.ts';

const tracks: MusicTrack[] = [
  { id: 'reading', title: 'Synthetic reading', artist: 'Creator A', moment: 'Stanza di lettura', audioUrl: '/audio/reading.mp3', sourceUrl: 'https://example.org/reading', sourceName: 'Provider A' },
  { id: 'evening', title: 'Synthetic evening', artist: 'Creator B', moment: 'La mia sera', audioUrl: 'https://example.org/evening.mp3', sourceUrl: 'https://example.org/evening', sourceName: 'Provider B' },
  { id: 'night', title: 'Synthetic night', artist: 'Creator C', moment: 'Notturno libero', audioUrl: '/audio/night.mp3', sourceUrl: 'https://example.org/night', sourceName: 'Provider C' },
];

function player(initial = tracks) {
  const events: string[] = [];
  let selected: MusicTrack | null = null;
  const audio: MusicAudio = {
    src: '', currentTime: 0, loop: true,
    pause() { events.push('pause'); },
    load() { events.push(`load:${this.src}`); },
    removeAttribute(name) { assert.equal(name, 'src'); this.src = ''; },
  };
  const sequence = new MusicPlaybackSequence(audio, initial, (track) => {
    selected = track;
    events.push(`selected:${track?.id ?? 'none'}`);
  }, () => { events.push('play'); });
  events.length = 0;
  return { audio, sequence, events, selected: () => selected };
}

test('missing or null daily collection preserves every datum of the existing local track', () => {
  for (const value of [undefined, null]) {
    const normalized = normalizeMusicTracks(value);
    assert.equal(normalized.length, 1);
    assert.deepEqual(normalized[0], LEGACY_MUSIC_TRACK);
    assert.equal(normalized[0].audioUrl, AUDIO_ASSETS.ambience.home);
    assert.equal(normalized[0].title, HOME_AMBIENT_METADATA.title);
    assert.equal(normalized[0].artist, HOME_AMBIENT_METADATA.artist);
    assert.equal(normalized[0].sourceUrl, HOME_AMBIENT_METADATA.sourceUrl);
    assert.equal(normalized[0].sourceName, HOME_AMBIENT_METADATA.sourceLabel);
    assert.equal(normalized[0].moment, 'Stanza di lettura');
    normalized[0].title = 'Changed copy';
    assert.equal(normalizeMusicTracks(value)[0].title, HOME_AMBIENT_METADATA.title);
  }
});

test('an explicitly empty collection disables music instead of restoring the legacy track', () => {
  assert.deepEqual(normalizeMusicTracks([]), []);
  assert.deepEqual(serializeMusicTracks([]), []);
});

test('multiple tracks preserve editorial order, free labels and IDs across reordering and edits', () => {
  assert.deepEqual(normalizeMusicTracks(tracks), tracks);
  const reordered = moveMusicTrack(tracks, 'night', -1);
  assert.deepEqual(reordered.map((track) => track.id), ['reading', 'night', 'evening']);
  assert.equal(reordered[1].moment, 'Notturno libero');
  assert.deepEqual(moveMusicTrack(tracks, 'reading', -1), tracks);
  assert.deepEqual(moveMusicTrack(tracks, 'night', 1), tracks);
  assert.deepEqual(moveMusicTrack(tracks, 'missing', 1), tracks);
  assert.equal(serializeMusicTracks([{ ...tracks[0], title: 'New title' }])[0].id, 'reading');
  assert.deepEqual(tracks.map((track) => track.id), ['reading', 'evening', 'night']);
});

test('Editor/API serialization round trip preserves order, IDs, sources and changes', () => {
  const edited = moveMusicTrack(tracks, 'evening', -1).map((track) => ({ ...track, title: `  ${track.title}  ` }));
  const body = JSON.stringify({ data: '2026-10-04', tracks: serializeMusicTracks(edited) });
  const request = JSON.parse(body);
  const saved = serializeMusicTracks(request.tracks);
  assert.equal(request.data, '2026-10-04');
  assert.deepEqual(saved.map((track) => track.id), ['evening', 'reading', 'night']);
  assert.deepEqual(normalizeMusicTracks(JSON.parse(JSON.stringify(saved))), saved);
  assert.equal(saved[0].sourceUrl, tracks[1].sourceUrl);
  assert.equal(saved[0].title, tracks[1].title);
});

test('optional creator, label and source remain optional; imported missing IDs become deterministic', () => {
  const minimal = { title: 'Test', audioUrl: '/audio/test.mp3' };
  const first = serializeMusicTracks([minimal])[0];
  assert.equal(first.artist, '');
  assert.equal(first.moment, '');
  assert.equal(first.sourceUrl, '');
  assert.equal(first.sourceName, '');
  assert.equal(serializeMusicTracks([minimal])[0].id, first.id);
  assert.equal(serializeMusicTracks([{ ...first, title: 'Edited' }])[0].id, first.id);
});

test('invalid, oversized or duplicate Editor entries are rejected without dropping valid tracks silently', () => {
  for (const audioUrl of ['javascript:alert(1)', 'data:audio/mp3;base64,test', '//example.org/a.mp3', '/audio/../secret', 'https://user:password@example.org/a.mp3']) {
    assert.throws(() => serializeMusicTracks([{ ...tracks[0], audioUrl }]));
  }
  assert.throws(() => serializeMusicTracks([{ ...tracks[0], sourceUrl: 'javascript:alert(1)' }]));
  assert.throws(() => serializeMusicTracks([{ ...tracks[0], title: '' }]));
  assert.throws(() => serializeMusicTracks([{ ...tracks[0], moment: 'x'.repeat(121) }]));
  assert.throws(() => serializeMusicTracks([tracks[0], tracks[0]]));
  assert.throws(() => serializeMusicTracks(null));
  assert.throws(() => serializeMusicTracks(Array.from({ length: MAX_MUSIC_TRACKS + 1 }, (_, i) => ({ ...tracks[0], id: `id-${i}` }))));
  assert.deepEqual(normalizeMusicTracks([tracks[0], { ...tracks[1], audioUrl: '' }]), [tracks[0]]);
});

test('moments selector is needed only for collections with at least two valid tracks', () => {
  assert.equal(hasMusicMoments(normalizeMusicTracks(null)), false);
  assert.equal(hasMusicMoments([]), false);
  assert.equal(hasMusicMoments(tracks.slice(0, 1)), false);
  assert.equal(hasMusicMoments(tracks.slice(0, 2)), true);
});

test('initial audio source and selected metadata agree even after remount with a custom collection', () => {
  const { audio, sequence, selected } = player([tracks[1], tracks[0]]);
  assert.equal(audio.src, tracks[1].audioUrl);
  assert.equal(sequence.currentTrack, tracks[1]);
  assert.equal(selected(), tracks[1]);
  assert.equal(audio.loop, false);
});

test('selecting while paused resets progress and updates audio and source metadata without playing', () => {
  const { audio, sequence, events, selected } = player();
  audio.currentTime = 81;
  const revision = sequence.revision;
  assert.equal(sequence.select('evening', false), true);
  assert.equal(sequence.revision, revision + 1);
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.src, tracks[1].audioUrl);
  assert.deepEqual(selected(), tracks[1]);
  assert.equal(selected()?.sourceUrl, 'https://example.org/evening');
  assert.deepEqual(events, ['pause', `load:${tracks[1].audioUrl}`, 'selected:evening']);
});

test('selecting while playing pauses the same element before load and resumes only the chosen track', () => {
  const { audio, sequence, events } = player();
  const originalAudio = audio;
  sequence.select('evening', true);
  assert.equal(audio, originalAudio);
  assert.deepEqual(events, ['pause', `load:${tracks[1].audioUrl}`, 'selected:evening', 'play']);
  audio.currentTime = 20;
  events.length = 0;
  sequence.select('evening', true);
  assert.equal(sequence.select('missing', true), false);
  assert.deepEqual(events, []);
  assert.equal(audio.currentTime, 20);
});

test('natural end advances in order, resumes the next track and stops at the last without loop', () => {
  const { audio, sequence, events } = player();
  assert.equal(sequence.ended(true), true);
  assert.equal(sequence.currentTrack?.id, 'evening');
  assert.equal(audio.src, tracks[1].audioUrl);
  assert.equal(events.at(-1), 'play');
  assert.equal(sequence.ended(true), true);
  assert.equal(sequence.currentTrack?.id, 'night');
  events.length = 0;
  assert.equal(sequence.ended(true), false);
  assert.deepEqual(events, ['pause']);
  assert.equal(sequence.currentTrack?.id, 'night');
  assert.equal(audio.loop, false);
});

test('changing the day resets to its first track; removing all tracks unloads the single element', () => {
  const { audio, sequence, events, selected } = player();
  sequence.select('night', false);
  audio.currentTime = 95;
  sequence.replace([tracks[1], tracks[0]], true);
  assert.equal(sequence.currentTrack?.id, 'evening');
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.src, tracks[1].audioUrl);
  assert.equal(events.at(-1), 'play');
  events.length = 0;
  sequence.replace([], true);
  assert.equal(sequence.currentTrack, null);
  assert.equal(selected(), null);
  assert.equal(audio.src, '');
  assert.deepEqual(events, ['pause', 'load:', 'selected:none']);
});
