import type React from 'react';
import type { LanguageCode } from '@/lib/types';

interface LanguageConfig {
  code: LanguageCode;
  name: string;
  flag: React.ReactNode;
}

export const THEME_MODE_COPY: Record<LanguageCode, {
  label: string;
  light: string;
  dark: string;
  system: string;
}> = {
  IT: { label: 'Tema', light: 'Chiaro', dark: 'Scuro', system: 'Sistema' },
  EN: { label: 'Theme', light: 'Light', dark: 'Dark', system: 'System' },
  FR: { label: 'Thème', light: 'Clair', dark: 'Sombre', system: 'Système' },
  DE: { label: 'Thema', light: 'Hell', dark: 'Dunkel', system: 'System' },
  ES: { label: 'Tema', light: 'Claro', dark: 'Oscuro', system: 'Sistema' },
  PT: { label: 'Tema', light: 'Claro', dark: 'Escuro', system: 'Sistema' },
};

export const SYSTEM_THEME_DESCRIPTION: Record<LanguageCode, string> = {
  IT: 'Sistema: segui il tema del dispositivo',
  EN: 'System: follow the device theme',
  FR: 'Système : suivre le thème de l’appareil',
  DE: 'System: dem Gerätedesign folgen',
  ES: 'Sistema: seguir el tema del dispositivo',
  PT: 'Sistema: seguir o tema do dispositivo',
};

export const LANGUAGES: LanguageConfig[] = [
  {
    code: 'IT',
    name: 'Italiano',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="10" height="20" fill="#4B634E" />
        <rect x="10" width="10" height="20" fill="#FBF8F2" />
        <rect x="20" width="10" height="20" fill="#AD4A3F" />
      </svg>
    ),
  },
  {
    code: 'EN',
    name: 'English',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="30" height="20" fill="#2B3A54" />
        <path d="M0,0 L30,20 M30,0 L0,20" stroke="#FBF8F2" strokeWidth="3" />
        <path d="M0,0 L30,20 M30,0 L0,20" stroke="#AD4A3F" strokeWidth="1" />
        <path d="M15,0 L15,20 M0,10 L30,10" stroke="#FBF8F2" strokeWidth="5" />
        <path d="M15,0 L15,20 M0,10 L30,10" stroke="#AD4A3F" strokeWidth="3" />
      </svg>
    ),
  },
  {
    code: 'FR',
    name: 'Français',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="10" height="20" fill="#2B3A54" />
        <rect x="10" width="10" height="20" fill="#FBF8F2" />
        <rect x="20" width="10" height="20" fill="#AD4A3F" />
      </svg>
    ),
  },
  {
    code: 'DE',
    name: 'Deutsch',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="30" height="6.6" fill="#2A2A2A" />
        <rect y="6.6" width="30" height="6.8" fill="#AD4A3F" />
        <rect y="13.4" width="30" height="6.6" fill="#C99B49" />
      </svg>
    ),
  },
  {
    code: 'ES',
    name: 'Español',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="30" height="5" fill="#AD4A3F" />
        <rect y="5" width="30" height="10" fill="#C99B49" />
        <rect y="15" width="30" height="5" fill="#AD4A3F" />
        <circle cx="8" cy="10" r="1.8" fill="#AD4A3F" />
      </svg>
    ),
  },
  {
    code: 'PT',
    name: 'Português',
    flag: (
      <svg viewBox="0 0 30 20" className="w-5 h-3.5 select-none opacity-85 saturate-[0.75] contrast-[0.9] rounded-[2px] inline-block shrink-0">
        <rect width="12" height="20" fill="#4B634E" />
        <rect x="12" width="18" height="20" fill="#AD4A3F" />
        <circle cx="12" cy="10" r="2" fill="#C99B49" />
      </svg>
    ),
  },
];
