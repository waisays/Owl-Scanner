// Chip.tsx - Small rounded action button (icon + short label) for compact action rows,
// e.g. the per-page actions on the review screen. Use Button for main actions.
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, spacing, type ColorName, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  color?: ColorName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Chip({ label, onPress, icon, color = 'text', disabled, style }: Props) {
  const styles = useStyles();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={[styles.chip, disabled && styles.disabled, style]}
    >
      {icon ? <Icon name={icon} size={16} color={colors[color]} /> : null}
      {/* Up to two lines, so long translated labels stay readable inside narrow rows. */}
      <AppText variant="caption" color={color} numberOfLines={2} style={styles.label}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  label: { flexShrink: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  disabled: { opacity: 0.4 },
}));
