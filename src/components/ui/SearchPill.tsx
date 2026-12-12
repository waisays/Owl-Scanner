// SearchPill.tsx - Big rounded search bar used at the top of Home and Library.
// Two modes:
//   - field: a real text input (pass value + onChangeText)
//   - button: looks the same but opens search elsewhere (pass onPress, e.g. on Home)
// An optional round filter button sits at the end. Row layout mirrors in RTL.
import { TextInput, View } from 'react-native';
import { colors, makeStyles, radii, shadows, spacing, typography } from '../../theme';
import { AppText } from '../AppText';
import { Icon } from '../Icon';
import { PressableScale } from '../PressableScale';

type Props = {
  placeholder: string;
  value?: string;
  onChangeText?: (text: string) => void;
  /** Button mode: the whole pill is tappable and shows the placeholder. */
  onPress?: () => void;
  onFilterPress?: () => void;
  filterLabel?: string;
  clearLabel?: string;
  autoFocus?: boolean;
};

export function SearchPill({
  placeholder,
  value = '',
  onChangeText,
  onPress,
  onFilterPress,
  filterLabel,
  clearLabel,
  autoFocus,
}: Props) {
  const styles = useStyles();
  const filter = onFilterPress ? (
    <PressableScale
      onPress={onFilterPress}
      style={styles.filter}
      accessibilityLabel={filterLabel}
      pressedScale={0.92}
    >
      <Icon name="filter" size={20} color={colors.onAccent} />
    </PressableScale>
  ) : null;

  if (onPress) {
    return (
      <View style={styles.row}>
        <PressableScale onPress={onPress} style={styles.pill} accessibilityRole="search" accessibilityLabel={placeholder}>
          <Icon name="search" size={20} color={colors.textMuted} />
          <AppText color="textFaint" numberOfLines={1} style={styles.flex}>
            {placeholder}
          </AppText>
        </PressableScale>
        {filter}
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <View style={styles.pill}>
        <Icon name="search" size={20} color={colors.textMuted} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          autoFocus={autoFocus}
          maxLength={100}
          style={styles.input}
          accessibilityLabel={placeholder}
        />
        {value.length > 0 && onChangeText ? (
          <PressableScale
            onPress={() => onChangeText('')}
            accessibilityLabel={clearLabel}
            hitSlop={10}
            pressedScale={0.85}
          >
            <Icon name="close" size={18} color={colors.textMuted} />
          </PressableScale>
        ) : null}
      </View>
      {filter}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pill: {
    flex: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.xl,
    ...shadows.card,
  },
  flex: { flex: 1 },
  input: {
    ...typography.body,
    flex: 1,
    color: colors.text,
    paddingVertical: spacing.md,
    textAlign: 'auto',
  },
  filter: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
}));
