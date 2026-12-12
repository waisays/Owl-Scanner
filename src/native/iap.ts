// iap.ts - On-demand access to react-native-purchases (RevenueCat, "Owl Pro", phase h).
// null in Expo Go and on the web; the paywall then explains that buying needs the full app.
import { lazyOptional } from './loadOptional';

export type PurchasesModule = typeof import('react-native-purchases');

export const getPurchases = lazyOptional<PurchasesModule>(
  'react-native-purchases',
  [{ legacy: 'RNPurchases' }],
  () => require('react-native-purchases') as PurchasesModule,
);

export const isPurchasesAvailable = (): boolean => getPurchases() !== null;
