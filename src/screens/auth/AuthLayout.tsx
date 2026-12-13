// AuthLayout.tsx - Shared frame of the account screens (welcome, log in, register, reset,
// verify): safe area, keyboard avoiding scroll view, the owl with its amber halo, a title
// and an optional hint line. Also exports small pieces the forms share.
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { OwlLogo } from '../../components/OwlLogo';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Smaller owl for long forms. */
  compact?: boolean;
};

export function AuthLayout({ title, subtitle, children, compact }: Props) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Animated.View entering={FadeInUp.duration(400)} style={styles.header}>
            <View style={styles.halo}>
              <OwlLogo size={compact ? 72 : 112} withBadge={!compact} />
            </View>
            <AppText variant={compact ? 'title' : 'display'} align="center">
              {title}
            </AppText>
            {subtitle ? (
              <AppText color="textMuted" align="center">
                {subtitle}
              </AppText>
            ) : null}
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(100).duration(400)} style={styles.body}>
            {children}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Coloured info / error box used for server problems and notices. */
export function AuthNoticeBox({ message, tone = 'info' }: { message: string; tone?: 'info' | 'danger' }) {
  const styles = useStyles();
  return (
    <View style={[styles.notice, tone === 'danger' ? styles.noticeDanger : styles.noticeInfo]} accessibilityLiveRegion="polite">
      <Icon name="info" size={20} color={tone === 'danger' ? colors.danger : colors.info} />
      <AppText variant="caption" style={styles.flex}>
        {message}
      </AppText>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.xxl,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  header: { alignItems: 'center', gap: spacing.md },
  halo: { borderRadius: radii.pill, ...shadows.glow, marginBottom: spacing.sm },
  body: { gap: spacing.lg },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  noticeInfo: { backgroundColor: colors.infoSoft },
  noticeDanger: { backgroundColor: colors.dangerSoft },
}));
