// ads.web.ts - Web variant of ads.ts. The browser preview never shows ads, and
// react-native-google-mobile-ads imports React Native internals that Metro cannot bundle
// for the web, so this file must not mention the package outside of types.
import type { MobileAdsModule } from './ads';

export type { MobileAdsModule };

export const getMobileAds = (): MobileAdsModule | null => null;

export const isAdsAvailable = (): boolean => false;
