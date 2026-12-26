// index.ts - Picks the billing provider for this platform. Android/iOS: store billing via
// RevenueCat. Web: the (future) Stripe provider, which currently sells nothing.
import { Platform } from 'react-native';
import { revenueCatProvider } from './revenueCat';
import { stripeProvider } from './stripe';
import type { BillingProvider } from './types';

export const billing: BillingProvider = Platform.OS === 'web' ? stripeProvider : revenueCatProvider;

export type { BillingOffer, BillingOffers, BillingProvider, BillingUnavailable, PurchaseOutcome, RestoreOutcome } from './types';
