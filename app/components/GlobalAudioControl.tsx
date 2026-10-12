'use client';

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { ExternalLink, ListMusic, Music2, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { hasMusicMoments, LEGACY_MUSIC_TRACK } from '@/lib/music-tracks';
import { t } from '@/lib/translation';
import type { LanguageCode } from '@/lib/types';
import { useAudio, useHomeMusic } from './AudioProvider';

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

export default function GlobalAudioControl({ language }: { language: LanguageCode }) {
  const { activeAmbience, enabled, masterVolume, muted, setEnabled, setMasterVolume, setMuted } = useAudio();
  const { musicTracks, currentMusicTrack, selectMusicTrack, musicCurrentTime, musicDuration, seekMusic } = useHomeMusic();
  const [open, setOpen] = useState(false);
  const [momentsOpen, setMomentsOpen] = useState(false);
  const momentsTriggerRef = useRef<HTMLButtonElement>(null);
  const momentsListRef = useRef<HTMLDivElement>(null);
  const [menuBottom, setMenuBottom] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const playPauseRef = useRef<HTMLButtonElement>(null);
  const focusFrameRef = useRef<number | null>(null);
  const titleId = useId();
  const momentsId = useId();

  const copy = AUDIO_COPY[language] ?? AUDIO_COPY.EN;
  const museumCopy = MUSEUM_AUDIO_COPY[language] ?? MUSEUM_AUDIO_COPY.EN;
  const audible = enabled && !muted && masterVolume > 0;
  const moment = currentMusicTrack?.id === LEGACY_MUSIC_TRACK.id && currentMusicTrack.moment === LEGACY_MUSIC_TRACK.moment
    ? copy.home : currentMusicTrack?.moment;

  const dismissHomeControl = useCallback(() => {
    setOpen(false);
    setMomentsOpen(false);
    if (focusFrameRef.current !== null) window.cancelAnimationFrame(focusFrameRef.current);
    focusFrameRef.current = null;
    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && rootRef.current?.contains(activeElement)) activeElement.blur();
  }, []);

  useEffect(() => {
    if (!momentsOpen) return;
    const frame = window.requestAnimationFrame(() => {
      if (document.body.classList.contains('museum-room-open')) return;
      const selected = momentsListRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]');
      (selected ?? momentsListRef.current?.querySelector('button'))?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [momentsOpen]);

  useEffect(() => {
    const closeHomeControlInMuseum = () => {
      if (document.body.classList.contains('museum-room-open')) dismissHomeControl();
    };
    const observer = new MutationObserver(closeHomeControlInMuseum);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    closeHomeControlInMuseum();
    return () => observer.disconnect();
  }, [dismissHomeControl]);

  useEffect(() => {
    if (activeAmbience === 'museum') dismissHomeControl();
  }, [activeAmbience, dismissHomeControl]);

  useEffect(() => {
    if (activeAmbience === 'museum') return;

    const panel = document.querySelector<HTMLElement>('.top-control-panel');
    const mobileTools = document.querySelector<HTMLElement>('.mobile-tools');
    const mobileMenu = mobileTools?.querySelector<HTMLElement>('.mobile-tools-menu');
    let frame: number | null = null;
    const updatePosition = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        // Measure the actual menu footprint, including its second row.
        // The mobile flyout is absolute, so measure it separately when open.
        const surfaces = [panel, mobileTools];
        let bottom = 0;
        for (const surface of surfaces) {
          if (!surface) continue;
          const rect = surface.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) bottom = Math.max(bottom, rect.bottom);
        }
        if (mobileTools?.classList.contains('is-open') && mobileMenu && mobileTools.offsetWidth > 0) {
          // Use layout dimensions so the opening animation cannot put the
          // menu's final edge over the audio control.
          bottom = Math.max(bottom, mobileTools.getBoundingClientRect().top + mobileMenu.offsetTop + mobileMenu.offsetHeight);
        }
        setMenuBottom(bottom);
      });
    };

    const resizeObserver = new ResizeObserver(updatePosition);
    const mutationObserver = new MutationObserver(updatePosition);
    for (const surface of [panel, mobileTools, mobileMenu]) {
      if (!surface) continue;
      resizeObserver.observe(surface);
      mutationObserver.observe(surface, { attributes: true, attributeFilter: ['class', 'style'] });
      surface.addEventListener('transitionend', updatePosition);
    }
    window.addEventListener('resize', updatePosition);
    updatePosition();

    return () => {
      window.removeEventListener('resize', updatePosition);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      for (const surface of [panel, mobileTools, mobileMenu]) {
        surface?.removeEventListener('transitionend', updatePosition);
      }
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [activeAmbience, language]);

  useEffect(() => {
    if (!open) return;
    if (document.body.classList.contains('museum-room-open')) {
      dismissHomeControl();
      return;
    }
    focusFrameRef.current = window.requestAnimationFrame(() => {
      focusFrameRef.current = null;
      if (!document.body.classList.contains('museum-room-open')) playPauseRef.current?.focus();
    });
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) { setOpen(false); setMomentsOpen(false); }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      dismissHomeControl();
      if (!document.body.classList.contains('museum-room-open')) triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      if (focusFrameRef.current !== null) window.cancelAnimationFrame(focusFrameRef.current);
      focusFrameRef.current = null;
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, dismissHomeControl]);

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

  if (!currentMusicTrack) return null;

  return (
    <div
      ref={rootRef}
      className="global-audio-control"
      style={{
        '--audio-menu-bottom': `${menuBottom ?? 0}px`,
        visibility: menuBottom === null ? 'hidden' : undefined,
      } as CSSProperties}
      data-scene-safe="interactive"
    >
      {open ? (
        <section
          id={titleId}
          className="global-audio-popover backdrop-blur-sm"
          role="dialog"
          aria-modal="false"
          aria-label={copy.controls}
        >
          {hasMusicMoments(musicTracks) ? (
            <button
              ref={momentsTriggerRef}
              type="button"
              className="global-audio-moments-trigger global-audio-action"
              aria-label={t('audioMomentsTitle', language)}
              title={t('audioMomentsTitle', language)}
              aria-expanded={momentsOpen}
              aria-controls={momentsOpen ? momentsId : undefined}
              onClick={() => setMomentsOpen((current) => !current)}
            ><ListMusic aria-hidden="true" /></button>
          ) : <Music2 className="global-audio-mark" aria-hidden="true" />}
          <div className="global-audio-track">
            <strong title={`${currentMusicTrack.title} · ${currentMusicTrack.artist}`}>{currentMusicTrack.title}</strong>
            <div className="global-audio-metadata">
              <small title={moment}>{moment}</small>
            </div>
          </div>
          <button
            type="button"
            ref={playPauseRef}
            className="global-audio-action"
            aria-label={enabled ? copy.pause : copy.play}
            aria-pressed={enabled}
            title={enabled ? copy.pause : copy.play}
            onClick={() => setEnabled(!enabled)}
          >
            {enabled ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          <label className="global-audio-volume">
            <span className="sr-only">{t('audioProgress', language)}</span>
            <input
              type="range"
              min="0"
              max="100"
              step="0.1"
              value={musicDuration > 0 ? Math.min(100, musicCurrentTime / musicDuration * 100) : 0}
              disabled={musicDuration <= 0}
              aria-label={t('audioProgress', language)}
              title={t('audioProgress', language)}
              onChange={(event) => seekMusic(Number(event.currentTarget.value) / 100 * musicDuration)}
            />
          </label>
          <div className="global-audio-volume-control">
          <button
            type="button"
            className="global-audio-action"
            aria-label={muted ? copy.unmute : copy.mute}
            aria-pressed={muted}
            title={muted ? copy.unmute : copy.mute}
            onClick={() => setMuted(!muted)}
          >
            {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
          </button>
          <label className="global-audio-volume-adjustment backdrop-blur-sm">
            <span>{copy.volume}</span>
            <input type="range" min="0" max="1" step="0.05" value={masterVolume}
              aria-label={copy.volume} onChange={(event) => setMasterVolume(Number(event.currentTarget.value))} />
          </label>
          </div>
          {currentMusicTrack.sourceUrl ? (
            <a
              className="global-audio-credit"
              href={currentMusicTrack.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${copy.source} ${currentMusicTrack.sourceName || currentMusicTrack.title}`}
              title={`${copy.source} ${currentMusicTrack.sourceName || currentMusicTrack.title}`}
            >
              <ExternalLink aria-hidden="true" />
            </a>
          ) : null}
          {momentsOpen && hasMusicMoments(musicTracks) ? (
            <div
              ref={momentsListRef}
              id={momentsId}
              className="global-audio-moments backdrop-blur-sm"
              role="group"
              aria-label={t('audioMomentsTitle', language)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  setMomentsOpen(false);
                  momentsTriggerRef.current?.focus();
                  return;
                }
                const buttons = Array.from(momentsListRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
                const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                const next = event.key === 'ArrowDown' ? Math.min(buttons.length - 1, index + 1)
                  : event.key === 'ArrowUp' ? Math.max(0, index - 1)
                  : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : -1;
                if (next >= 0) { event.preventDefault(); buttons[next]?.focus(); }
              }}
            >
              <p>{t('audioMomentsTitle', language)}</p>
              {musicTracks.map((track, index) => (
                <button
                  key={track.id}
                  type="button"
                  aria-current={track.id === currentMusicTrack.id ? 'true' : undefined}
                  onClick={() => {
                    selectMusicTrack(track.id);
                    setMomentsOpen(false);
                    momentsTriggerRef.current?.focus();
                  }}
                >
                  <span className="global-audio-moment-number">{String(index + 1).padStart(2, '0')}</span>
                  <span><strong>{track.title}</strong>{track.moment ? <small>{track.moment}</small> : null}</span>
                  {track.id === currentMusicTrack.id ? <Play aria-hidden="true" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        className="global-audio-trigger top-control-button notebook-action notebook-action-icon backdrop-blur-sm"
        aria-label={open ? copy.close : copy.controls}
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        aria-haspopup="dialog"
        title={open ? copy.close : copy.controls}
        onClick={() => { setOpen((current) => !current); setMomentsOpen(false); }}
      >
        {open ? <X aria-hidden="true" /> : <Music2 aria-hidden="true" />}
      </button>
    </div>
  );
}
