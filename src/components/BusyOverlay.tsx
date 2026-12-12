// BusyOverlay.tsx - Full-screen dimmed overlay with a spinner and a status line, shown
// while pages are being prepared or saved. Blocks touches so nothing runs twice.
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { colors, radii, spacing, makeStyles } from '../theme';
import { AppText } from './AppText';
import { OwlLogo } from './OwlLogo';

type Props = { visible: boolean; message: string };

export function BusyOverlay({ visible, message }: Props) {
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.box}>
          <OwlLogo size={56} />
          <ActivityIndicator color={colors.accent} />
          <AppText variant="bodyStrong" align="center">
            {message}
          </AppText>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles(() => ({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  box: {
    minWidth: 220,
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xxl,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
}));
