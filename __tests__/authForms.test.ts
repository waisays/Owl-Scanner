// authForms.test.ts - Form checks and account error messages (translated, never generic
// when a specific reason is known).
import i18n, { initI18n } from '../src/i18n';
import { ApiError } from '../src/services/api';
import { LoginLockedError } from '../src/store/authStore';
import { authErrorMessage, isValidEmail, passwordProblem, passwordStrength } from '../src/utils/authForms';

beforeAll(async () => {
  await initI18n('en');
});

describe('form checks', () => {
  it('validates emails', () => {
    expect(isValidEmail(' owl@example.com ')).toBe(true);
    expect(isValidEmail('owl@example')).toBe(false);
    expect(isValidEmail('owl example@x.de')).toBe(false);
  });

  it('rates passwords', () => {
    expect(passwordStrength('short')).toBe(0);
    expect(passwordStrength('abcdefgh')).toBe(1);
    expect(passwordStrength('Abcdefg1')).toBe(1);
    expect(passwordStrength('Abcdefgh1234')).toBe(2);
    expect(passwordStrength('Abcdefgh1234!')).toBe(3);
    expect(passwordProblem('1234567')).toBe('auth.errors.passwordShort');
    expect(passwordProblem('x'.repeat(73))).toBe('auth.errors.passwordLong');
    expect(passwordProblem('12345678')).toBeNull();
  });
});

describe('authErrorMessage', () => {
  it('names the reason', () => {
    expect(authErrorMessage(new ApiError('badRequest', 400), 'login')).toBe(i18n.t('auth.errors.wrongCredentials'));
    expect(authErrorMessage(new ApiError('badRequest', 400, { email: 'validation_not_unique' }), 'register')).toBe(
      i18n.t('auth.errors.emailTaken'),
    );
    expect(authErrorMessage(new ApiError('badRequest', 400, { oldPassword: 'x' }), 'password')).toBe(
      i18n.t('auth.errors.wrongPassword'),
    );
    expect(authErrorMessage(new ApiError('offline'), 'login')).toBe(i18n.t('errors.api.offline'));
    expect(authErrorMessage(new LoginLockedError(Date.now() + 30_000), 'login')).toMatch(/30 s/);
  });
});
