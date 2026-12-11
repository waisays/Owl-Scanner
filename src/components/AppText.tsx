// AppText.tsx - Text with a theme typography variant and theme color. Use this instead
// of <Text> so type sizes stay consistent. Text alignment follows the layout direction
// (start/end), which keeps Urdu RTL correct.
import { Text, type TextProps } from 'react-native';
import { colors, typography, type ColorName, type TypographyVariant } from '../theme';

type Props = TextProps & {
  variant?: TypographyVariant;
  color?: ColorName;
  align?: 'auto' | 'center';
};

export function AppText({ variant = 'body', color = 'text', align = 'auto', style, ...rest }: Props) {
  return (
    <Text
      {...rest}
      style={[typography[variant], { color: colors[color], textAlign: align }, style]}
    />
  );
}
