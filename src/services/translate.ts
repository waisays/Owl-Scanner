// translate.ts - Free, on-device translation with Google ML Kit. Each language pack
// (about 30 MB) is downloaded once on first use and then works offline.
// Text is translated paragraph by paragraph so line breaks and blank lines survive.
// The package is loaded on demand by src/native/translate (missing in Expo Go and web).
import type { TranslateLanguage } from '@react-native-ml-kit/translate-text';
import { getTranslateText, isTranslateAvailable } from '../native/translate';
import { AppError } from '../utils/errors';

export { isTranslateAvailable };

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
  'id',
] as const;

export type TranslateLanguageCode = (typeof TRANSLATE_LANGUAGES)[number];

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
  const mlKit = getTranslateText();
  if (!mlKit) throw new AppError('errors.fullAppOnly');
  const paragraphs = text.split(/\n{2,}/);
  const out: string[] = [];
  try {
    for (let i = 0; i < paragraphs.length; i += 1) {
      const paragraph = paragraphs[i];
      if (paragraph.trim().length === 0) {
        out.push(paragraph);
      } else {
        // Our codes are the same ISO codes as the library's TranslateLanguage enum values.
        // The native module resolves with the translated string; its TS result type is
        // declared as an empty interface, hence the String() conversion.
        const result: unknown = await mlKit.default.translate({
          text: paragraph,
          sourceLanguage: from as TranslateLanguage,
          targetLanguage: to as TranslateLanguage,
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
