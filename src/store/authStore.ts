// authStore.ts - The signed-in account (mandatory: the app's main screens need a session).
//   init()      reads the stored session. If there is one, the user is signed in AT ONCE
//               (works offline after the first login); the token is refreshed in the
//               background. Network trouble keeps the session (offline = true); only a
//               rejected token (401/403/404) signs out. Local documents are never touched.
//   login()     with a small client-side lock after repeated wrong passwords
//               (the server has its own rate limits too).
// Tokens and passwords never reach logs or toasts.
import { create } from 'zustand';
import { ApiError } from '../services/api';
import * as auth from '../services/auth';
import { clearSession, loadSession, saveSession, tokenExpiry, type AuthUser, type Session } from '../services/session';
import { logError } from '../utils/errors';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn';
/** Why the user landed on the login screen (shown there as a hint). */
export type AuthNotice = 'sessionExpired' | 'accountDeleted' | null;

/** Wrong-password attempts allowed before the login button is locked for a while. */
export const LOGIN_FREE_ATTEMPTS = 5;
const LOCK_BASE_MS = 30_000;
const LOCK_MAX_MS = 5 * 60_000;
/** Refresh the token when it expires within this window, or this long after the last refresh. */
const REFRESH_BEFORE_EXPIRY_MS = 2 * 24 * 3600_000;
const REFRESH_EVERY_MS = 6 * 3600_000;

/** Lock length after `failures` wrong attempts: 0 until the limit, then 30 s doubling to 5 min. */
export function loginLockMs(failures: number): number {
  if (failures < LOGIN_FREE_ATTEMPTS) return 0;
  return Math.min(LOCK_MAX_MS, LOCK_BASE_MS * 2 ** (failures - LOGIN_FREE_ATTEMPTS));
}

/** True when the stored token should be renewed now. */
export function shouldRefresh(token: string, lastRefreshAt: number, now: number): boolean {
  const exp = tokenExpiry(token);
  if (exp !== null && exp - now < REFRESH_BEFORE_EXPIRY_MS) return true;
  return now - lastRefreshAt >= REFRESH_EVERY_MS;
}

/** Errors that mean "this session is no longer valid" (not "server unreachable"). */
const isRejectedSession = (e: unknown): boolean =>
  e instanceof ApiError && (e.kind === 'auth' || e.kind === 'forbidden' || e.kind === 'notFound');

/** What the app may show: nothing is reachable without a confirmed account. */
export type GateView = 'loading' | 'auth' | 'verifyEmail' | 'app';

export function gateView(status: AuthStatus, session: Session | null): GateView {
  if (status === 'loading') return 'loading';
  if (status === 'signedOut' || !session) return 'auth';
  return session.user.verified ? 'app' : 'verifyEmail';
}

/** Thrown by login() while the wrong-password lock is active. */
export class LoginLockedError extends Error {
  readonly until: number;
  constructor(until: number) {
    super('login locked');
    this.name = 'LoginLockedError';
    this.until = until;
  }
}

type AuthState = {
  status: AuthStatus;
  session: Session | null;
  /** Last contact with the server failed for network reasons. */
  offline: boolean;
  notice: AuthNotice;
  failedLogins: number;
  /** ms timestamp until which login is locked (0 = not locked). */
  lockedUntil: number;
  lastRefreshAt: number;

  init: () => Promise<void>;
  /** Renews the token if due (or `force`). Never throws. */
  refresh: (force?: boolean) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: auth.RegisterInput) => Promise<void>;
  /** Replaces the session (after change password, profile update ...) and stores it. */
  setSession: (session: Session) => Promise<void>;
  setUser: (user: AuthUser) => Promise<void>;
  logout: (notice?: AuthNotice) => Promise<void>;
  clearNotice: () => void;
};

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'loading',
  session: null,
  offline: false,
  notice: null,
  failedLogins: 0,
  lockedUntil: 0,
  lastRefreshAt: 0,

  init: async () => {
    const stored = await loadSession();
    if (!stored) {
      set({ status: 'signedOut', session: null });
      return;
    }
    set({ status: 'signedIn', session: stored, lastRefreshAt: 0 });
    // Background: do not hold the start-up on the network.
    void get().refresh(true);
  },

  refresh: async (force = false) => {
    const { session, lastRefreshAt } = get();
    if (!session) return;
    if (!force && !shouldRefresh(session.token, lastRefreshAt, Date.now())) return;
    try {
      const next = await auth.refreshSession(session.token);
      // The user may have logged out while the request was running.
      if (get().session?.user.id !== session.user.id) return;
      await saveSession(next);
      set({ session: next, offline: false, lastRefreshAt: Date.now() });
    } catch (e) {
      if (isRejectedSession(e)) {
        await get().logout('sessionExpired');
      } else {
        // Offline or server trouble: keep working with the stored session.
        logError('auth.refresh', e instanceof ApiError ? e.kind : e);
        set({ offline: true });
      }
    }
  },

  login: async (email, password) => {
    const { lockedUntil, failedLogins } = get();
    if (lockedUntil > Date.now()) throw new LoginLockedError(lockedUntil);
    try {
      const session = await auth.loginWithPassword(email, password);
      await saveSession(session);
      set({
        status: 'signedIn',
        session,
        offline: false,
        notice: null,
        failedLogins: 0,
        lockedUntil: 0,
        lastRefreshAt: Date.now(),
      });
    } catch (e) {
      // Only wrong credentials count towards the lock, not a missing connection.
      if (e instanceof ApiError && e.kind === 'badRequest') {
        const failures = failedLogins + 1;
        const lock = loginLockMs(failures);
        set({ failedLogins: failures, lockedUntil: lock ? Date.now() + lock : 0 });
      }
      throw e;
    }
  },

  register: async (input) => {
    const session = await auth.register(input);
    await saveSession(session);
    set({ status: 'signedIn', session, offline: false, notice: null, lastRefreshAt: Date.now() });
  },

  setSession: async (session) => {
    await saveSession(session);
    set({ session, offline: false, lastRefreshAt: Date.now() });
  },

  setUser: async (user) => {
    const session = get().session;
    if (!session) return;
    await get().setSession({ ...session, user });
  },

  logout: async (notice = null) => {
    await clearSession();
    set({ status: 'signedOut', session: null, offline: false, notice, lastRefreshAt: 0 });
  },

  clearNotice: () => set({ notice: null }),
}));
