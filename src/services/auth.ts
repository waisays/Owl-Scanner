// auth.ts - Account calls against the PocketBase `users` collection (v0.23+ REST API):
// log in, register, refresh, verification and password-reset emails, profile update,
// change password, delete account, and the server's daily task counter.
// All functions throw ApiError only (see api.ts). No password or token is ever logged.
import { ApiError, apiRequest } from './api';
import { toAuthUser, type AuthUser, type Session } from './session';

const USERS = '/api/collections/users';

type AuthResponse = { token: string; record: unknown };

const toSession = (res: AuthResponse): Session => ({ token: res.token, user: toAuthUser(res.record) });

/** Email + password login. Wrong credentials come back as ApiError kind 'badRequest' (400). */
export async function loginWithPassword(email: string, password: string): Promise<Session> {
  const res = await apiRequest<AuthResponse>(`${USERS}/auth-with-password`, {
    method: 'POST',
    body: { identity: email.trim(), password },
  });
  return toSession(res);
}

export type RegisterInput = { email: string; password: string; name: string; language: string };

/** Creates the account, asks the server to send the verification email, then logs in. */
export async function register(input: RegisterInput): Promise<Session> {
  const email = input.email.trim();
  await apiRequest<unknown>(`${USERS}/records`, {
    method: 'POST',
    body: {
      email,
      password: input.password,
      passwordConfirm: input.password,
      name: input.name.trim(),
      language: input.language,
      emailVisibility: false,
    },
  });
  // The account exists now. A failed verification email must not block the sign-up:
  // the verify screen has a "send again" button.
  await requestVerification(email).catch(() => undefined);
  return loginWithPassword(email, input.password);
}

/** New token + fresh user record (plan, verified ...). 401 = session no longer valid. */
export async function refreshSession(token: string): Promise<Session> {
  const res = await apiRequest<AuthResponse>(`${USERS}/auth-refresh`, { method: 'POST', token });
  return toSession(res);
}

export async function requestVerification(email: string): Promise<void> {
  await apiRequest<unknown>(`${USERS}/request-verification`, { method: 'POST', body: { email: email.trim() } });
}

/** PocketBase answers 204 even for unknown emails, so this never reveals who has an account. */
export async function requestPasswordReset(email: string): Promise<void> {
  await apiRequest<unknown>(`${USERS}/request-password-reset`, { method: 'POST', body: { email: email.trim() } });
}

export async function updateProfile(
  session: Session,
  changes: Partial<Pick<AuthUser, 'name' | 'language'>>,
): Promise<AuthUser> {
  const record = await apiRequest<unknown>(`${USERS}/records/${session.user.id}`, {
    method: 'PATCH',
    token: session.token,
    body: changes,
  });
  return toAuthUser(record);
}

/**
 * Changes the password. PocketBase ends every session of the account when the password
 * changes, so this logs in again with the new password and returns the new session.
 * A wrong old password comes back as ApiError 'badRequest' with fieldErrors.oldPassword.
 */
export async function changePassword(session: Session, oldPassword: string, newPassword: string): Promise<Session> {
  await apiRequest<unknown>(`${USERS}/records/${session.user.id}`, {
    method: 'PATCH',
    token: session.token,
    body: { oldPassword, password: newPassword, passwordConfirm: newPassword },
  });
  return loginWithPassword(session.user.email, newPassword);
}

/**
 * Deletes the account on the server. The password is checked first by logging in with it
 * (a fresh token also avoids failing on an old one). The server deletes the user's
 * documents, usage and entitlements by cascade (backend/schema.md).
 * Wrong password: ApiError 'badRequest'.
 */
export async function deleteAccount(session: Session, password: string): Promise<void> {
  const fresh = await loginWithPassword(session.user.email, password);
  await apiRequest<unknown>(`${USERS}/records/${fresh.user.id}`, { method: 'DELETE', token: fresh.token });
}

export type Usage = {
  count: number;
  /** null for Pro (unlimited). */
  limit: number | null;
  remaining: number | null;
  pro: boolean;
};

/**
 * Today's task counter from the server hook (GET /api/owl/usage). Returns null when the
 * hook is not installed yet (404), so the app can fall back to its local counter.
 */
export async function fetchUsage(token: string): Promise<Usage | null> {
  try {
    const res = await apiRequest<Partial<Usage>>('/api/owl/usage', { token });
    return {
      count: typeof res.count === 'number' ? res.count : 0,
      limit: typeof res.limit === 'number' ? res.limit : null,
      remaining: typeof res.remaining === 'number' ? res.remaining : null,
      pro: res.pro === true,
    };
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'notFound') return null;
    throw e;
  }
}
