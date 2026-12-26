// revenueCat.ts - Google Play (and App Store) purchases (monthly, yearly, lifetime) through RevenueCat's free tier
// (react-native-purchases). The PocketBase user id is the RevenueCat app user id, so the
// RevenueCat webhook can write the user's `entitlements` row on the server.
// Missing native module (Expo Go, web) or missing key: unavailable() says which.
import { Platform } from 'react-native';
import type { PurchasesStoreProduct } from 'react-native-purchases';
import { PRO_PERIODS, PRO_PLANS, type ProPeriod } from '../../config/plans';
import { getPurchases, type PurchasesModule } from '../../native/iap';
import { logError } from '../../utils/errors';
import { appConfig } from '../config';
import type { BillingOffers, BillingProvider, PurchaseOutcome } from './types';

const apiKey = (): string | undefined =>
  Platform.OS === 'ios' ? appConfig.revenueCatIosKey : appConfig.revenueCatAndroidKey;

let configuredFor: string | null = null;
/** False while (or after) a failed switch to another account. */
let accountReady = false;

/** Configures the SDK once per account (logIn when the account changes). */
async function ensureConfigured(userId: string): Promise<void> {
  const Purchases = getPurchases()?.default;
  const key = apiKey();
  if (!Purchases || !key) return;
  if (configuredFor === userId) return;
  if (configuredFor === null) {
    Purchases.configure({ apiKey: key, appUserID: userId });
  } else {
    // Until the switch worked nothing may be sold: it would go to the previous account.
    accountReady = false;
    await Purchases.logIn(userId);
  }
  accountReady = true;
  configuredFor = userId;
}

/** RevenueCat errors carry userCancelled and a code; PAYMENT_PENDING has code '20'. */
export function readError(e: unknown): PurchaseOutcome {
  const err = (e ?? {}) as { userCancelled?: boolean | null; code?: string; message?: string };
  if (err.userCancelled) return { kind: 'cancelled' };
  if (err.code === '20') return { kind: 'pending' };
  return { kind: 'failed', message: err.message };
}

const DAYS = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 } as const;

/** Free trial of the option Google would sell to this user (already used trials are gone). */
export function trialDays(product: Pick<PurchasesStoreProduct, 'defaultOption'>): number | null {
  const period = product.defaultOption?.freePhase?.billingPeriod;
  const days = period && period.unit in DAYS ? DAYS[period.unit as keyof typeof DAYS] * period.value : 0;
  return days > 0 ? days : null;
}

/** Loads the given plans; Google ids can carry the base plan ("owl_pro_yearly:yearly"). */
async function loadProducts(
  mod: PurchasesModule,
  periods: readonly ProPeriod[],
): Promise<Partial<Record<ProPeriod, PurchasesStoreProduct>>> {
  const ids = (once: boolean) => periods.filter((p) => (p === 'lifetime') === once).map((p) => PRO_PLANS[p].productId);
  const load = (list: string[], category: PurchasesModule['PRODUCT_CATEGORY'][keyof PurchasesModule['PRODUCT_CATEGORY']]) =>
    list.length > 0 ? mod.default.getProducts(list, category) : Promise.resolve([]);
  const products = [
    ...(await load(ids(false), mod.PRODUCT_CATEGORY.SUBSCRIPTION)),
    ...(await load(ids(true), mod.PRODUCT_CATEGORY.NON_SUBSCRIPTION)),
  ];
  const found: Partial<Record<ProPeriod, PurchasesStoreProduct>> = {};
  for (const period of periods) {
    const id = PRO_PLANS[period].productId;
    const product = products.find((p) => p.identifier === id || p.identifier.startsWith(`${id}:`));
    if (product) found[period] = product;
  }
  return found;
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

  getOffers: async () => {
    const mod = getPurchases();
    if (!mod || !accountReady) return {};
    try {
      const products = await loadProducts(mod, PRO_PERIODS);
      const offers: BillingOffers = {};
      for (const period of PRO_PERIODS) {
        const product = products[period];
        if (product) {
          offers[period] = {
            productId: product.identifier,
            priceString: product.priceString,
            trialDays: period === 'lifetime' ? null : trialDays(product),
          };
        }
      }
      return offers;
    } catch (e) {
      logError('billing.offers', e);
      return {};
    }
  },

  purchase: async (period) => {
    const mod = getPurchases();
    if (!mod || !accountReady) return { kind: 'failed' };
    try {
      const product = (await loadProducts(mod, [period]))[period];
      if (!product) return { kind: 'failed' };
      await mod.default.purchaseStoreProduct(product);
      return { kind: 'purchased' };
    } catch (e) {
      const outcome = readError(e);
      if (outcome.kind === 'failed') logError('billing.purchase', e);
      return outcome;
    }
  },

  restore: async () => {
    const mod = getPurchases();
    if (!mod || !accountReady) return { kind: 'failed' };
    try {
      const info = await mod.default.restorePurchases();
      // Compare product ids, so this also works without an "entitlement" in RevenueCat.
      const ids = PRO_PERIODS.map((p) => PRO_PLANS[p].productId);
      const owned = [
        ...info.activeSubscriptions,
        ...info.nonSubscriptionTransactions.map((x) => x.productIdentifier),
      ];
      return owned.some((o) => ids.includes(o.split(':')[0])) ? { kind: 'restored' } : { kind: 'nothing' };
    } catch (e) {
      logError('billing.restore', e);
      return { kind: 'failed' };
    }
  },
};
