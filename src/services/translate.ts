// translate.ts - Free, on-device translation with Google ML Kit. Each language pack
// (about 30 MB) is downloaded once on first use and then works offline.
// Text is translated paragraph by paragraph so line breaks and blank lines survive.
import TranslateText, { TranslateLanguage } from '@react-native-ml-kit/translate-text';
import { AppError } from '../utils/errors';

/** Languages offered in the pickers (a focused subset of what ML Kit supports). */
export const TRANSLATE_LANGUAGES = [
  'en',
  'de',
  'ur',
  'ar',
  'fa',
  'hi',
  'tr',
  'fr',
  'es',
  'it',
  'pt',
  'nl',
  'pl',
  'ru',
  'uk',
  'zh',
] as const;

export type TranslateLanguageCode = (typeof TRANSLATE_LANGUAGES)[number];

// Maps our codes onto the library's enum (values are the same ISO codes).
const ML_KIT_CODE: Record<TranslateLanguageCode, TranslateLanguage> = {
  en: TranslateLanguage.ENGLISH,
  de: TranslateLanguage.GERMAN,
  ur: TranslateLanguage.URDU,
  ar: TranslateLanguage.ARABIC,
  fa: TranslateLanguage.PERSIAN,
  hi: TranslateLanguage.HINDI,
  tr: TranslateLanguage.TURKISH,
  fr: TranslateLanguage.FRENCH,
  es: TranslateLanguage.SPANISH,
  it: TranslateLanguage.ITALIAN,
  pt: TranslateLanguage.PORTUGUESE,
  nl: TranslateLanguage.DUTCH,
  pl: TranslateLanguage.POLISH,
  ru: TranslateLanguage.RUSSIAN,
  uk: TranslateLanguage.UKRAINIAN,
  zh: TranslateLanguage.CHINESE,
};

export const isTranslateLanguage = (code: string): code is TranslateLanguageCode =>
  (TRANSLATE_LANGUAGES as readonly string[]).includes(code);

/** Languages written right to left, so result text can be aligned correctly. */
export const isRtlLanguage = (code: TranslateLanguageCode): boolean =>
  code === 'ur' || code === 'ar' || code === 'fa';

/**
 * Translates text from one language to another. Downloads the language packs if they
 * are missing (needs internet once). `onProgress` reports finished paragraphs.
 */
export async function translateText(
  text: string,
  from: TranslateLanguageCode,
  to: TranslateLanguageCode,
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  if (from === to) return text;
  const paragraphs = text.split(/\n{2,}/);
  const out: string[] = [];
  try {
    for (let i = 0; i < paragraphs.length; i += 1) {
      const paragraph = paragraphs[i];
      if (paragraph.trim().length === 0) {
        out.push(paragraph);
      } else {
        // The native module resolves with the translated string; its TS result type is
        // declared as an empty interface, hence the String() conversion.
        const result: unknown = await TranslateText.translate({
          text: paragraph,
          sourceLanguage: ML_KIT_CODE[from],
          targetLanguage: ML_KIT_CODE[to],
          downloadModelIfNeeded: true,
        });
        out.push(typeof result === 'string' ? result : String(result ?? ''));
      }
      onProgress?.(i + 1, paragraphs.length);
    }
  } catch (e) {
    throw new AppError('errors.translate', e);
  }
  return out.join('\n\n');
}
