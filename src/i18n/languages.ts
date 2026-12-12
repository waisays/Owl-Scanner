// languages.ts - The app's languages and device-locale matching. Pure functions only
// (no React Native imports), so they are unit-tested in __tests__/languages.test.ts.
//   ALL_LANGUAGES   the 11 languages of the plan; a language becomes selectable once its
//                   JSON file is registered in i18n/index.ts
//   matchLocales    best supported language for the phone's ordered locale list

export const ALL_LANGUAGES = ['en', 'de', 'ur', 'es', 'fr', 'pt', 'ru', 'zh', 'hi', 'ar', 'id'] as const;
export type LanguageCode = (typeof ALL_LANGUAGES)[number];

/** Right-to-left scripts (Arabic script). */
export const RTL_CODES: readonly LanguageCode[] = ['ar', 'ur'];

/**
 * Each language's own name (endonym). Shown as-is in every app language, the usual
 * convention, so people find their language even when the UI is in one they cannot read.
 */
export const ENDONYMS: Record<LanguageCode, string> = {
  en: 'English',
  de: 'Deutsch',
  ur: 'اردو',
  es: 'Español',
  fr: 'Français',
  pt: 'Português',
  ru: 'Русский',
  zh: '简体中文',
  hi: 'हिन्दी',
  ar: 'العربية',
  id: 'Bahasa Indonesia',
};

/** A device locale as reported by expo-localization (only the fields we need). */
export type DeviceLocale = {
  languageTag: string;
  languageCode?: string | null;
};

/** Older or alternative codes some systems still report. */
const ALIASES: Record<string, string> = {
  in: 'id', // old Java code for Indonesian
  iw: 'he',
  ji: 'yi',
  fil: 'tl',
};

/**
 * First locale in the phone's preference order that we support. Region and script are
 * ignored on purpose: pt-BR / pt-PT -> pt, zh-CN / zh-Hans / zh-TW -> zh (Simplified
 * Chinese is the only Chinese we ship), es-MX -> es, fr-CA -> fr. English otherwise.
 */
export function matchLocales<L extends string>(
  locales: readonly DeviceLocale[],
  available: readonly L[],
  fallback: L,
): L {
  for (const locale of locales) {
    const raw = (locale.languageCode || locale.languageTag.split(/[-_]/)[0] || '').toLowerCase();
    const code = ALIASES[raw] ?? raw;
    const hit = available.find((l) => l === code);
    if (hit) return hit;
  }
  return fallback;
}
