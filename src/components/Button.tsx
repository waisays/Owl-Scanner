// Button.tsx - Pill-shaped buttons: primary (amber), secondary (teal outline),
// ghost (text only) and danger.
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, shadows, spacing, type ColorName, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

type Props = {
  title: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

const TEXT_COLOR: Record<Variant, ColorName> = {
  primary: 'onAccent',
  secondary: 'secondary',
  ghost: 'accent',
  danger: 'white',
};

export function Button({ title, onPress, variant = 'primary', icon, loading, disabled, style }: Props) {
  const styles = useStyles();
  const textColor = TEXT_COLOR[variant];
  const inactive = disabled || loading;
  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={[styles.base, styles[variant], inactive && styles.disabled, style]}
    >
      {loading ? (
        <ActivityIndicator color={colors[textColor]} />
      ) : (
        <View style={styles.row}>
          {icon && <Icon name={icon} size={20} color={colors[textColor]} />}
          {/* flexShrink lets long labels (German compounds) wrap instead of overflowing. */}
          <AppText variant="bodyStrong" color={textColor} align="center" style={styles.label}>
            {title}
          </AppText>
        </View>
      )}
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  label: { flexShrink: 1 },
  base: {
    minHeight: 50,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  primary: { backgroundColor: colors.accent, ...shadows.glow },
  secondary: { borderWidth: 1.5, borderColor: colors.secondary },
  ghost: { backgroundColor: colors.transparent },
  danger: { backgroundColor: colors.danger },
  disabled: { opacity: 0.5 },
}));
