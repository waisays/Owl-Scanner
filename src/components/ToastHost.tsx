// ToastHost.tsx - Renders the current toast from toastStore near the top of the screen,
// slides it in with Reanimated and hides it automatically after a few seconds.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToastStore, type ToastKind } from '../store/toastStore';
import { colors, radii, shadows, spacing, type ColorName, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

const DURATION_MS = 3200;

const KIND_STYLE: Record<ToastKind, { icon: IconName; color: ColorName }> = {
  info: { icon: 'info', color: 'secondary' },
  success: { icon: 'check', color: 'success' },
  error: { icon: 'info', color: 'danger' },
};

export function ToastHost() {
  const styles = useStyles();
  const toast = useToastStore((s) => s.toast);
  const hide = useToastStore((s) => s.hide);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => hide(toast.id), DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast, hide]);

  if (!toast) return null;
  const kind = KIND_STYLE[toast.kind];

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + spacing.sm }]}>
      <Animated.View key={toast.id} entering={FadeInUp.springify()} exiting={FadeOutUp}>
        <PressableScale
          onPress={() => hide(toast.id)}
          haptic={false}
          accessibilityRole="alert"
          style={[styles.toast, { borderColor: colors[kind.color] }]}
        >
          <Icon name={kind.icon} size={20} color={colors[kind.color]} />
          <AppText variant="bodyStrong" style={styles.text}>
            {toast.message}
          </AppText>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  host: { position: 'absolute', start: spacing.lg, end: spacing.lg, zIndex: 1000 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radii.card,
    borderWidth: 1,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    ...shadows.soft,
  },
  text: { flex: 1 },
}));
