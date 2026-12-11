// i18n/index.ts - i18next setup for English, German and Urdu.
// The initial language is the saved choice, else the best match of the device locales.
// Urdu is right-to-left: React Native can only flip the layout direction at startup,
// so changing between LTR and RTL languages asks the user to restart the app.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager } from 'react-native';
import { getLocales } from 'expo-localization';

import en from './locales/en.json';
import de from './locales/de.json';
import ur from './locales/ur.json';

export const SUPPORTED_LANGUAGES = ['en', 'de', 'ur'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

const RTL_LANGUAGES: readonly Language[] = ['ur'];

export const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);

export const isRtlLanguage = (lang: Language): boolean => RTL_LANGUAGES.includes(lang);

/** Picks the first device locale we support, falling back to English. */
export function detectDeviceLanguage(): Language {
  try {
    for (const locale of getLocales()) {
      if (isLanguage(locale.languageCode)) return locale.languageCode;
    }
  } catch {
    // getLocales can fail on exotic setups; English is a safe default.
  }
  return 'en';
}

/**
 * Applies the layout direction for a language. Returns true when the native direction
 * differs from what is needed, meaning a restart is required for it to take effect.
 */
export function applyDirection(lang: Language): boolean {
  const rtl = isRtlLanguage(lang);
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
  return I18nManager.isRTL !== rtl;
}

export const resources = {
  en: { translation: en },
  de: { translation: de },
  ur: { translation: ur },
} as const;

let initialized = false;

/** Initializes i18next once with the given language. Safe to call repeatedly. */
export async function initI18n(lang: Language): Promise<void> {
  applyDirection(lang);
  if (initialized) {
    await i18n.changeLanguage(lang);
    return;
  }
  initialized = true;
  await i18n.use(initReactI18next).init({
    resources,
    lng: lang,
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES,
    interpolation: { escapeValue: false }, // React already escapes output
    returnNull: false,
  });
}

/** Switches language at runtime. Returns true if a restart is needed for RTL/LTR. */
export async function changeLanguage(lang: Language): Promise<boolean> {
  await i18n.changeLanguage(lang);
  return applyDirection(lang);
}

export default i18n;
