'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AUDIO_ASSETS,
  AUDIO_LEVELS,
  AUDIO_PREFERENCE_STORAGE_KEY,
  AUDIO_SETTINGS_STORAGE_KEY,
  AUDIO_TIMING,
  clampAudioLevel,
  getAudioFadeProgress,
  getAmbientVolume,
  getEffectVolume,
  readAudioSettings,
  type AmbientTrack,
  type AudioEffect,
} from '@/lib/audio-config';
import { normalizeMusicTracks, type MusicTrack } from '@/lib/music-tracks';
import { MusicPlaybackSequence } from '@/lib/music-playback';

type AudioElements<T extends string> = Partial<Record<T, HTMLAudioElement>>;

interface AudioContextValue {
  activeAmbience: AmbientTrack;
  enabled: boolean;
  masterVolume: number;
  muted: boolean;
  playEffect: (effect: AudioEffect) => void;
  setAmbience: (track: AmbientTrack) => void;
  setEnabled: (enabled: boolean) => void;
  setMasterVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
}

interface HomeMusicContextValue {
  musicPlaying: boolean;
  musicActivated: boolean;
  musicTracks: MusicTrack[];
  currentMusicTrack: MusicTrack | null;
  musicCurrentTime: number;
  musicDuration: number;
  setHomeMusic: (tracks: unknown, date: string) => void;
  selectMusicTrack: (id: string) => void;
  seekMusic: (seconds: number) => void;
}

const AudioContext = createContext<AudioContextValue | null>(null);
const HomeMusicContext = createContext<HomeMusicContextValue | null>(null);

export function AudioProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(false);
  const [activeAmbience, setActiveAmbience] = useState<AmbientTrack>('home');
  const [masterVolume, setMasterVolumeState] = useState<number>(AUDIO_LEVELS.master);
  const [muted, setMutedState] = useState(false);
  const [musicTracks, setMusicTracks] = useState(() => normalizeMusicTracks(null));
  const [currentMusicTrack, setCurrentMusicTrack] = useState<MusicTrack | null>(musicTracks[0]);
  const [musicCurrentTime, setMusicCurrentTime] = useState(0);
  const [musicDuration, setMusicDuration] = useState(0);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicActivated, setMusicActivated] = useState(false);
  const musicTracksRef = useRef(musicTracks);
  const homeSequenceRef = useRef<MusicPlaybackSequence | null>(null);
  const homeLibraryKeyRef = useRef('');
  const ambienceRef = useRef<AudioElements<AmbientTrack>>({});
  const effectsRef = useRef<AudioElements<AudioEffect>>({});
  const enabledRef = useRef(false);
  const activeAmbienceRef = useRef<AmbientTrack>('home');
  const masterVolumeRef = useRef<number>(AUDIO_LEVELS.master);
  const mutedRef = useRef(false);
  const activatedRef = useRef(false);
  const homePlaybackAllowedRef = useRef(true);
  const mountedRef = useRef(false);
  const transitionFrameRef = useRef<number | null>(null);
  const transitionIntentRef = useRef(0);
  const lastEffectRef = useRef<{ effect: AudioEffect; playedAt: number } | null>(null);

  const persistSettings = useCallback(() => {
    try {
      window.localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify({
        enabled: enabledRef.current,
        masterVolume: masterVolumeRef.current,
        muted: mutedRef.current,
      }));
    } catch {
      // Audio remains usable when storage is unavailable or full.
    }
  }, []);

  const stopTransition = useCallback(() => {
    transitionIntentRef.current += 1;
    if (transitionFrameRef.current !== null) {
      window.cancelAnimationFrame(transitionFrameRef.current);
      transitionFrameRef.current = null;
    }
  }, []);

  const fadeOutAll = useCallback((duration = AUDIO_TIMING.ambienceFadeMs) => {
    stopTransition();
    const intent = transitionIntentRef.current;
    const entries = Object.entries(ambienceRef.current) as [AmbientTrack, HTMLAudioElement][];
    const startingVolumes = new Map(entries.map(([track, audio]) => [track, audio.volume]));
    const startedAt = performance.now();

    const paint = (now: number) => {
      if (intent !== transitionIntentRef.current) return;
      const progress = getAudioFadeProgress(now - startedAt, duration);
      for (const [track, audio] of entries) {
        audio.volume = (startingVolumes.get(track) ?? 0) * (1 - progress);
      }
      if (progress < 1) {
        transitionFrameRef.current = window.requestAnimationFrame(paint);
        return;
      }
      transitionFrameRef.current = null;
      for (const [, audio] of entries) audio.pause();
    };

    transitionFrameRef.current = window.requestAnimationFrame(paint);
  }, [stopTransition]);

  const transitionTo = useCallback((track: AmbientTrack) => {
    if (!enabledRef.current || mutedRef.current || !activatedRef.current || document.hidden) return;
    // Mobile Home has no music controls. Keep its ambience silent without
    // changing saved preferences or the museum's separate ambience.
    if (track === 'home' && !homePlaybackAllowedRef.current) {
      fadeOutAll();
      return;
    }
    if (track === 'home' && !homeSequenceRef.current?.currentTrack) return;

    stopTransition();
    const intent = transitionIntentRef.current;
    const entries = Object.entries(ambienceRef.current) as [AmbientTrack, HTMLAudioElement][];
    const targetAudio = ambienceRef.current[track];
    const startingVolumes = new Map(entries.map(([entryTrack, audio]) => [entryTrack, audio.volume]));
    const startedAt = performance.now();

    if (targetAudio?.paused) {
      const revision = homeSequenceRef.current?.revision;
      targetAudio.volume = 0;
      void targetAudio.play().catch(() => {
        if (track === 'home' && revision !== homeSequenceRef.current?.revision) return;
        if (intent !== transitionIntentRef.current) return;
        targetAudio.pause();
        targetAudio.volume = 0;
      });
    }

    const paint = (now: number) => {
      if (intent !== transitionIntentRef.current) return;
      const progress = getAudioFadeProgress(now - startedAt, AUDIO_TIMING.ambienceFadeMs);
      for (const [entryTrack, audio] of entries) {
        const targetVolume = entryTrack === track && !audio.paused
          ? getAmbientVolume(entryTrack, masterVolumeRef.current)
          : 0;
        const initialVolume = startingVolumes.get(entryTrack) ?? 0;
        audio.volume = initialVolume + (targetVolume - initialVolume) * progress;
      }
      if (progress < 1) {
        transitionFrameRef.current = window.requestAnimationFrame(paint);
        return;
      }
      transitionFrameRef.current = null;
      for (const [entryTrack, audio] of entries) {
        if (entryTrack !== track) audio.pause();
      }
    };

    transitionFrameRef.current = window.requestAnimationFrame(paint);
  }, [fadeOutAll, stopTransition]);

  const activateFromGesture = useCallback(() => {
    if (!enabledRef.current || mutedRef.current) return;
    activatedRef.current = true;
    setMusicActivated(true);
    const activeTrack = activeAmbienceRef.current;
    const activeAudio = ambienceRef.current[activeTrack];
    const revision = homeSequenceRef.current?.revision;
    if (activeTrack === 'home' && !homeSequenceRef.current?.currentTrack) return;

    for (const [track, audio] of Object.entries(ambienceRef.current) as [AmbientTrack, HTMLAudioElement][]) {
      if (track === activeTrack) continue;
      if (track === 'home' && !homePlaybackAllowedRef.current) continue;
      audio.volume = 0;
      void audio.play()
        .then(() => {
          if (track === 'home' && revision !== homeSequenceRef.current?.revision) return;
          if (!mountedRef.current || track === activeAmbienceRef.current) return;
          audio.pause();
        })
        .catch(() => {
          if (track === 'home' && revision !== homeSequenceRef.current?.revision) return;
          audio.pause();
          audio.volume = 0;
        });
    }

    // Keep the gesture unlock for museum ambience, but never start the Home
    // track on a viewport where its music controls are absent.
    if (activeTrack === 'home' && !homePlaybackAllowedRef.current) return;

    if (!activeAudio) {
      transitionTo(activeTrack);
      return;
    }
    activeAudio.volume = 0;
    void activeAudio.play()
      .then(() => {
        if (activeTrack === 'home' && revision !== homeSequenceRef.current?.revision) return;
        if (!mountedRef.current || !enabledRef.current || mutedRef.current || !activatedRef.current) {
          activeAudio.pause();
          return;
        }
        transitionTo(activeAmbienceRef.current);
      })
      .catch(() => {
        if (activeTrack === 'home' && revision !== homeSequenceRef.current?.revision) return;
        activeAudio.pause();
        activeAudio.volume = 0;
      });
  }, [transitionTo]);

  const setEnabled = useCallback((nextEnabled: boolean) => {
    enabledRef.current = nextEnabled;
    setEnabledState(nextEnabled);
    persistSettings();

    if (nextEnabled) {
      activateFromGesture();
      return;
    }
    activatedRef.current = false;
    setMusicActivated(false);
    fadeOutAll();
  }, [activateFromGesture, fadeOutAll, persistSettings]);

  const setMuted = useCallback((nextMuted: boolean) => {
    mutedRef.current = nextMuted;
    setMutedState(nextMuted);
    persistSettings();
    if (!nextMuted && enabledRef.current) {
      activateFromGesture();
      return;
    }
    fadeOutAll();
  }, [activateFromGesture, fadeOutAll, persistSettings]);

  const setAmbience = useCallback((track: AmbientTrack) => {
    if (activeAmbienceRef.current === track) return;
    activeAmbienceRef.current = track;
    setActiveAmbience(track);
    transitionTo(track);
  }, [transitionTo]);

  const selectMusicTrack = useCallback((id: string) => {
    if (!homeSequenceRef.current?.tracks.some((track) => track.id === id)) return;
    if (homeSequenceRef.current.currentTrack?.id === id) return;
    stopTransition();
    const continuePlaying = homePlaybackAllowedRef.current && activeAmbienceRef.current === 'home' && enabledRef.current
      && activatedRef.current && !mutedRef.current && !document.hidden;
    homeSequenceRef.current.select(id, continuePlaying);
  }, [stopTransition]);

  const setHomeMusic = useCallback((value: unknown, date: string) => {
    const tracks = normalizeMusicTracks(value);
    const key = `${date}:${JSON.stringify(tracks)}`;
    if (homeLibraryKeyRef.current === key) return;
    homeLibraryKeyRef.current = key;
    musicTracksRef.current = tracks;
    setMusicTracks(tracks);
    stopTransition();
    const continuePlaying = homePlaybackAllowedRef.current && activeAmbienceRef.current === 'home' && enabledRef.current
      && activatedRef.current && !mutedRef.current && !document.hidden;
    homeSequenceRef.current?.replace(tracks, continuePlaying);
    if (!tracks.length && activeAmbienceRef.current === 'home') setEnabled(false);
  }, [setEnabled, stopTransition]);

  const seekMusic = useCallback((seconds: number) => {
    const audio = ambienceRef.current.home;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const nextTime = Math.max(0, Math.min(audio.duration, seconds));
    audio.currentTime = nextTime;
    setMusicCurrentTime(nextTime);
  }, []);

  const playEffect = useCallback((effect: AudioEffect) => {
    if (document.hidden) return;
    const audio = effectsRef.current[effect];
    if (!audio) return;
    const now = performance.now();
    if (lastEffectRef.current?.effect === effect && now - lastEffectRef.current.playedAt < 180) return;
    lastEffectRef.current = { effect, playedAt: now };
    audio.pause();
    audio.currentTime = 0;
    audio.volume = getEffectVolume(effect, 1);
    void audio.play().catch(() => {
      audio.pause();
      audio.currentTime = 0;
    });
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    const nextVolume = clampAudioLevel(volume);
    masterVolumeRef.current = nextVolume;
    setMasterVolumeState(nextVolume);
    persistSettings();
    transitionTo(activeAmbienceRef.current);
  }, [persistSettings, transitionTo]);

  useEffect(() => {
    mountedRef.current = true;
    const desktopHome = window.matchMedia('(min-width: 761px)');
    homePlaybackAllowedRef.current = desktopHome.matches;

    for (const [track, src] of Object.entries(AUDIO_ASSETS.ambience) as [AmbientTrack, string | null][]) {
      if (!src) continue;
      const audio = new Audio(src);
      audio.loop = track === 'museum';
      audio.preload = 'none';
      audio.volume = 0;
      ambienceRef.current[track] = audio;
    }
    const homeAudio = ambienceRef.current.home;
    const syncHomeAvailability = () => {
      homePlaybackAllowedRef.current = desktopHome.matches;
      if (activeAmbienceRef.current === 'home') transitionTo('home');
      else if (!desktopHome.matches && homeAudio) { homeAudio.pause(); homeAudio.volume = 0; }
    };
    desktopHome.addEventListener('change', syncHomeAvailability);
    const markPlaying = () => setMusicPlaying(true);
    const markStopped = () => setMusicPlaying(false);
    const syncProgress = () => {
      setMusicCurrentTime(homeAudio?.currentTime ?? 0);
      setMusicDuration(homeAudio && Number.isFinite(homeAudio.duration) ? homeAudio.duration : 0);
    };
    if (homeAudio) {
      homeSequenceRef.current = new MusicPlaybackSequence(homeAudio, musicTracksRef.current, (track) => {
        setCurrentMusicTrack(track);
        setMusicCurrentTime(0);
        setMusicDuration(0);
      }, activateFromGesture);
      homeAudio.addEventListener('timeupdate', syncProgress);
      homeAudio.addEventListener('loadedmetadata', syncProgress);
      homeAudio.addEventListener('durationchange', syncProgress);
      homeAudio.addEventListener('playing', markPlaying);
      for (const event of ['pause', 'waiting', 'ended', 'emptied']) homeAudio.addEventListener(event, markStopped);
    }
    const handleMusicEnded = () => {
      if (!homePlaybackAllowedRef.current || activeAmbienceRef.current !== 'home' || !enabledRef.current) return;
      stopTransition();
      if (!homeSequenceRef.current?.ended(!mutedRef.current && !document.hidden)) setEnabled(false);
    };
    homeAudio?.addEventListener('ended', handleMusicEnded);
    for (const [effect, src] of Object.entries(AUDIO_ASSETS.effects) as [AudioEffect, string | null][]) {
      if (!src) continue;
      const audio = new Audio(src);
      audio.preload = 'none';
      audio.volume = 0;
      effectsRef.current[effect] = audio;
    }

    let savedSettings = readAudioSettings(null);
    try {
      savedSettings = readAudioSettings(
        window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY),
        window.localStorage.getItem(AUDIO_PREFERENCE_STORAGE_KEY),
      );
    } catch {
      savedSettings = readAudioSettings(null);
    }
    enabledRef.current = savedSettings.enabled;
    masterVolumeRef.current = savedSettings.masterVolume;
    mutedRef.current = savedSettings.muted;
    const preferenceFrame = window.requestAnimationFrame(() => {
      setEnabledState(savedSettings.enabled);
      setMasterVolumeState(savedSettings.masterVolume);
      setMutedState(savedSettings.muted);
    });

    return () => {
      mountedRef.current = false;
      desktopHome.removeEventListener('change', syncHomeAvailability);
      window.cancelAnimationFrame(preferenceFrame);
      stopTransition();
      homeAudio?.removeEventListener('timeupdate', syncProgress);
      homeAudio?.removeEventListener('loadedmetadata', syncProgress);
      homeAudio?.removeEventListener('durationchange', syncProgress);
      homeAudio?.removeEventListener('ended', handleMusicEnded);
      homeAudio?.removeEventListener('playing', markPlaying);
      for (const event of ['pause', 'waiting', 'ended', 'emptied']) homeAudio?.removeEventListener(event, markStopped);
      homeSequenceRef.current = null;
      for (const audio of [...Object.values(ambienceRef.current), ...Object.values(effectsRef.current)]) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      ambienceRef.current = {};
      effectsRef.current = {};
    };
  }, [activateFromGesture, setEnabled, stopTransition, transitionTo]);

  useEffect(() => {
    const handleSurfaceSwitch = (event: MouseEvent) => {
      const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.daily-surface-switch-option');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      playEffect('paperFlip');
    };
    document.addEventListener('click', handleSurfaceSwitch, true);
    return () => document.removeEventListener('click', handleSurfaceSwitch, true);
  }, [playEffect]);

  useEffect(() => {
    if (!enabled || muted || activatedRef.current) return;
    const handleFirstGesture = (event: Event) => {
      // Opening the music disclosure must never start a restored audio session.
      if (event.target instanceof Element && event.target.closest('[data-audio-disclosure]')) return;
      activateFromGesture();
      document.removeEventListener('pointerdown', handleFirstGesture, true);
      document.removeEventListener('keydown', handleFirstGesture, true);
    };
    document.addEventListener('pointerdown', handleFirstGesture, { capture: true });
    document.addEventListener('keydown', handleFirstGesture, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handleFirstGesture, true);
      document.removeEventListener('keydown', handleFirstGesture, true);
    };
  }, [activateFromGesture, enabled, muted]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopTransition();
        for (const audio of [...Object.values(ambienceRef.current), ...Object.values(effectsRef.current)]) {
          audio.pause();
          audio.volume = 0;
        }
        return;
      }
      transitionTo(activeAmbienceRef.current);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [stopTransition, transitionTo]);

  const value = useMemo<AudioContextValue>(() => ({
    activeAmbience,
    enabled,
    masterVolume,
    muted,
    playEffect,
    setAmbience,
    setEnabled,
    setMasterVolume,
    setMuted,
  }), [activeAmbience, enabled, masterVolume, muted, playEffect, setAmbience, setEnabled, setMasterVolume, setMuted]);

  // Progress events must not re-render the museum, postcards or paper effects.
  const musicValue = useMemo<HomeMusicContextValue>(() => ({
    musicPlaying,
    musicActivated,
    musicTracks,
    currentMusicTrack,
    musicCurrentTime,
    musicDuration,
    setHomeMusic,
    selectMusicTrack,
    seekMusic,
  }), [musicPlaying, musicActivated, musicTracks, currentMusicTrack, musicCurrentTime, musicDuration, setHomeMusic, selectMusicTrack, seekMusic]);

  return <AudioContext.Provider value={value}><HomeMusicContext.Provider value={musicValue}>{children}</HomeMusicContext.Provider></AudioContext.Provider>;
}

export function useAudio() {
  const context = useContext(AudioContext);
  if (!context) throw new Error('useAudio must be used within AudioProvider');
  return context;
}

export function useHomeMusic() {
  const context = useContext(HomeMusicContext);
  if (!context) throw new Error('useHomeMusic must be used within AudioProvider');
  return context;
}

/** Subscribe here so time updates never re-render the entire notebook. */
export function HomeMusicSync({ tracks, date }: { tracks: unknown; date: string }) {
  const { setHomeMusic } = useHomeMusic();
  useEffect(() => { setHomeMusic(tracks, date); }, [setHomeMusic, tracks, date]);
  return null;
}
