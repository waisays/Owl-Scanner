// typography.ts - Big, friendly type scale. Uses the platform system font so no font
// download is needed; weights do the heavy lifting.
import type { TextStyle } from 'react-native';

export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  heavy: '800',
} as const satisfies Record<string, TextStyle['fontWeight']>;

export const typography = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: fontWeights.heavy, letterSpacing: -0.5 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: fontWeights.bold, letterSpacing: -0.3 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: fontWeights.bold },
  subheading: { fontSize: 17, lineHeight: 23, fontWeight: fontWeights.semibold },
  body: { fontSize: 16, lineHeight: 22, fontWeight: fontWeights.regular },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: fontWeights.semibold },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: fontWeights.medium },
  label: { fontSize: 11, lineHeight: 14, fontWeight: fontWeights.semibold, letterSpacing: 0.4 },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
