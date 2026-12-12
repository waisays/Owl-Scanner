// shadows.ts - Elevation per theme. Light theme: soft, layered navy-tinted shadows.
// Dark theme: shadows barely show on navy, so surfaces rely on subtle borders instead
// and shadows stay faint. iOS uses shadow*, Android uses elevation.
// `shadows` is live, like `colors`: applyTheme() swaps the values.
import type { ViewStyle } from 'react-native';
import { palettes, type ThemeName } from './colors';

type ShadowSet = { none: ViewStyle; card: ViewStyle; soft: ViewStyle; glow: ViewStyle };

function build(name: ThemeName): ShadowSet {
  const c = palettes[name];
  const light = name === 'light';
  return {
    none: {},
    card: {
      shadowColor: c.shadow,
      shadowOffset: { width: 0, height: light ? 6 : 4 },
      shadowOpacity: light ? 0.07 : 0.25,
      shadowRadius: light ? 16 : 10,
      elevation: light ? 2 : 3,
    },
    soft: {
      shadowColor: c.shadow,
      shadowOffset: { width: 0, height: light ? 10 : 6 },
      shadowOpacity: light ? 0.12 : 0.35,
      shadowRadius: light ? 24 : 12,
      elevation: light ? 8 : 6,
    },
    glow: {
      shadowColor: c.accent,
      shadowOffset: { width: 0, height: light ? 8 : 0 },
      shadowOpacity: light ? 0.35 : 0.6,
      shadowRadius: 18,
      elevation: 10,
    },
  };
}

export const shadowSets: Record<ThemeName, ShadowSet> = { light: build('light'), dark: build('dark') };

export const shadows: ShadowSet = { ...shadowSets.light };
