// colors.ts - The Owl Scanner "night owl" palette. Every color in the app comes from here.

export const colors = {
  // Backgrounds: deep navy, surfaces step up slightly lighter.
  background: '#0E1420',
  surface: '#162033',
  surfaceRaised: '#1E2A40',
  surfacePressed: '#26344E',
  border: '#2A3852',

  // Brand accents.
  accent: '#FFB020', // amber
  accentSoft: 'rgba(255, 176, 32, 0.16)',
  accentGlow: 'rgba(255, 176, 32, 0.45)',
  onAccent: '#1A1206', // text/icons drawn on top of amber
  secondary: '#2DD4BF', // teal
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

  // Misc.
  overlay: 'rgba(6, 10, 18, 0.72)',
  shadow: '#000000',
  transparent: 'transparent',

  // Owl logo parts (kept here so the logo also follows the theme).
  owlBody: '#3B2F5C',
  owlBodyDark: '#2A2145',
  owlBelly: '#F4E3C1',
  owlEyeRing: '#FFB020',
  owlPupil: '#0E1420',
  owlBeak: '#FF8A3D',
  white: '#FFFFFF',

  // Page markup inks (drawn onto paper, so they are chosen for white backgrounds).
  inkDark: '#1B1F2A',
  inkBlue: '#1D4ED8',
  inkRed: '#C62828',
  inkPaper: '#FFFFFF', // the eraser paints with paper white
  inkWatermark: '#7C8494',
} as const;

export type ColorName = keyof typeof colors;
