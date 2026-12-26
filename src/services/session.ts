// session.ts - Keeps the signed-in session (PocketBase token + a copy of the user record)
// on the device. Native: expo-secure-store (Android Keystore / iOS Keychain). Web preview:
// AsyncStorage, because SecureStore does not exist in the browser.
// The token is never logged. A broken or unreadable stored session counts as "signed out".
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { PlanId } from '../config/plans';
import { logError } from '../utils/errors';
import { isWeb } from '../utils/runtime';

/** The fields of the PocketBase `users` record the app uses. */
export type AuthUser = {
  id: string;
  email: string;
  name: string;
  language: string;
  verified: boolean;
  plan: PlanId;
  /** ISO date of the end of the paid period, or null. */
  planUntil: string | null;
};

/** Pro as stored in the account; an end date in the past counts as free (empty = no end). */
export function isPlanPro(user: Pick<AuthUser, 'plan' | 'planUntil'> | undefined | null, now = Date.now()): boolean {
  if (user?.plan !== 'pro') return false;
  const end = user.planUntil ? Date.parse(user.planUntil.replace(' ', 'T')) : NaN;
  return Number.isNaN(end) || end > now;
}

export type Session = { token: string; user: AuthUser };

// Two keys: SecureStore values should stay small (about 2 KB per value on some devices).
const TOKEN_KEY = 'owl.session.token';
const USER_KEY = 'owl.session.user';

async function getItem(key: string): Promise<string | null> {
  return isWeb ? AsyncStorage.getItem(key) : SecureStore.getItemAsync(key);
}
async function setItem(key: string, value: string): Promise<void> {
  if (isWeb) await AsyncStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}
async function removeItem(key: string): Promise<void> {
  if (isWeb) await AsyncStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}

/** Turns a raw PocketBase users record into AuthUser (unknown fields ignored). */
export function toAuthUser(record: unknown): AuthUser {
  const r = (record ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const planUntil = str(r.plan_until ?? r.planUntil);
  return {
    id: str(r.id),
    email: str(r.email),
    name: str(r.name),
    language: str(r.language),
    verified: r.verified === true,
    plan: r.plan === 'pro' ? 'pro' : 'free',
    planUntil: planUntil || null,
  };
}

export async function loadSession(): Promise<Session | null> {
  try {
    const [token, userJson] = await Promise.all([getItem(TOKEN_KEY), getItem(USER_KEY)]);
    if (!token || !userJson) return null;
    const user = toAuthUser(JSON.parse(userJson));
    return user.id ? { token, user } : null;
  } catch (e) {
    logError('session.load', e);
    return null;
  }
}

export async function saveSession(session: Session): Promise<void> {
  await setItem(TOKEN_KEY, session.token);
  await setItem(USER_KEY, JSON.stringify(session.user));
}

export async function clearSession(): Promise<void> {
  try {
    await Promise.all([removeItem(TOKEN_KEY), removeItem(USER_KEY)]);
  } catch (e) {
    logError('session.clear', e);
  }
}

/**
 * Expiry (ms since epoch) from the token's JWT payload, or null if it cannot be read.
 * Only used to decide when to refresh; the server always checks the token itself.
 */
export function tokenExpiry(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(globalThis.atob(padded)) as { exp?: unknown };
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}
