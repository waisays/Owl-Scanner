// billing.test.ts - The billing layer never pretends to sell: without the store module or
// a key it reports why; store errors map to cancelled / pending / failed; the web (Stripe)
// provider is not available yet. A purchase flow against a mocked RevenueCat SDK.
import { PRO_PLANS } from '../src/config/plans';

const trialOption = { freePhase: { billingPeriod: { unit: 'WEEK', value: 1, iso8601: 'P1W' } } };
const mockStore = [
  { identifier: `${PRO_PLANS.year.productId}:yearly`, priceString: '29,99 €', defaultOption: trialOption },
  { identifier: `${PRO_PLANS.month.productId}:monthly`, priceString: '4,99 €', defaultOption: { freePhase: null } },
  { identifier: PRO_PLANS.lifetime.productId, priceString: '59,99 €', defaultOption: null },
];

const mockSdk = {
  configure: jest.fn(),
  logIn: jest.fn(() => Promise.resolve({})),
  getProducts: jest.fn((ids: string[], category: string) =>
    Promise.resolve(
      mockStore.filter((p) => ids.includes(p.identifier.split(':')[0]) && p.identifier.includes(':') === (category === 'SUBSCRIPTION')),
    ),
  ),
  purchaseStoreProduct: jest.fn(() => Promise.resolve({})),
  restorePurchases: jest.fn(() => Promise.resolve({ activeSubscriptions: [] as string[], nonSubscriptionTransactions: [] as { productIdentifier: string }[] })),
};
let mockModule: unknown = null;
let mockKey: string | undefined;
jest.mock('../src/native/iap', () => ({ getPurchases: () => mockModule }));
jest.mock('../src/services/config', () => ({
  appConfig: {
    get revenueCatAndroidKey() {
      return mockKey;
    },
    get revenueCatIosKey() {
      return mockKey;
    },
  },
}));

import { readError, revenueCatProvider } from '../src/services/billing/revenueCat';
import { stripeProvider } from '../src/services/billing/stripe';

beforeEach(() => {
  mockModule = null;
  mockKey = undefined;
  jest.clearAllMocks();
});

it('says why it cannot sell', () => {
  expect(revenueCatProvider.unavailable()).toBe('notInBuild');
  mockModule = { default: mockSdk, PRODUCT_CATEGORY: { SUBSCRIPTION: 'SUBSCRIPTION', NON_SUBSCRIPTION: 'NON_SUBSCRIPTION' } };
  expect(revenueCatProvider.unavailable()).toBe('noKey');
  mockKey = 'goog_test';
  expect(revenueCatProvider.unavailable()).toBeNull();
  expect(stripeProvider.unavailable()).toBe('notSupported');
});

it('maps store errors', () => {
  expect(readError({ userCancelled: true })).toEqual({ kind: 'cancelled' });
  expect(readError({ code: '20' })).toEqual({ kind: 'pending' });
  expect(readError({ code: '2', message: 'store problem' })).toEqual({ kind: 'failed', message: 'store problem' });
  expect(readError(undefined)).toEqual({ kind: 'failed', message: undefined });
});

it('buys with the account id as store user id, switching accounts with logIn', async () => {
  mockModule = { default: mockSdk, PRODUCT_CATEGORY: { SUBSCRIPTION: 'SUBSCRIPTION', NON_SUBSCRIPTION: 'NON_SUBSCRIPTION' } };
  mockKey = 'goog_test';
  await revenueCatProvider.identify('user-1');
  expect(mockSdk.configure).toHaveBeenCalledWith({ apiKey: 'goog_test', appUserID: 'user-1' });
  expect(await revenueCatProvider.getOffers()).toEqual({
    year: { productId: 'owl_pro_yearly:yearly', priceString: '29,99 €', trialDays: 7 },
    month: { productId: 'owl_pro_monthly:monthly', priceString: '4,99 €', trialDays: null },
    lifetime: { productId: 'owl_pro_lifetime', priceString: '59,99 €', trialDays: null },
  });
  expect(await revenueCatProvider.purchase('lifetime')).toEqual({ kind: 'purchased' });
  expect(mockSdk.purchaseStoreProduct).toHaveBeenLastCalledWith(mockStore[2]);
  expect(await revenueCatProvider.purchase('year')).toEqual({ kind: 'purchased' });
  mockSdk.purchaseStoreProduct.mockImplementationOnce(() => Promise.reject({ userCancelled: true }));
  expect(await revenueCatProvider.purchase('year')).toEqual({ kind: 'cancelled' });
  expect(await revenueCatProvider.restore()).toEqual({ kind: 'nothing' });
  mockSdk.restorePurchases.mockResolvedValueOnce({ activeSubscriptions: ['owl_pro_yearly:yearly'], nonSubscriptionTransactions: [] });
  expect(await revenueCatProvider.restore()).toEqual({ kind: 'restored' });
  mockSdk.restorePurchases.mockResolvedValueOnce({ activeSubscriptions: [], nonSubscriptionTransactions: [{ productIdentifier: 'owl_pro_lifetime' }] });
  expect(await revenueCatProvider.restore()).toEqual({ kind: 'restored' });
  // A failed account switch must not sell to the previous account.
  mockSdk.logIn.mockRejectedValueOnce(new Error('offline'));
  await revenueCatProvider.identify('user-2');
  expect(await revenueCatProvider.purchase('month')).toEqual({ kind: 'failed' });
  await revenueCatProvider.identify('user-2');
  expect(mockSdk.logIn).toHaveBeenCalledWith('user-2');
  expect(mockSdk.configure).toHaveBeenCalledTimes(1);
});
