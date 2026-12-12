// ads.ts - On-demand access to react-native-google-mobile-ads (phase h). null in Expo Go
// and on the web, where ads are simply not shown.
import { lazyOptional } from './loadOptional';

export type MobileAdsModule = typeof import('react-native-google-mobile-ads');

export const getMobileAds = lazyOptional<MobileAdsModule>(
  'react-native-google-mobile-ads',
  [{ turbo: 'RNGoogleMobileAdsModule' }],
  () => require('react-native-google-mobile-ads') as MobileAdsModule,
);

export const isAdsAvailable = (): boolean => getMobileAds() !== null;
