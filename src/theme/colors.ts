// colors.ts - The Owl Scanner palettes. Every color in the app comes from here.
// Two themes share the same names:
//   light (default) - airy white and warm off-white, navy text, amber accent
//   dark            - the "night owl" deep navy look
// `colors` is the LIVE palette: applyTheme() copies the chosen palette into it before the
// app tree re-renders, so `colors.x` and makeStyles() always read the active theme.

const brand = {
  amber: '#FFB020',
  teal: '#2DD4BF',
  navy: '#0E1420',
} as const;

const darkPalette = {
  // Backgrounds: deep navy, surfaces step up slightly lighter.
  background: brand.navy,
  surface: '#162033',
  surfaceRaised: '#1E2A40',
  surfacePressed: '#26344E',
  border: '#24324A',

  // Brand accents. *Text variants are used when the accent colors text (contrast).
  accent: brand.amber,
  accentText: brand.amber,
  accentSoft: 'rgba(255, 176, 32, 0.16)',
  accentGlow: 'rgba(255, 176, 32, 0.45)',
  onAccent: '#1A1206', // text/icons drawn on top of amber
  secondary: brand.teal,
  secondaryText: brand.teal,
  secondarySoft: 'rgba(45, 212, 191, 0.16)',

  // Text.
  text: '#F4F1EA',
  textMuted: '#A3ADC2',
  textFaint: '#6B7690',

  // Status.
  success: '#4ADE80',
  warning: '#FBBF24',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.16)',
  info: '#60A5FA',
  infoSoft: 'rgba(96, 165, 250, 0.16)',
  violetSoft: 'rgba(167, 139, 250, 0.16)',
  violet: '#A78BFA',

  // Misc.
  overlay: 'rgba(6, 10, 18, 0.72)',
  shadow: '#000000',
  skeleton: '#1E2A40',
  transparent: 'transparent',
  // Camera viewfinder: always dark, whatever the app theme.
  cameraBackground: '#000000',
  cameraScrim: 'rgba(0, 0, 0, 0.55)',

  // Owl logo parts (kept here so the logo also follows the theme).
  owlBody: '#3B2F5C',
  owlBodyDark: '#2A2145',
  owlBelly: '#F4E3C1',
  owlEyeRing: brand.amber,
  owlPupil: brand.navy,
  owlBeak: '#FF8A3D',
  white: '#FFFFFF',

  // Page markup inks (drawn onto paper, so they are chosen for white backgrounds).
  inkDark: '#1B1F2A',
  inkBlue: '#1D4ED8',
  inkRed: '#C62828',
  inkPaper: '#FFFFFF', // the eraser paints with paper white
  inkWatermark: '#7C8494',
  redaction: '#000000', // covered parts of a redacted page, always solid black
};

export type Palette = { [K in keyof typeof darkPalette]: string };
export type ColorName = keyof Palette;

const lightPalette: Palette = {
  ...darkPalette,
  background: '#FAF7F2', // warm off-white
  surface: '#FFFFFF',
  surfaceRaised: '#F4EFE7',
  surfacePressed: '#EAE3D8',
  border: '#ECE6DC',

  accentText: '#A86400', // deeper amber so accent text stays readable on white
  accentSoft: 'rgba(255, 176, 32, 0.18)',
  accentGlow: 'rgba(255, 176, 32, 0.40)',
  secondaryText: '#0F7F72',
  secondarySoft: 'rgba(45, 212, 191, 0.18)',

  text: brand.navy,
  textMuted: '#5B6478',
  textFaint: '#8E96A8',

  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  info: '#2563EB',
  infoSoft: 'rgba(37, 99, 235, 0.10)',
  violet: '#7C3AED',
  violetSoft: 'rgba(124, 58, 237, 0.10)',

  overlay: 'rgba(14, 20, 32, 0.45)',
  shadow: '#1B2236',
  skeleton: '#EDE7DD',
};

export type ThemeName = 'light' | 'dark';

export const palettes: Record<ThemeName, Palette> = { light: lightPalette, dark: darkPalette };

/** The live palette (starts light, the default theme). */
export const colors: Palette = { ...lightPalette };
