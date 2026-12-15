// accountDeletion.test.ts - The account gate (nothing but account screens without a
// confirmed account) and "delete account" against a mocked PocketBase: server first, local
// data only after the server confirmed, the session always ends afterwards, and a wrong
// password or a missing connection changes nothing.
import { ApiError, setApiBaseUrl } from '../src/services/api';
import { deleteAccountEverywhere } from '../src/services/accountDeletion';
import type { Session } from '../src/services/session';
import { gateView, useAuthStore } from '../src/store/authStore';
import { useCodeHistoryStore } from '../src/store/codeHistoryStore';

const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: (k: string) => Promise.resolve(mockSecure.get(k) ?? null),
  setItemAsync: (k: string, v: string) => Promise.resolve(void mockSecure.set(k, v)),
  deleteItemAsync: (k: string) => Promise.resolve(void mockSecure.delete(k)),
}));

// The local library (SQLite + files) is replaced by a recorder.
const mockOrder: string[] = [];
const mockWipe = jest.fn(async () => {
  mockOrder.push('wipeLibrary');
});
jest.mock('../src/db/documents', () => ({ wipeLibrary: () => mockWipe() }));
jest.mock('../src/db/sync', () => ({}));
jest.mock('../src/store/libraryStore', () => ({
  useLibraryStore: { getState: () => ({ refresh: async () => undefined }) },
}));

const USER = { id: 'u1', email: 'owl@example.com', name: 'Owl', language: 'en', verified: true, plan: 'free' as const, planUntil: null };
const PASSWORD = 'correct-Horse-9';
const jwt = (exp: number) => `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`;
const TOKEN = jwt(Math.floor(Date.now() / 1000) + 7 * 86400);
const SESSION: Session = { token: TOKEN, user: USER };

type Handler = (init: RequestInit) => [number, unknown?];
let routes: Record<string, Handler> = {};

beforeEach(() => {
  mockSecure.clear();
  mockOrder.length = 0;
  mockWipe.mockClear();
  routes = {};
  setApiBaseUrl('https://pb.test');
  global.fetch = jest.fn((url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('https://pb.test', '')}`;
    const handler = routes[key];
    if (!handler) return Promise.reject(new TypeError('Network request failed'));
    mockOrder.push(key);
    const [status, body] = handler(init);
    return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  useAuthStore.setState({ status: 'signedIn', session: SESSION, notice: null });
  useCodeHistoryStore.setState({ entries: [{ id: 1, data: 'https://example.com', format: 'qr', at: '2026-12-15' }] });
});

const login: Handler = (init) =>
  JSON.parse(String(init.body)).password === PASSWORD
    ? [200, { token: TOKEN, record: USER }]
    : [400, { message: 'Failed to authenticate.', data: {} }];

describe('account gate', () => {
  it('shows only account screens until the email is confirmed', () => {
    expect(gateView('loading', null)).toBe('loading');
    expect(gateView('signedOut', null)).toBe('auth');
    expect(gateView('signedIn', null)).toBe('auth');
    expect(gateView('signedIn', { token: TOKEN, user: { ...USER, verified: false } })).toBe('verifyEmail');
    expect(gateView('signedIn', SESSION)).toBe('app');
  });
});

describe('delete account', () => {
  it('deletes on the server first, then everything local, then ends the session', async () => {
    routes['POST /api/collections/users/auth-with-password'] = login;
    routes['DELETE /api/collections/users/records/u1'] = () => [204];

    const result = await deleteAccountEverywhere(SESSION, PASSWORD);

    expect(result).toEqual({ ok: true, localWipe: 'done' });
    expect(mockOrder).toEqual([
      'POST /api/collections/users/auth-with-password',
      'DELETE /api/collections/users/records/u1',
      'wipeLibrary',
    ]);
    expect(useCodeHistoryStore.getState().entries).toEqual([]);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', session: null, notice: 'accountDeleted' });
    expect(gateView(useAuthStore.getState().status, useAuthStore.getState().session)).toBe('auth');
  });

  it('changes nothing when the password is wrong', async () => {
    routes['POST /api/collections/users/auth-with-password'] = login;
    routes['DELETE /api/collections/users/records/u1'] = () => [204];

    const result = await deleteAccountEverywhere(SESSION, 'wrong-password');

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error instanceof ApiError && result.error.kind).toBe('badRequest');
    expect(mockOrder).toEqual(['POST /api/collections/users/auth-with-password']);
    expect(mockWipe).not.toHaveBeenCalled();
    expect(useCodeHistoryStore.getState().entries).toHaveLength(1);
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', session: SESSION });
  });

  it('changes nothing when the server is unreachable', async () => {
    const result = await deleteAccountEverywhere(SESSION, PASSWORD);
    expect(!result.ok && result.error instanceof ApiError && result.error.kind).toBe('offline');
    expect(mockWipe).not.toHaveBeenCalled();
    expect(useAuthStore.getState().status).toBe('signedIn');
  });

  it('keeps local data when the server refuses the deletion', async () => {
    routes['POST /api/collections/users/auth-with-password'] = login;
    routes['DELETE /api/collections/users/records/u1'] = () => [500, { message: 'oops' }];
    const result = await deleteAccountEverywhere(SESSION, PASSWORD);
    expect(result.ok).toBe(false);
    expect(mockWipe).not.toHaveBeenCalled();
  });

  it('still ends the session when removing local files fails, and reports it', async () => {
    routes['POST /api/collections/users/auth-with-password'] = login;
    routes['DELETE /api/collections/users/records/u1'] = () => [204];
    mockWipe.mockImplementationOnce(async () => {
      throw new Error('disk busy');
    });
    const result = await deleteAccountEverywhere(SESSION, PASSWORD);
    expect(result).toEqual({ ok: true, localWipe: 'failed' });
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedOut', notice: 'accountDeleted' });
  });
});
