// PromptModal.tsx - Cross-platform text prompt (Alert.prompt only exists on iOS).
// Used for naming and renaming folders and documents.
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, radii, spacing, typography, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';

type Props = {
  visible: boolean;
  title: string;
  label?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

export function PromptModal({
  visible,
  title,
  label,
  placeholder,
  initialValue = '',
  confirmLabel,
  onConfirm,
  onCancel,
}: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  // Reset the field each time the modal opens.
  useEffect(() => {
    if (visible) {
      setValue(initialValue);
      setError(null);
    }
  }, [visible, initialValue]);

  const submit = () => {
    if (!value.trim()) {
      setError(t('library.nameRequired'));
      return;
    }
    onConfirm(value.trim());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <AppText variant="heading">{title}</AppText>
          {label ? (
            <AppText variant="caption" color="textMuted">
              {label}
            </AppText>
          ) : null}
          <TextInput
            value={value}
            onChangeText={(text) => {
              setValue(text);
              if (error) setError(null);
            }}
            placeholder={placeholder}
            placeholderTextColor={colors.textFaint}
            autoFocus
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={submit}
            selectionColor={colors.accent}
            style={[styles.input, error ? styles.inputError : null]}
          />
          {error ? (
            <AppText variant="caption" color="danger">
              {error}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            <Button title={t('common.cancel')} variant="ghost" onPress={onCancel} />
            <Button title={confirmLabel} onPress={submit} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles(() => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.xl,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  input: {
    ...typography.body,
    color: colors.text,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    textAlign: 'auto',
  },
  inputError: { borderColor: colors.danger },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
}));
