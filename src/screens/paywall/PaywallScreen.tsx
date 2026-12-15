// PaywallScreen.tsx - Presents Owl Pro: what changes compared with the free plan, the
// monthly price (from src/config/plans.ts) and the subscribe button. Every tool stays open
// on the free plan; Pro only removes the daily task limit and the ads.
// Buying runs through the store billing layer (master plan phase 6). Until that layer is
// connected the button says so clearly instead of pretending to sell anything.
// Opened with { reason: 'limit' } when today's free tasks are used up (hooks/useTaskGate):
// a note at the top then says so and when new free tasks arrive.
import { useLayoutEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Icon, type IconName } from '../../components/Icon';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { BRAND, COMPANY, LEGAL_URLS } from '../../config/brand';
import { FREE_DAILY_TASKS, formatProPrice, PRO_PLAN_NAME } from '../../config/plans';
import type { RootStackScreenProps } from '../../navigation/types';
import { openWebPage } from '../../services/links';
import { nextResetAt } from '../../services/usage';
import { showToast } from '../../store/toastStore';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';

type Benefit = { icon: IconName; key: 'unlimited' | 'noAds' | 'allTools' | 'support' };

const BENEFITS: Benefit[] = [
  { icon: 'sparkle', key: 'unlimited' },
  { icon: 'close', key: 'noAds' },
  { icon: 'toolbox', key: 'allTools' },
  { icon: 'heart', key: 'support' },
];

export function PaywallScreen({ navigation, route }: RootStackScreenProps<'Paywall'>) {
  const styles = useStyles();
  const { t, i18n } = useTranslation();
  const price = formatProPrice(i18n.language);
  const limitReached = route.params?.reason === 'limit';

  useLayoutEffect(() => {
    navigation.setOptions({ title: PRO_PLAN_NAME });
  }, [navigation]);

  return (
    <Screen edges={['bottom']}>
      {limitReached ? (
        <Animated.View entering={FadeInDown.duration(300)}>
          <Card style={styles.limitCard}>
            <Icon name="history" size={22} color={colors.accent} />
            <View style={styles.flex}>
              <AppText variant="bodyStrong">{t('paywall.limitTitle')}</AppText>
              <AppText variant="caption" color="textMuted">
                {t('paywall.limitBody', { limit: FREE_DAILY_TASKS, time: resetTime(i18n.language) })}
              </AppText>
            </View>
          </Card>
        </Animated.View>
      ) : null}
      <Animated.View entering={ZoomIn.duration(400)} style={styles.hero}>
        <View style={styles.halo}>
          <OwlLogo size={96} withBadge />
        </View>
        <AppText variant="display" align="center">
          {PRO_PLAN_NAME}
        </AppText>
        <AppText color="textMuted" align="center">
          {t('paywall.subtitle')}
        </AppText>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(350)}>
        <Card>
          {BENEFITS.map((b) => (
            <View key={b.key} style={styles.benefit}>
              <View style={styles.benefitIcon}>
                <Icon name={b.icon} size={20} color={colors.accent} />
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{t(`paywall.benefit.${b.key}.title`)}</AppText>
                <AppText variant="caption" color="textMuted">
                  {t(`paywall.benefit.${b.key}.body`, { count: FREE_DAILY_TASKS })}
                </AppText>
              </View>
            </View>
          ))}
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(160).duration(350)}>
        <Card glow style={styles.priceCard}>
          <AppText variant="label" color="accent">
            {t('paywall.monthly').toUpperCase()}
          </AppText>
          <AppText variant="title">{t('paywall.pricePerMonth', { price })}</AppText>
          <AppText variant="caption" color="textMuted" align="center">
            {t('paywall.cancelAnytime')}
          </AppText>
        </Card>
      </Animated.View>

      <Button
        title={t('paywall.subscribe', { price })}
        icon="star"
        onPress={() => showToast(t('paywall.storeNotConnected'))}
      />
      <Button title={t('paywall.stayFree')} variant="ghost" onPress={() => navigation.goBack()} />
      <AppText variant="caption" color="textFaint" align="center">
        {t('paywall.freeNote', { count: FREE_DAILY_TASKS })}
      </AppText>
      {/* Store rules: the subscription screen links the terms and the privacy policy. */}
      <View style={styles.legal}>
        <AppText variant="caption" color="secondary" accessibilityRole="link" onPress={() => void openWebPage(LEGAL_URLS.terms)}>
          {t('about.terms')}
        </AppText>
        <AppText variant="caption" color="textFaint">
          ·
        </AppText>
        <AppText variant="caption" color="secondary" accessibilityRole="link" onPress={() => void openWebPage(LEGAL_URLS.privacy)}>
          {t('about.privacy')}
        </AppText>
      </View>
      {COMPANY.name ? (
        <AppText variant="caption" color="textFaint" align="center">
          {t('about.byCompany', { app: BRAND.appName, company: COMPANY.name })}
        </AppText>
      ) : null}
    </Screen>
  );
}

/** Local clock time of the next UTC midnight, when free tasks come back. */
function resetTime(locale: string): string {
  const at = new Date(nextResetAt(Date.now()));
  try {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(at);
  } catch {
    return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  }
}

const useStyles = makeStyles(() => ({
  hero: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.lg },
  halo: { borderRadius: radii.pill, ...shadows.glow, marginBottom: spacing.sm },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  benefitIcon: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  limitCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  priceCard: { alignItems: 'center', gap: spacing.xs },
  legal: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: spacing.sm },
}));
