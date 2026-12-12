// biometrics.ts - Fingerprint / face / device PIN checks with expo-local-authentication
// (works in Expo Go and in our builds). Used by the app lock and the Vault.
// The phone's own screen lock (PIN, pattern, password) is accepted as a fallback, so a
// user without enrolled fingerprints can still unlock.
import * as LocalAuthentication from 'expo-local-authentication';
import i18n from '../i18n';
import { logError } from '../utils/errors';
import { isWeb } from '../utils/runtime';

/** true when the phone has a screen lock or biometrics we can ask for. */
export async function canAuthenticate(): Promise<boolean> {
  if (isWeb) return false;
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    return level !== LocalAuthentication.SecurityLevel.NONE;
  } catch (e) {
    logError('biometrics.level', e);
    return false;
  }
}

/** Shows the system prompt. Resolves true only when the user was recognised. */
export async function authenticate(reason: string): Promise<boolean> {
  if (isWeb) return false;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: reason,
      cancelLabel: i18n.t('common.cancel'),
      disableDeviceFallback: false,
    });
    return result.success;
  } catch (e) {
    logError('biometrics.authenticate', e);
    return false;
  }
}
