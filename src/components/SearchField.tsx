// SearchField.tsx - Rounded search input with a magnifier icon and a clear button.
// Text direction follows the layout (start/end), so it works in Urdu (RTL) too.
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, radii, spacing, typography, makeStyles } from '../theme';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  clearLabel: string;
};

export function SearchField({ value, onChangeText, placeholder, clearLabel }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.root}>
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
        maxLength={100}
        style={styles.input}
        accessibilityLabel={placeholder}
      />
      {value.length > 0 ? (
        <PressableScale
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          hitSlop={10}
          pressedScale={0.85}
        >
          <Icon name="close" size={18} color={colors.textMuted} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  input: {
    ...typography.body,
    flex: 1,
    color: colors.text,
    paddingVertical: spacing.md,
    textAlign: 'auto',
  },
}));
