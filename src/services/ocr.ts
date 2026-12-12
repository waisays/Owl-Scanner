// ocr.ts - On-device text reading with Google ML Kit (Latin script: English, German,
// French, Turkish, ... ). Runs offline and free; the model ships inside the app.
// Results are stored per page (pages.ocr_text) so they are searchable and editable.
// Only the types are imported statically; the package itself is loaded on demand by
// src/native/ocr (missing in Expo Go and on the web).
import type { TextRecognitionResult } from '@react-native-ml-kit/text-recognition';
import { getTextRecognition, isOcrAvailable } from '../native/ocr';
import { AppError } from '../utils/errors';

export { isOcrAvailable };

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
export async function recognizeText(imageUri: string): Promise<string> {
  const mlKit = getTextRecognition();
  if (!mlKit) throw new AppError('errors.fullAppOnly');
  try {
    const result = await mlKit.default.recognize(imageUri, mlKit.TextRecognitionScript.LATIN);
    return resultToText(result);
  } catch (e) {
    throw new AppError('errors.ocr', e);
  }
}
