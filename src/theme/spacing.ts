// spacing.ts - Spacing scale (8px grid; xs/md are half steps for tight spots) and radii.

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  card: 20, // the signature rounded card
  xl: 24, // sheets, the floating tab bar, hero cards
  pill: 999,
} as const;

export type Spacing = keyof typeof spacing;
