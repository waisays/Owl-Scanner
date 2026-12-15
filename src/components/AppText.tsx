// AppText.tsx - Text with a theme typography variant and theme color. Use this instead
// of <Text> so type sizes stay consistent. Text alignment follows the layout direction
// (start/end), which keeps Urdu RTL correct.
// Accessibility: text follows the phone's font size setting. Each variant has a cap so
// very large settings stay readable without breaking layouts (big type is capped lower
// because it starts large), and the title variants are announced as headings.
// Scripts: letter spacing and line height are adapted to the active language (Arabic, Urdu,
// Hindi, Chinese; see theme/scripts.ts), and Android hyphenates long words (German
// compounds) instead of cutting them off.
import { Text, type TextProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, typography, type ColorName, type TypographyVariant } from '../theme';
import { scriptTextStyle } from '../theme/scripts';

type Props = TextProps & {
  variant?: TypographyVariant;
  color?: ColorName;
  align?: 'auto' | 'center';
};

// Brand accents used as TEXT get their higher-contrast variants (same in dark theme,
// deeper on the light theme's white surfaces).
const TEXT_TONE: Partial<Record<ColorName, ColorName>> = {
  accent: 'accentText',
  secondary: 'secondaryText',
};

const MAX_SCALE: Record<TypographyVariant, number> = {
  display: 1.3,
  title: 1.35,
  heading: 1.5,
  subheading: 1.6,
  body: 1.8,
  bodyStrong: 1.8,
  caption: 1.8,
  label: 1.6,
};

const HEADER_VARIANTS: ReadonlySet<TypographyVariant> = new Set(['display', 'title', 'heading']);

export function AppText({ variant = 'body', color = 'text', align = 'auto', style, ...rest }: Props) {
  // Subscribing to i18n re-renders the text with the new script settings on a language change.
  const { i18n } = useTranslation();
  return (
    <Text
      maxFontSizeMultiplier={MAX_SCALE[variant]}
      android_hyphenationFrequency="normal"
      accessibilityRole={HEADER_VARIANTS.has(variant) ? 'header' : undefined}
      {...rest}
      style={[scriptTextStyle(typography[variant], i18n.language), { color: colors[TEXT_TONE[color] ?? color], textAlign: align }, style]}
    />
  );
}
