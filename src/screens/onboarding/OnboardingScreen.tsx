// OnboardingScreen.tsx - Three short welcome slides shown on the very first start
// (before the main navigation). Each slide can be skipped; finishing or skipping sets
// settings.onboardingDone, after which App renders the normal app. Slides change with a
// fade/slide animation instead of a horizontal pager, which stays reliable in RTL (Urdu).
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Icon, type IconName } from '../../components/Icon';
import { OwlLogo } from '../../components/OwlLogo';
import { PressableScale } from '../../components/PressableScale';
import { successFeedback, tapFeedback } from '../../services/haptics';
import { useSettingsStore } from '../../store/settingsStore';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';

type Slide = { key: 'scan' | 'read' | 'private'; icon: IconName };

const SLIDES: Slide[] = [
  { key: 'scan', icon: 'scanFrame' },
  { key: 'read', icon: 'text' },
  { key: 'private', icon: 'lock' },
];

export function OnboardingScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const finish = useSettingsStore((s) => s.finishOnboarding);
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const last = index === SLIDES.length - 1;

  const next = () => {
    if (last) {
      successFeedback();
      finish();
      return;
    }
    tapFeedback();
    setIndex(index + 1);
  };

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.topRow}>
        <AppText variant="label" color="textMuted">
          {t('onboarding.step', { current: index + 1, total: SLIDES.length })}
        </AppText>
        {!last ? (
          <PressableScale onPress={finish} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('onboarding.skip')}>
            <AppText variant="bodyStrong" color="accentText">
              {t('onboarding.skip')}
            </AppText>
          </PressableScale>
        ) : null}
      </View>

      {/* key = slide: React re-mounts the block so the entering animation plays again. */}
      <View key={slide.key} style={styles.body}>
        <Animated.View entering={FadeInUp.duration(450)} style={styles.art}>
          <View style={styles.halo}>
            <OwlLogo size={132} withBadge />
          </View>
          <View style={styles.badge}>
            <Icon name={slide.icon} size={28} color={colors.onAccent} />
          </View>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(120).duration(400)} style={styles.text}>
          <AppText variant="display" align="center">
            {t(`onboarding.${slide.key}.title`)}
          </AppText>
          <AppText color="textMuted" align="center">
            {t(`onboarding.${slide.key}.body`)}
          </AppText>
        </Animated.View>
      </View>

      <View style={styles.footer}>
        <View style={styles.dots} accessible accessibilityLabel={t('onboarding.step', { current: index + 1, total: SLIDES.length })}>
          {SLIDES.map((s, i) => (
            <View key={s.key} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
        <Button title={last ? t('onboarding.start') : t('onboarding.next')} icon={last ? 'check' : 'chevron'} onPress={next} />
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.xl },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    minHeight: 48,
  },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xxl },
  art: { alignItems: 'center', justifyContent: 'center' },
  halo: { borderRadius: radii.pill, ...shadows.glow },
  badge: {
    position: 'absolute',
    bottom: -spacing.sm,
    end: -spacing.sm,
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    borderWidth: 4,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { gap: spacing.md, maxWidth: 420 },
  footer: { gap: spacing.xl, paddingBottom: spacing.lg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: radii.pill, backgroundColor: colors.border },
  dotActive: { width: 28, backgroundColor: colors.accent },
}));
