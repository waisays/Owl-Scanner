// billing.test.ts - The billing layer never pretends to sell: without the store module or
// a key it reports why; store errors map to cancelled / pending / failed; the web (Stripe)
// provider is not available yet. A purchase flow against a mocked RevenueCat SDK.
import { PRO_PRODUCT_ID } from '../src/config/plans';

const mockSdk = {
  configure: jest.fn(),
  logIn: jest.fn(() => Promise.resolve({})),
  getProducts: jest.fn(() => Promise.resolve([{ identifier: `${PRO_PRODUCT_ID}:monthly`, priceString: '4,99 €' }])),
  purchaseStoreProduct: jest.fn(() => Promise.resolve({})),
  restorePurchases: jest.fn(() => Promise.resolve({ entitlements: { active: {} } })),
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
  mockModule = { default: mockSdk, PRODUCT_CATEGORY: { SUBSCRIPTION: 'SUBSCRIPTION' } };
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
  mockModule = { default: mockSdk, PRODUCT_CATEGORY: { SUBSCRIPTION: 'SUBSCRIPTION' } };
  mockKey = 'goog_test';
  await revenueCatProvider.identify('user-1');
  expect(mockSdk.configure).toHaveBeenCalledWith({ apiKey: 'goog_test', appUserID: 'user-1' });
  expect(await revenueCatProvider.getOffer()).toEqual({ productId: `${PRO_PRODUCT_ID}:monthly`, priceString: '4,99 €' });
  expect(await revenueCatProvider.purchase()).toEqual({ kind: 'purchased' });
  mockSdk.purchaseStoreProduct.mockImplementationOnce(() => Promise.reject({ userCancelled: true }));
  expect(await revenueCatProvider.purchase()).toEqual({ kind: 'cancelled' });
  expect(await revenueCatProvider.restore()).toEqual({ kind: 'nothing' });
  await revenueCatProvider.identify('user-2');
  expect(mockSdk.logIn).toHaveBeenCalledWith('user-2');
  expect(mockSdk.configure).toHaveBeenCalledTimes(1);
});
