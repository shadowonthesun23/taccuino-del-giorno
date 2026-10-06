import { IM_Fell_Double_Pica, Caveat } from 'next/font/google';
import localFont from 'next/font/local';

export const garamond = IM_Fell_Double_Pica({
  variable: '--font-im-fell-double-pica',
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  display: 'swap',
});

export const ebGaramond = localFont({
  src: [
    { path: '../public/fonts/EBGaramond-Regular.ttf', weight: '400', style: 'normal' },
    { path: '../public/fonts/EBGaramond-Italic.ttf', weight: '400', style: 'italic' },
    { path: '../public/fonts/EBGaramond-Bold.ttf', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  fallback: ['Georgia', 'serif'],
});

export const caveat = Caveat({
  subsets: ['latin'],
  weight: ['400', '700'],
  display: 'swap',
});

export const jocky = localFont({
  src: '../public/fonts/JockyStarline.ttf',
  display: 'block',
  preload: true,
  fallback: ['serif'],
});

export const masterSignature = localFont({
  src: '../public/fonts/MasterSignature.otf',
  display: 'block',
  preload: true,
  fallback: ['serif'],
});

export const janeAust = localFont({
  src: '../public/fonts/JaneAust.ttf',
  display: 'block',
  preload: true,
  fallback: ['cursive', 'serif'],
  style: 'normal',
  weight: '400',
});

export const stampwriter = localFont({
  src: '../public/fonts/STAMPWRITER-KIT.ttf',
  display: 'swap',
  preload: true,
  fallback: ['Courier New', 'monospace'],
});
