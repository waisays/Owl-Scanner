// typography.ts - Big, friendly type scale with generous line heights. Text scales with
// the system font size (React Native default). Uses the platform system font so no font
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
  display: { fontSize: 32, lineHeight: 40, fontWeight: fontWeights.heavy, letterSpacing: -0.6 },
  title: { fontSize: 28, lineHeight: 36, fontWeight: fontWeights.bold, letterSpacing: -0.4 },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: fontWeights.bold, letterSpacing: -0.2 },
  subheading: { fontSize: 17, lineHeight: 24, fontWeight: fontWeights.semibold },
  body: { fontSize: 16, lineHeight: 24, fontWeight: fontWeights.regular },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: fontWeights.semibold },
  caption: { fontSize: 13, lineHeight: 19, fontWeight: fontWeights.medium },
  label: { fontSize: 12, lineHeight: 16, fontWeight: fontWeights.semibold, letterSpacing: 0.3 },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
