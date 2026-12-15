// revenueCat.ts - Google Play (and App Store) subscriptions through RevenueCat's free tier
// (react-native-purchases). The PocketBase user id is the RevenueCat app user id, so the
// RevenueCat webhook can write the user's `entitlements` row on the server.
// Missing native module (Expo Go, web) or missing key: unavailable() says which.
import { Platform } from 'react-native';
import { PRO_PRODUCT_ID } from '../../config/plans';
import { getPurchases } from '../../native/iap';
import { logError } from '../../utils/errors';
import { appConfig } from '../config';
import type { BillingProvider, PurchaseOutcome } from './types';

const apiKey = (): string | undefined =>
  Platform.OS === 'ios' ? appConfig.revenueCatIosKey : appConfig.revenueCatAndroidKey;

let configuredFor: string | null = null;

/** Configures the SDK once per account (logIn when the account changes). */
async function ensureConfigured(userId: string): Promise<void> {
  const Purchases = getPurchases()?.default;
  const key = apiKey();
  if (!Purchases || !key) return;
  if (configuredFor === null) {
    Purchases.configure({ apiKey: key, appUserID: userId });
  } else if (configuredFor !== userId) {
    await Purchases.logIn(userId);
  }
  configuredFor = userId;
}

/** RevenueCat errors carry userCancelled and a code; PAYMENT_PENDING has code '20'. */
export function readError(e: unknown): PurchaseOutcome {
  const err = (e ?? {}) as { userCancelled?: boolean | null; code?: string; message?: string };
  if (err.userCancelled) return { kind: 'cancelled' };
  if (err.code === '20') return { kind: 'pending' };
  return { kind: 'failed', message: err.message };
}

export const revenueCatProvider: BillingProvider = {
  id: 'revenuecat',

  unavailable: () => {
    if (!getPurchases()) return 'notInBuild';
    if (!apiKey()) return 'noKey';
    return null;
  },

  identify: async (userId) => {
    try {
      await ensureConfigured(userId);
    } catch (e) {
      logError('billing.identify', e);
    }
  },

  getOffer: async () => {
    const mod = getPurchases();
    if (!mod || configuredFor === null) return null;
    try {
      const products = await mod.default.getProducts([PRO_PRODUCT_ID], mod.PRODUCT_CATEGORY.SUBSCRIPTION);
      const product = products[0];
      return product ? { productId: product.identifier, priceString: product.priceString } : null;
    } catch (e) {
      logError('billing.offer', e);
      return null;
    }
  },

  purchase: async () => {
    const mod = getPurchases();
    if (!mod || configuredFor === null) return { kind: 'failed' };
    try {
      const products = await mod.default.getProducts([PRO_PRODUCT_ID], mod.PRODUCT_CATEGORY.SUBSCRIPTION);
      if (!products[0]) return { kind: 'failed' };
      await mod.default.purchaseStoreProduct(products[0]);
      return { kind: 'purchased' };
    } catch (e) {
      const outcome = readError(e);
      if (outcome.kind === 'failed') logError('billing.purchase', e);
      return outcome;
    }
  },

  restore: async () => {
    const mod = getPurchases();
    if (!mod || configuredFor === null) return { kind: 'failed' };
    try {
      const info = await mod.default.restorePurchases();
      return Object.keys(info.entitlements.active).length > 0 ? { kind: 'restored' } : { kind: 'nothing' };
    } catch (e) {
      logError('billing.restore', e);
      return { kind: 'failed' };
    }
  },
};
