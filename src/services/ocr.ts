// ocr.ts - On-device text reading with two free engines:
//   - Google ML Kit (full app): Latin script (English, German, Turkish, Romanian,
//     Indonesian, ...), offline, the model ships inside the app
//   - tesseract.js in a WebView (src/services/tesseract): every app language including
//     Urdu, Arabic and Hindi; used for those scripts and whenever ML Kit is missing
//     (Expo Go). Needs internet once to fetch the engine and language data.
// Results are stored per page (pages.ocr_text) so they are searchable and editable.
// ML Kit is loaded on demand by src/native/ocr (never in Expo Go or on the web).
import type { TextRecognitionResult } from '@react-native-ml-kit/text-recognition';
import i18n from '../i18n';
import { getTextRecognition, isOcrAvailable as isMlKitAvailable } from '../native/ocr';
import { AppError } from '../utils/errors';
import {
  isTesseractAvailable,
  recognizeWithTesseract,
  TESSERACT_LANG,
  type OcrLanguage,
} from './tesseract';

export type { OcrLanguage };

/** Languages ML Kit's on-device Latin model reads. */
const LATIN: readonly OcrLanguage[] = ['en', 'de', 'tr', 'ro', 'id'];

const isOcrLanguage = (code: string): code is OcrLanguage => code in TESSERACT_LANG;

/** Default reading languages: English and German plus the app language. */
export function defaultOcrLanguages(): OcrLanguage[] {
  const app = i18n.language;
  const langs: OcrLanguage[] = ['en', 'de'];
  if (isOcrLanguage(app) && !langs.includes(app)) langs.push(app);
  return langs;
}

/** Some engine can read text here (false only in the web preview). */
export const isOcrAvailable = (): boolean => isMlKitAvailable() || isTesseractAvailable();

/** Which engine recognizeText will use for these languages. */
export function ocrEngineFor(languages: OcrLanguage[]): 'mlkit' | 'tesseract' | null {
  if (isMlKitAvailable() && languages.every((l) => LATIN.includes(l))) return 'mlkit';
  if (isTesseractAvailable()) return 'tesseract';
  return null;
}

/**
 * Turns ML Kit's block/line structure into plain text: lines of a block stay together,
 * blocks are separated by a blank line (roughly one paragraph or column each).
 */
export function resultToText(result: TextRecognitionResult): string {
  if (result.blocks.length === 0) return result.text.trim();
  return result.blocks
    .map((block) =>
      block.lines
        .map((line) => line.text.trim())
        .filter((line) => line.length > 0)
        .join('\n'),
    )
    .filter((block) => block.length > 0)
    .join('\n\n');
}

/** Reads the text in one image file. Returns '' when the page has no readable text. */
export async function recognizeText(
  imageUri: string,
  languages: OcrLanguage[] = defaultOcrLanguages(),
): Promise<string> {
  const engine = ocrEngineFor(languages);
  if (engine === 'tesseract') return (await recognizeWithTesseract(imageUri, languages)).trim();
  const mlKit = engine === 'mlkit' ? getTextRecognition() : null;
  if (!mlKit) throw new AppError('errors.fullAppOnly');
  try {
    const result = await mlKit.default.recognize(imageUri, mlKit.TextRecognitionScript.LATIN);
    return resultToText(result);
  } catch (e) {
    throw new AppError('errors.ocr', e);
  }
}
