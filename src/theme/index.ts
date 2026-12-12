// theme/index.ts - Single import point for the design system.
export { colors, palettes } from './colors';
export type { ColorName, Palette, ThemeName } from './colors';
export { spacing, radii } from './spacing';
export { typography, fontWeights } from './typography';
export type { TypographyVariant } from './typography';
export { shadows } from './shadows';
export { applyTheme, getThemeName, makeStyles } from './theme';

// Shared animation timings (ms) so motion feels consistent everywhere.
export const motion = {
  fast: 150,
  normal: 250,
  slow: 400,
} as const;

/** Scale of pressable cards and rows while pressed. */
export const PRESS_SCALE = 0.98;
