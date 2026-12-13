// TextField.tsx - Labelled text input for forms (login, register, account). Shows an error
// line under the field and, for passwords, an eye button to show / hide the text.
// Uses logical alignment (textAlign 'auto'), so it works in RTL languages too.
import { useState, type ComponentRef, type Ref } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, makeStyles, radii, spacing, typography } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

/** The instance behind a TextField ref (focus(), blur() ...). */
export type TextFieldHandle = ComponentRef<typeof TextInput>;

type Props = Omit<TextInputProps, 'style' | 'secureTextEntry' | 'ref'> & {
  ref?: Ref<TextFieldHandle>;
  label: string;
  error?: string | null;
  /** Password field: hidden text plus a show / hide button. */
  password?: boolean;
};

// React 19: `ref` is a normal prop, no forwardRef needed.
export function TextField({ label, error, password, ref, ...input }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(true);
  return (
    <View style={styles.wrap}>
      <AppText variant="label" color="textMuted">
        {label}
      </AppText>
      <View style={[styles.box, error ? styles.boxError : null]}>
        <TextInput
          ref={ref}
          {...input}
          accessibilityLabel={label}
          secureTextEntry={password ? hidden : false}
          autoCorrect={password ? false : input.autoCorrect}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          style={styles.input}
        />
        {password ? (
          <PressableScale
            onPress={() => setHidden(!hidden)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('auth.showPassword') : t('auth.hidePassword')}
            style={styles.eye}
          >
            <Icon name={hidden ? 'eye' : 'eyeOff'} size={20} color={colors.textMuted} />
          </PressableScale>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: { gap: spacing.xs },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  boxError: { borderColor: colors.danger },
  input: {
    ...typography.body,
    flex: 1,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    textAlign: 'auto',
  },
  eye: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
}));
