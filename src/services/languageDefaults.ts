// languageDefaults.ts - Which reading (OCR) and translation languages the app starts with,
// derived from the app language. Pure functions (no React Native imports), unit-tested in
// __tests__/languageDefaults.test.ts.
//   - OCR reads English and German plus the app language, so a Russian user's pages are
//     read in Russian, a Chinese user's in Simplified Chinese, and so on.
//   - Translation, until the user picks a pair, translates INTO the app language (from
//     English; English users translate from German, the app's other main language).

/** Languages the text reader can use (Tesseract codes in services/tesseract.ts). */
export const OCR_LANGUAGES = ['en', 'de', 'ur', 'ar', 'hi', 'tr', 'ro', 'id', 'es', 'fr', 'pt', 'ru', 'zh'] as const;
export type OcrLanguageCode = (typeof OCR_LANGUAGES)[number];

export const isOcrLanguageCode = (code: string): code is OcrLanguageCode =>
  (OCR_LANGUAGES as readonly string[]).includes(code);

/** Default reading languages for an app language: English, German, then the app language. */
export function ocrLanguagesFor(appLanguage: string): OcrLanguageCode[] {
  const langs: OcrLanguageCode[] = ['en', 'de'];
  if (isOcrLanguageCode(appLanguage) && !langs.includes(appLanguage)) langs.push(appLanguage);
  return langs;
}

/**
 * Default translation pair for an app language, limited to the languages the translator
 * offers. Target = the app language when offered, else English; source = English, or
 * German when the target already is English.
 */
export function defaultTranslatePair<L extends string>(
  appLanguage: string,
  offered: readonly L[],
): { from: L; to: L } {
  const pick = (code: string): L | undefined => offered.find((l) => l === code);
  const english = pick('en') ?? offered[0];
  const to = pick(appLanguage) ?? english;
  const from = to === english ? (pick('de') ?? offered.find((l) => l !== to) ?? english) : english;
  return { from, to };
}
