// AdBanner.tsx - One quiet banner ad for free-plan users on a browsing screen.
// Renders NOTHING unless src/config/ads.ts allows it (switch on, free plan, allowed
// placement, ads module in this build, unit id for this build) and consent was gathered.
// A failed load also hides it. Small "Ad" label + "Remove ads" link to the Owl Pro screen.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { adsAllowed, type AdPlacement } from '../config/ads';
import { useIsPro } from '../hooks/useIsPro';
import { getMobileAds } from '../native/ads';
import { adsSwitch, bannerUnit, startAds } from '../services/ads';
import { useAdsStore } from '../store/adsStore';
import { colors, makeStyles, radii, spacing } from '../theme';
import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type Props = {
  placement: AdPlacement;
  /** Opens the Owl Pro screen (the screen owns navigation). */
  onRemoveAds: () => void;
};

export function AdBanner({ placement, onRemoveAds }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const isPro = useIsPro();
  const status = useAdsStore((s) => s.status);
  const [failed, setFailed] = useState(false);
  const mod = getMobileAds();
  const unitId = bannerUnit();
  const allowed =
    unitId !== null && adsAllowed({ switchOn: adsSwitch(), isPro, nativeAvailable: mod !== null, placement });

  // First allowed banner of the run: gather consent and start the SDK (once).
  useEffect(() => {
    if (allowed) void startAds();
  }, [allowed]);

  if (!allowed || !mod || !unitId || status !== 'ready' || failed) return null;
  const { BannerAd, BannerAdSize } = mod;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <AppText variant="caption" color="textMuted">
          {t('ads.label')}
        </AppText>
        <PressableScale onPress={onRemoveAds} accessibilityRole="button" accessibilityLabel={t('ads.remove')}>
          <AppText variant="caption" color="accent">
            {t('ads.remove')}
          </AppText>
        </PressableScale>
      </View>
      <View style={styles.banner}>
        <BannerAd
          unitId={unitId}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          onAdFailedToLoad={() => setFailed(true)}
        />
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: {
    marginTop: spacing.lg,
    gap: spacing.xs,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  banner: {
    alignItems: 'center',
    overflow: 'hidden',
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
}));
