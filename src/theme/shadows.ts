// shadows.ts - Soft elevation and the amber "halo" glow used on the scan button and
// highlighted cards. iOS uses shadow*, Android uses elevation (+ shadowColor on API 28+).
import type { ViewStyle } from 'react-native';
import { colors } from './colors';

export const shadows = {
  none: {},
  soft: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  card: {
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  glow: {
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 18,
    elevation: 12,
  },
} as const satisfies Record<string, ViewStyle>;
