// auth.test.ts - Session handling against a mocked PocketBase: login stores the session in
// secure storage, start-up works offline with a stored session, a rejected token signs out
// (local data untouched), the wrong-password lock, change password and delete account.
import { setApiBaseUrl } from '../src/services/api';
import * as auth from '../src/services/auth';
import { loadSession, tokenExpiry } from '../src/services/session';
import { LoginLockedError, loginLockMs, shouldRefresh, useAuthStore } from '../src/store/authStore';

const mockSecure = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: (k: string) => Promise.resolve(mockSecure.get(k) ?? null),
  setItemAsync: (k: string, v: string) => Promise.resolve(void mockSecure.set(k, v)),
  deleteItemAsync: (k: string) => Promise.resolve(void mockSecure.delete(k)),
}));

const USER = { id: 'u1', email: 'owl@example.com', name: 'Owl', language: 'en', verified: true, plan: 'free' };
const PASSWORD = 'correct-Horse-9';

/** JWT-shaped token with the given expiry (seconds). Signature is irrelevant for the app. */
const jwt = (exp: number) => `h.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.s`;
const TOKEN = jwt(Math.floor(Date.now() / 1000) + 7 * 86400);

type Handler = (init: RequestInit, url: string) => [number, unknown?];
let routes: Record<string, Handler> = {};
const calls: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  mockSecure.clear();
  calls.length = 0;
  routes = {};
  setApiBaseUrl('https://pb.test');
  global.fetch = jest.fn((url: string, init: RequestInit) => {
    calls.push({ url, init });
    const key = `${init.method ?? 'GET'} ${url.replace('https://pb.test', '')}`;
    const handler = routes[key];
    if (!handler) return Promise.reject(new TypeError('Network request failed'));
    const [status, body] = handler(init, url);
    return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  useAuthStore.setState({ status: 'loading', session: null, offline: false, notice: null, failedLogins: 0, lockedUntil: 0, lastRefreshAt: 0 });
});

const bodyOf = (init: RequestInit) => JSON.parse(String(init.body)) as Record<string, unknown>;
const passwordLogin: Handler = (init) =>
  bodyOf(init).password === PASSWORD ? [200, { token: TOKEN, record: USER }] : [400, { message: 'Failed to authenticate.', data: {} }];

describe('helpers', () => {
  it('reads the token expiry and decides when to refresh', () => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    expect(tokenExpiry(jwt(exp))).toBe(exp * 1000);
    expect(tokenExpiry('garbage')).toBeNull();
    const now = Date.now();
    expect(shouldRefresh(jwt(exp), now, now)).toBe(true); // expires within 2 days
    expect(shouldRefresh(TOKEN, now, now)).toBe(false);
    expect(shouldRefresh(TOKEN, now - 7 * 3600_000, now)).toBe(true); // 6 h since last refresh
  });

  it('locks login after 5 wrong attempts, growing to 5 minutes', () => {
    expect(loginLockMs(4)).toBe(0);
    expect(loginLockMs(5)).toBe(30_000);
    expect(loginLockMs(6)).toBe(60_000);
    expect(loginLockMs(20)).toBe(300_000);
  });
});

describe('auth store', () => {
  it('logs in, stores the session securely and never logs the password', async () => {
    routes['POST /api/collections/users/auth-with-password'] = passwordLogin;
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await useAuthStore.getState().login(' owl@example.com ', PASSWORD);
    expect(bodyOf(calls[0].init).identity).toBe('owl@example.com');
    expect(useAuthStore.getState().status).toBe('signedIn');
    expect((await loadSession())?.user.email).toBe('owl@example.com');
    expect(JSON.stringify(warn.mock.calls)).not.toContain(PASSWORD);
    warn.mockRestore();
  });

  it('locks after repeated wrong passwords, but not for network errors', async () => {
    routes['POST /api/collections/users/auth-with-password'] = passwordLogin;
    for (let i = 0; i < 5; i++) {
      await expect(useAuthStore.getState().login('owl@example.com', 'wrong')).rejects.toMatchObject({ kind: 'badRequest' });
    }
    await expect(useAuthStore.getState().login('owl@example.com', PASSWORD)).rejects.toBeInstanceOf(LoginLockedError);

    useAuthStore.setState({ failedLogins: 0, lockedUntil: 0 });
    routes = {}; // server unreachable
    for (let i = 0; i < 6; i++) {
      await expect(useAuthStore.getState().login('owl@example.com', 'x')).rejects.toMatchObject({ kind: 'offline' });
    }
    expect(useAuthStore.getState().lockedUntil).toBe(0);
  });

  it('starts signed in from the stored session while offline', async () => {
    mockSecure.set('owl.session.token', TOKEN);
    mockSecure.set('owl.session.user', JSON.stringify(USER));
    await useAuthStore.getState().init();
    expect(useAuthStore.getState().status).toBe('signedIn');
    await new Promise((r) => setTimeout(r, 10)); // background refresh fails: no route
    expect(useAuthStore.getState().status).toBe('signedIn');
    expect(useAuthStore.getState().offline).toBe(true);
  });

  it('signs out with a notice when the server rejects the token', async () => {
    mockSecure.set('owl.session.token', TOKEN);
    mockSecure.set('owl.session.user', JSON.stringify(USER));
    routes['POST /api/collections/users/auth-refresh'] = () => [401, { message: 'x' }];
    await useAuthStore.getState().init();
    await new Promise((r) => setTimeout(r, 10));
    const state = useAuthStore.getState();
    expect(state.status).toBe('signedOut');
    expect(state.notice).toBe('sessionExpired');
    expect(mockSecure.size).toBe(0);
  });

  it('starts signed out without a stored session', async () => {
    await useAuthStore.getState().init();
    expect(useAuthStore.getState().status).toBe('signedOut');
  });
});

describe('auth service', () => {
  const session = { token: TOKEN, user: { ...USER, plan: 'free' as const, planUntil: null } };

  it('register creates the user, sends the verification mail and logs in', async () => {
    routes['POST /api/collections/users/records'] = (init) => {
      const b = bodyOf(init);
      expect(b.passwordConfirm).toBe(b.password);
      return [200, { ...USER, verified: false }];
    };
    routes['POST /api/collections/users/request-verification'] = () => [204];
    routes['POST /api/collections/users/auth-with-password'] = passwordLogin;
    const result = await auth.register({ email: 'owl@example.com', password: PASSWORD, name: 'Owl', language: 'de' });
    expect(result.user.id).toBe('u1');
    expect(calls.map((c) => c.url.replace('https://pb.test', ''))).toEqual([
      '/api/collections/users/records',
      '/api/collections/users/request-verification',
      '/api/collections/users/auth-with-password',
    ]);
  });

  it('change password logs in again with the new password', async () => {
    const NEW = 'new-Password-77';
    routes['PATCH /api/collections/users/records/u1'] = (init) => {
      expect(bodyOf(init)).toEqual({ oldPassword: PASSWORD, password: NEW, passwordConfirm: NEW });
      return [200, USER];
    };
    routes['POST /api/collections/users/auth-with-password'] = (init) =>
      bodyOf(init).password === NEW ? [200, { token: 'new-token', record: USER }] : [400, {}];
    const next = await auth.changePassword(session, PASSWORD, NEW);
    expect(next.token).toBe('new-token');
  });

  it('delete account checks the password first and then deletes', async () => {
    let deleted = false;
    routes['POST /api/collections/users/auth-with-password'] = passwordLogin;
    routes['DELETE /api/collections/users/records/u1'] = (init) => {
      expect((init.headers as Record<string, string>).Authorization).toBe(TOKEN);
      deleted = true;
      return [204];
    };
    await expect(auth.deleteAccount(session, 'wrong')).rejects.toMatchObject({ kind: 'badRequest' });
    expect(deleted).toBe(false);
    await auth.deleteAccount(session, PASSWORD);
    expect(deleted).toBe(true);
  });

  it('fetchUsage returns null when the server hook is missing', async () => {
    routes['GET /api/owl/usage'] = () => [404, { message: 'x' }];
    await expect(auth.fetchUsage(TOKEN)).resolves.toBeNull();
    routes['GET /api/owl/usage'] = () => [200, { count: 3, limit: 20, remaining: 17, pro: false }];
    await expect(auth.fetchUsage(TOKEN)).resolves.toEqual({ count: 3, limit: 20, remaining: 17, pro: false });
  });
});
