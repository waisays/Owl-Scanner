// links.ts - Opens our public web pages (privacy policy, terms, account deletion) in an
// in-app browser tab, and email addresses in the mail app. Shows a translated toast when
// nothing can open them instead of failing silently.
import { Linking } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import i18n from '../i18n';
import { showToast } from '../store/toastStore';
import { logError } from '../utils/errors';

export async function openWebPage(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch (e) {
    // No browser tab support (rare): hand the link to the system instead.
    try {
      await Linking.openURL(url);
    } catch (e2) {
      logError('links.web', e2 ?? e);
      showToast(i18n.t('about.openFailed'), 'error');
    }
  }
}

export async function openEmail(address: string): Promise<void> {
  try {
    await Linking.openURL(`mailto:${address}`);
  } catch (e) {
    logError('links.mail', e);
    showToast(i18n.t('about.openFailed'), 'error');
  }
}
