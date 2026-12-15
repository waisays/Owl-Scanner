// i18n/index.ts - i18next setup with all 11 languages of languages.ts (a jest test checks
// that every language there is registered here). The language is either the user's manual
// choice or "Automatic": the best match of the phone's ordered locale list, re-checked when
// the app returns to the foreground so a changed phone language is followed.
//
// Right-to-left (Arabic, Urdu): React Native fixes its NATIVE layout direction at start-up,
// which would need a restart. To switch instantly, the app root sets the Yoga `direction`
// style from the active language (see useLayoutDirection in App.tsx), which mirrors every
// layout at once. The native flag (I18nManager.forceRTL) is updated too, so system parts
// such as the navigation back gesture match after the next start.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager } from 'react-native';
import { getLocales } from 'expo-localization';

import en from './locales/en.json';
import de from './locales/de.json';
import ur from './locales/ur.json';
import id from './locales/id.json';
import ar from './locales/ar.json';
import hi from './locales/hi.json';
import zh from './locales/zh.json';
import ru from './locales/ru.json';
import pt from './locales/pt.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import { ENDONYMS, matchLocales, RTL_CODES, type LanguageCode } from './languages';

export const resources = {
  en: { translation: en },
  de: { translation: de },
  ur: { translation: ur },
  es: { translation: es },
  fr: { translation: fr },
  pt: { translation: pt },
  ru: { translation: ru },
  zh: { translation: zh },
  hi: { translation: hi },
  ar: { translation: ar },
  id: { translation: id },
} as const;

export type Language = keyof typeof resources & LanguageCode;

/** Languages the user can pick (those with a translation file). */
export const SUPPORTED_LANGUAGES = Object.keys(resources) as Language[];

export const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);

export const isRtlLanguage = (lang: string): boolean => (RTL_CODES as readonly string[]).includes(lang);

/** The language's own name, e.g. "Deutsch". */
export const languageName = (lang: Language): string => ENDONYMS[lang];

/** Best supported match of the phone's ordered locale list, English as fallback. */
export function detectDeviceLanguage(): Language {
  try {
    return matchLocales(getLocales(), SUPPORTED_LANGUAGES, 'en');
  } catch {
    // getLocales can fail on exotic setups; English is a safe default.
    return 'en';
  }
}

/** The language the app should show for a saved setting (null = Automatic). */
export const resolveLanguage = (saved: Language | null): Language => saved ?? detectDeviceLanguage();

/** Current UI language (falls back to English before init). */
export const currentLanguage = (): Language => (isLanguage(i18n.language) ? i18n.language : 'en');

/** Remembers the native direction for the next start (see the header comment). */
function persistNativeDirection(lang: Language): void {
  const rtl = isRtlLanguage(lang);
  try {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
  } catch {
    // Not available on every platform (web); the root `direction` style still applies.
  }
}

let initialized = false;

/** Initializes i18next once with the given language. Safe to call repeatedly. */
export async function initI18n(lang: Language): Promise<void> {
  persistNativeDirection(lang);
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

/** Switches the language at runtime; the UI (and its direction) updates instantly. */
export async function changeLanguage(lang: Language): Promise<void> {
  if (i18n.language === lang) return;
  await i18n.changeLanguage(lang);
  persistNativeDirection(lang);
}

export default i18n;
