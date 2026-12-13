// authForms.ts - Checks for the account forms (email format, password rules and strength)
// and the translation of account errors into user messages. Pure functions: tested in
// __tests__/authForms.test.ts.
import i18n from '../i18n';
import { ApiError } from '../services/api';
import { LoginLockedError } from '../store/authStore';
import { userMessage } from './errors';

/** PocketBase's default minimum password length. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

/** Simple, permissive email check (the server validates again). */
export const isValidEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

export type Strength = 0 | 1 | 2 | 3;
export const STRENGTH_KEYS = ['weak', 'fair', 'good', 'strong'] as const;

/**
 * 0 weak .. 3 strong. Too short is always weak; then one point each for length >= 12,
 * mixed case + digits, and a symbol. A hint for the user, not a security guarantee.
 */
export function passwordStrength(password: string): Strength {
  if (password.length < PASSWORD_MIN) return 0;
  let score = 0;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  return Math.max(1, score) as Strength;
}

/** Field error key for a new password, or null when it is acceptable. */
export function passwordProblem(password: string): 'auth.errors.passwordShort' | 'auth.errors.passwordLong' | null {
  if (password.length < PASSWORD_MIN) return 'auth.errors.passwordShort';
  if (password.length > PASSWORD_MAX) return 'auth.errors.passwordLong';
  return null;
}

export type AuthAction = 'login' | 'register' | 'password' | 'delete' | 'other';

/** Translated message for an error from an account action. */
export function authErrorMessage(error: unknown, action: AuthAction): string {
  if (error instanceof LoginLockedError) {
    const seconds = Math.max(1, Math.ceil((error.until - Date.now()) / 1000));
    return i18n.t('auth.errors.locked', { seconds });
  }
  if (error instanceof ApiError && error.kind === 'badRequest') {
    const fields = error.fieldErrors;
    if (action === 'login') return i18n.t('auth.errors.wrongCredentials');
    if (action === 'delete') return i18n.t('auth.errors.wrongPassword');
    if (action === 'password' && fields.oldPassword) return i18n.t('auth.errors.wrongPassword');
    if (fields.email) {
      return i18n.t(fields.email.includes('unique') ? 'auth.errors.emailTaken' : 'auth.errors.emailInvalid');
    }
    if (fields.password) return i18n.t('auth.errors.passwordShort');
  }
  return userMessage(error);
}
