// Card.tsx - The signature rounded (20px) navy card. Tappable when onPress is given;
// `glow` adds the soft amber halo for highlighted content.
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, shadows, spacing, makeStyles, getThemeName, PRESS_SCALE } from '../theme';
import { PressableScale } from './PressableScale';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Card({ children, onPress, onLongPress, glow, style, accessibilityLabel }: Props) {
  const styles = useStyles();
  const cardStyle = [styles.card, glow ? styles.glow : shadows.card, style];
  if (!onPress && !onLongPress) {
    return <View style={cardStyle}>{children}</View>;
  }
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      style={cardStyle}
      pressedScale={PRESS_SCALE}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.lg,
    // Light theme: the shadow lifts the card; dark theme: a subtle border outlines it.
    borderWidth: getThemeName() === 'dark' ? StyleSheet.hairlineWidth : 0,
    borderColor: colors.border,
  },
  glow: {
    ...shadows.glow,
    borderColor: colors.accent,
  },
}));
