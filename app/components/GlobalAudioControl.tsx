'use client';

import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { ExternalLink, ListMusic, Music2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { hasMusicMoments, LEGACY_MUSIC_TRACK } from '@/lib/music-tracks';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import { useAudio, useHomeMusic } from './AudioProvider';
import { garamond } from '@/lib/fonts';
import { useHomePanelPosition } from './useHomePanelPosition';

interface AudioCopy {
  ambience: string;
  controls: string;
  close: string;
  home: string;
  museum: string;
  mute: string;
  pause: string;
  play: string;
  source: string;
  unmute: string;
  volume: string;
}

const AUDIO_COPY: Record<LanguageCode, AudioCopy> = {
  IT: { ambience: 'Atmosfera sonora', controls: 'Controlli audio', close: 'Chiudi controlli audio', home: 'Stanza di lettura', museum: 'Sala museo', mute: 'Disattiva suono', pause: 'Pausa', play: 'Riproduci', source: 'Apri la fonte su', unmute: 'Riattiva suono', volume: 'Volume' },
  EN: { ambience: 'Sound atmosphere', controls: 'Audio controls', close: 'Close audio controls', home: 'Reading room', museum: 'Museum room', mute: 'Mute', pause: 'Pause', play: 'Play', source: 'Open source on', unmute: 'Unmute', volume: 'Volume' },
  FR: { ambience: 'Atmosphère sonore', controls: 'Contrôles audio', close: 'Fermer les contrôles audio', home: 'Salle de lecture', museum: 'Salle du musée', mute: 'Couper le son', pause: 'Pause', play: 'Lecture', source: 'Ouvrir la source sur', unmute: 'Réactiver le son', volume: 'Volume' },
  DE: { ambience: 'Klangatmosphäre', controls: 'Audiosteuerung', close: 'Audiosteuerung schließen', home: 'Lesezimmer', museum: 'Museumsraum', mute: 'Stummschalten', pause: 'Pause', play: 'Abspielen', source: 'Quelle öffnen auf', unmute: 'Ton einschalten', volume: 'Lautstärke' },
  ES: { ambience: 'Atmósfera sonora', controls: 'Controles de audio', close: 'Cerrar controles de audio', home: 'Sala de lectura', museum: 'Sala del museo', mute: 'Silenciar', pause: 'Pausa', play: 'Reproducir', source: 'Abrir la fuente en', unmute: 'Activar sonido', volume: 'Volumen' },
  PT: { ambience: 'Atmosfera sonora', controls: 'Controlos de áudio', close: 'Fechar controlos de áudio', home: 'Sala de leitura', museum: 'Sala do museu', mute: 'Silenciar', pause: 'Pausa', play: 'Reproduzir', source: 'Abrir a fonte no', unmute: 'Ativar som', volume: 'Volume' },
};

const MUSEUM_AUDIO_COPY: Record<LanguageCode, { label: string; on: string; off: string }> = {
  IT: { label: 'Ambiente', on: 'Disattiva ambiente museale', off: 'Attiva ambiente museale' },
  EN: { label: 'Ambience', on: 'Turn museum ambience off', off: 'Turn museum ambience on' },
  FR: { label: 'Ambiance', on: 'Désactiver l’ambiance du musée', off: 'Activer l’ambiance du musée' },
  DE: { label: 'Ambiente', on: 'Museumsatmosphäre ausschalten', off: 'Museumsatmosphäre einschalten' },
  ES: { label: 'Ambiente', on: 'Desactivar el ambiente del museo', off: 'Activar el ambiente del museo' },
  PT: { label: 'Ambiente', on: 'Desativar o ambiente do museu', off: 'Ativar o ambiente do museu' },
};

export function HomeMusicButton({ language, open, onClick, mobile = false }: {
  language: LanguageCode; open: boolean; onClick: (trigger: HTMLButtonElement) => void; mobile?: boolean;
}) {
  const { enabled, muted, masterVolume } = useAudio();
  const { currentMusicTrack, musicPlaying } = useHomeMusic();
  const label = { IT: 'Musica', EN: 'Music', FR: 'Musique', DE: 'Musik', ES: 'Música', PT: 'Música' }[language];
  return (
    <button type="button" className={mobile ? 'home-music-mobile-trigger' : 'top-control-button notebook-action notebook-action-icon home-music-trigger'}
      data-home-panel-trigger="music" data-audio-disclosure="true"
      disabled={!currentMusicTrack} aria-label={label} data-tooltip={mobile ? undefined : label}
      aria-expanded={open} aria-controls={open ? 'home-music-panel' : undefined} aria-haspopup="dialog"
      onClick={(event) => onClick(event.currentTarget)}>
      <Music2 className={mobile ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
      {mobile ? <span>{label}</span> : null}
      {musicPlaying && enabled && !muted && masterVolume > 0 ? <span className="home-music-playing" aria-hidden="true" /> : null}
    </button>
  );
}

export default function GlobalAudioControl({ language, open, onClose, onDismiss, triggerRef }: {
  language: LanguageCode; open: boolean; onClose: () => void;
  onDismiss: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const { activeAmbience, enabled, masterVolume, muted, setEnabled, setMasterVolume, setMuted } = useAudio();
  const { musicTracks, currentMusicTrack, musicActivated, selectMusicTrack, musicCurrentTime, musicDuration, seekMusic } = useHomeMusic();
  const [momentsOpen, setMomentsOpen] = useState(false);
  const momentsTriggerRef = useRef<HTMLButtonElement>(null);
  const momentsListRef = useRef<HTMLDivElement>(null);
  const playPauseRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const momentsId = useId();
  const position = useHomePanelPosition(open, triggerRef);
  const copy = AUDIO_COPY[language] ?? AUDIO_COPY.EN;
  const museumCopy = MUSEUM_AUDIO_COPY[language] ?? MUSEUM_AUDIO_COPY.EN;
  const audible = enabled && !muted && masterVolume > 0;
  const moment = currentMusicTrack?.id === LEGACY_MUSIC_TRACK.id && currentMusicTrack.moment === LEGACY_MUSIC_TRACK.moment
    ? copy.home : currentMusicTrack?.moment;

  useEffect(() => {
    if (activeAmbience !== 'museum' || !open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && panelRef.current?.contains(active)) active.blur();
    onDismiss();
  }, [activeAmbience, open, onDismiss]);

  useEffect(() => {
    if (!open) { setMomentsOpen(false); return; }
    const frame = window.requestAnimationFrame(() => {
      if (activeAmbience !== 'museum' && !document.body.classList.contains('museum-room-open')) playPauseRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, activeAmbience]);

  useEffect(() => {
    if (!momentsOpen) return;
    const frame = window.requestAnimationFrame(() => {
      if (document.body.classList.contains('museum-room-open')) return;
      const selected = momentsListRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]');
      (selected ?? momentsListRef.current?.querySelector('button'))?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [momentsOpen]);

  if (activeAmbience === 'museum') {
    const actionLabel = audible ? museumCopy.on : museumCopy.off;
    return (
      <button
        type="button"
        className={`fixed bottom-[max(22px,env(safe-area-inset-bottom))] right-[max(22px,env(safe-area-inset-right))] z-[70] hidden min-[768px]:inline-flex items-center gap-2 min-h-11 px-[13px] py-[9px] rounded-[11px] border font-[Georgia] text-xs tracking-[0.035em] backdrop-blur-[6px] transition-all duration-200 shadow-[inset_0_1px_0_rgb(255_255_255_/_0.10),0_5px_17px_rgb(8_10_7_/_0.14)] focus-visible:outline-2 focus-visible:outline-[#f4ead5] focus-visible:outline-offset-[5px] ${audible ? 'border-[#e8c78a3b] text-[#fff4d7e6]' : 'border-[#fff7e224] text-[#f6efdcb8]'} bg-[#191d1775] hover:border-[#fff7e238] hover:text-[#fff8eff0]`}
        aria-label={actionLabel}
        aria-pressed={audible}
        title={actionLabel}
        data-scene-safe="interactive"
        onClick={(event) => {
          event.stopPropagation();
          if (!enabled) {
            setEnabled(true);
            setMuted(false);
            return;
          }
          setMuted(!muted);
        }}
      >
        {audible ? <Volume2 className="h-[15px] w-[15px] opacity-80" strokeWidth={1.45} aria-hidden="true" /> : <VolumeX className="h-[15px] w-[15px] opacity-80" strokeWidth={1.45} aria-hidden="true" />}
        <span>{museumCopy.label}</span>
      </button>
    );
  }


  if (!currentMusicTrack || !open) return null;

  const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  return (
    <section ref={panelRef} id="home-music-panel" className={`global-audio-control home-control-popover global-audio-popover ${garamond.className}`}
      style={position} data-home-panel="music" data-audio-disclosure="true" data-scene-safe="interactive"
      role="dialog" aria-modal="false" aria-label={copy.controls}>
      <header className="home-panel-heading">
        <span className="home-panel-kicker">{moment || copy.ambience}</span>
        <button type="button" className="global-audio-action" onClick={onClose} aria-label={copy.close}><X aria-hidden="true" /></button>
      </header>
      <div className="global-audio-track">
        <strong>{currentMusicTrack.title}</strong>
        <span className="global-audio-artist">{currentMusicTrack.artist}</span>
      </div>
      <div className="global-audio-playback">
        <button type="button" ref={playPauseRef} className="global-audio-action global-audio-play"
          aria-label={musicActivated && enabled ? copy.pause : copy.play} aria-pressed={musicActivated && enabled}
          onClick={() => setEnabled(!(musicActivated && enabled))}>
          {musicActivated && enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </button>
        <label className="global-audio-volume">
          <span className="sr-only">{t('audioProgress', language)}</span>
          <input type="range" min="0" max="100" step="0.1"
            value={musicDuration > 0 ? Math.min(100, musicCurrentTime / musicDuration * 100) : 0}
            disabled={musicDuration <= 0} aria-label={t('audioProgress', language)}
            aria-valuetext={`${formatTime(musicCurrentTime)} / ${formatTime(musicDuration)}`}
            onChange={(event) => seekMusic(Number(event.currentTarget.value) / 100 * musicDuration)} />
        </label>
      </div>
      <div className="global-audio-time" aria-hidden="true"><span>{formatTime(musicCurrentTime)}</span><span>{formatTime(musicDuration)}</span></div>
      <div className="global-audio-volume-control">
        <button type="button" className="global-audio-action" aria-label={muted ? copy.unmute : copy.mute}
          aria-pressed={muted} onClick={() => setMuted(!muted)}>
          {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
        </button>
        <label className="global-audio-volume-adjustment">
          <span>{copy.volume}</span>
          <input type="range" min="0" max="1" step="0.05" value={masterVolume}
            aria-label={copy.volume} onChange={(event) => setMasterVolume(Number(event.currentTarget.value))} />
        </label>
      </div>
      <footer className="global-audio-footer">
        {hasMusicMoments(musicTracks) ? (
          <button ref={momentsTriggerRef} type="button" className="home-panel-option"
            aria-expanded={momentsOpen} aria-controls={momentsOpen ? momentsId : undefined}
            onClick={() => setMomentsOpen((current) => !current)}>
            <ListMusic aria-hidden="true" /><span>{t('audioMomentsTitle', language)}</span>
          </button>
        ) : <span className="home-panel-kicker">{copy.ambience}</span>}
        {currentMusicTrack.sourceUrl ? (
          <a className="global-audio-credit" href={currentMusicTrack.sourceUrl} target="_blank" rel="noopener noreferrer"
            aria-label={`${copy.source} ${currentMusicTrack.sourceName || currentMusicTrack.title}`}>
            <ExternalLink aria-hidden="true" /><span>{currentMusicTrack.sourceName || t('source', language)}</span>
          </a>
        ) : null}
      </footer>
      {momentsOpen && hasMusicMoments(musicTracks) ? (
        <div ref={momentsListRef} id={momentsId} className="global-audio-moments" role="group"
          aria-label={t('audioMomentsTitle', language)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault(); event.stopPropagation();
              setMomentsOpen(false); momentsTriggerRef.current?.focus(); return;
            }
            const buttons = Array.from(momentsListRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === 'ArrowDown' ? Math.min(buttons.length - 1, index + 1)
              : event.key === 'ArrowUp' ? Math.max(0, index - 1)
              : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : -1;
            if (next >= 0) { event.preventDefault(); buttons[next]?.focus(); }
          }}>
          {musicTracks.map((track, index) => (
            <button key={track.id} type="button" aria-current={track.id === currentMusicTrack.id ? 'true' : undefined}
              onClick={() => { selectMusicTrack(track.id); setMomentsOpen(false); momentsTriggerRef.current?.focus(); }}>
              <span className="global-audio-moment-number">{String(index + 1).padStart(2, '0')}</span>
              <span><strong>{track.title}</strong><small>{track.artist}{track.moment ? ` · ${track.moment}` : ''}</small></span>
              {track.id === currentMusicTrack.id ? <Music2 aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
