// share.ts - Hands a file to the system share sheet (save to Files/Drive, send by mail or
// messenger, open in another app). expo-sharing works in Expo Go and in our own builds.
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { AppError } from '../utils/errors';

export const MIME = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
  text: 'text/plain',
} as const;

/** Opens the phone's print window for a PDF. */
export async function printPdf(uri: string): Promise<void> {
  try {
    await Print.printAsync({ uri });
  } catch (e) {
    // iOS rejects when the user closes the window; that is not an error for the user.
    if (Platform.OS === 'ios') return;
    throw new AppError('errors.share', e);
  }
}

/** Opens the share sheet for one file:// URI. Resolves when the sheet is closed. */
export async function shareFile(uri: string, mimeType: string, dialogTitle?: string): Promise<void> {
  let available = false;
  try {
    available = await Sharing.isAvailableAsync();
  } catch {
    available = false;
  }
  if (!available) throw new AppError('errors.shareUnavailable');
  try {
    await Sharing.shareAsync(uri, {
      mimeType,
      dialogTitle,
      UTI: mimeType === MIME.pdf ? 'com.adobe.pdf' : undefined,
    });
  } catch (e) {
    throw new AppError('errors.share', e);
  }
}
