// types.ts - The billing layer's contract. Screens only talk to a BillingProvider, so the
// store behind it (Google Play through RevenueCat today, a web checkout later) can change
// without touching the paywall. Pro itself is decided on the SERVER (entitlements written
// by the purchase webhook), never by this layer: after a purchase the app re-reads its plan.

import type { ProPeriod } from '../../config/plans';

/** Why buying is not possible right now (each has a translated message). */
export type BillingUnavailable =
  | 'notInBuild' // Expo Go / web preview: the store module is not in this app build
  | 'noKey' // the build has no store key (EXPO_PUBLIC_REVENUECAT_*_KEY)
  | 'notSupported'; // this platform has no store connected

export type BillingOffer = {
  productId: string;
  /** Price as the store formats it for the user's country, e.g. "4,99 €". */
  priceString: string;
  /** Length of the free trial the store offers THIS user, or null (none, or already used). */
  trialDays: number | null;
};

/** What the store sells right now; a plan the store does not know is missing. */
export type BillingOffers = Partial<Record<ProPeriod, BillingOffer>>;

export type PurchaseOutcome =
  | { kind: 'purchased' }
  | { kind: 'cancelled' }
  /** Payment is pending (e.g. cash payment); Pro starts when the store confirms it. */
  | { kind: 'pending' }
  | { kind: 'failed'; message?: string };

export type RestoreOutcome = { kind: 'restored' } | { kind: 'nothing' } | { kind: 'failed' };

export interface BillingProvider {
  readonly id: 'revenuecat' | 'stripe';
  /** null = ready to sell; otherwise the reason it cannot. */
  unavailable(): BillingUnavailable | null;
  /** Links purchases to the signed-in account (its id is the store's app user id). */
  identify(userId: string): Promise<void>;
  /** Empty when the store cannot be reached. */
  getOffers(): Promise<BillingOffers>;
  purchase(period: ProPeriod): Promise<PurchaseOutcome>;
  restore(): Promise<RestoreOutcome>;
}
