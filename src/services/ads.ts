// ads.ts - Starts Google Mobile Ads for free-plan users (react-native-google-mobile-ads).
// Order required by Google: first gather consent with the UMP form (shown only where the
// law asks for it, e.g. the EEA), then initialize the SDK, then load banners. This runs
// lazily the first time a banner is allowed, so Owl Pro users never see a consent form.
// Expo Go and the web have no ads module: everything here is then a no-op.
import { adsSwitchOn, bannerUnitId } from '../config/ads';
import { getMobileAds } from '../native/ads';
import { useAdsStore } from '../store/adsStore';
import { logError } from '../utils/errors';
import { appConfig } from './config';

let starting: Promise<void> | null = null;

/** True when the owner switch is on (EXPO_PUBLIC_ADS_ENABLED). */
export const adsSwitch = (): boolean => adsSwitchOn(appConfig.adsEnabled);

/** Banner unit id for this build, or null = this build shows no ads. */
export function bannerUnit(): string | null {
  const mod = getMobileAds();
  if (!mod) return null;
  return bannerUnitId(appConfig.admobBannerAndroid, __DEV__, mod.TestIds.ADAPTIVE_BANNER);
}

/** Gathers consent and starts the SDK once per app run. Never throws. */
export function startAds(): Promise<void> {
  if (starting) return starting;
  const mod = getMobileAds();
  const store = useAdsStore.getState();
  if (!mod) return Promise.resolve();
  store.set({ status: 'starting' });
  starting = (async () => {
    try {
      // Shows Google's consent form when required; otherwise returns at once.
      const info = await mod.AdsConsent.gatherConsent();
      useAdsStore.getState().set({
        privacyOptions: info.privacyOptionsRequirementStatus === mod.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
      });
      if (!info.canRequestAds) {
        useAdsStore.getState().set({ status: 'blocked' });
        return;
      }
      await mod.default().initialize();
      useAdsStore.getState().set({ status: 'ready' });
    } catch (e) {
      // No network for the consent check, SDK trouble ...: simply no ads this run.
      logError('ads.start', e);
      useAdsStore.getState().set({ status: 'blocked' });
    }
  })();
  return starting;
}

/** Opens Google's form to change ad choices (Settings). Returns false when unavailable. */
export async function showAdPrivacyOptions(): Promise<boolean> {
  const mod = getMobileAds();
  if (!mod) return false;
  const info = await mod.AdsConsent.showPrivacyOptionsForm();
  // A new choice can allow or forbid ads; the next app start applies it to the SDK.
  if (!info.canRequestAds) useAdsStore.getState().set({ status: 'blocked' });
  return true;
}
