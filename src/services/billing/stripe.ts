// stripe.ts - Placeholder provider for a FUTURE web version of Owl Scanner (master plan:
// no Stripe inside the Android app). It sells nothing and says so: unavailable() always
// answers 'notSupported', so the paywall shows a clear message instead of a fake checkout.
import type { BillingProvider } from './types';

export const stripeProvider: BillingProvider = {
  id: 'stripe',
  unavailable: () => 'notSupported',
  identify: async () => undefined,
  getOffers: async () => ({}),
  purchase: async () => ({ kind: 'failed' }),
  restore: async () => ({ kind: 'failed' }),
};
