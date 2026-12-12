// scanner.ts - Getting raw images into the app, free and on-device:
//   - scanWithCamera: Google ML Kit document scanner on Android / VisionKit on iOS
//     (edge detection, perspective correction, multi-page) via
//     react-native-document-scanner-plugin
//   - pickImagesFromGallery: system photo picker (no storage permission needed)
//   - pickFiles: system file picker for images and PDFs
// Each returns null when the user cancels. Results are raw URIs; storage.normalizeImage
// turns them into draft pages. The ML Kit scanner is loaded through src/native/scanner
// and is missing in Expo Go / web; scanWithCamera then throws errors.fullAppOnly.
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { getDocumentScanner, isScannerAvailable } from '../native/scanner';
import { AppError, logError } from '../utils/errors';
import { ensureCameraPermission } from '../utils/permissions';
import { toFileUri } from '../utils/paths';

export { isScannerAvailable };

const MAX_GALLERY_PICK = 50;

export async function scanWithCamera(maxPages?: number): Promise<string[] | null> {
  const scanner = getDocumentScanner();
  if (!scanner) throw new AppError('errors.fullAppOnly');
  const { ResponseType, ScanDocumentResponseStatus } = scanner;
  // Android's ML Kit scanner runs inside Google Play services and needs no camera
  // permission from us. iOS VisionKit uses our camera permission.
  if (Platform.OS === 'ios' && !(await ensureCameraPermission())) return null;
  try {
    const result = await scanner.default.scanDocument({
      croppedImageQuality: 95,
      responseType: ResponseType.ImageFilePath,
      ...(maxPages ? { maxNumDocuments: maxPages } : {}),
    });
    if (result.status === ScanDocumentResponseStatus.Cancel) return null;
    const images = (result.scannedImages ?? []).map(toFileUri);
    if (images.length === 0) return null;
    // maxNumDocuments is Android-only; enforce the limit everywhere.
    return maxPages ? images.slice(0, maxPages) : images;
  } catch (e) {
    logError('scanWithCamera', e);
    throw new AppError('errors.scanner', e);
  }
}

/**
 * One photo with the system camera app (expo-image-picker). Works everywhere, including
 * Expo Go; used for "retake" when the ML Kit scanner is not available.
 */
export async function takeOnePhoto(): Promise<string | null> {
  if (!(await ensureCameraPermission())) return null;
  try {
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.92, exif: false });
    if (result.canceled || result.assets.length === 0) return null;
    return result.assets[0].uri;
  } catch (e) {
    logError('takeOnePhoto', e);
    throw new AppError('errors.scanner', e);
  }
}

export async function pickImagesFromGallery(limit = MAX_GALLERY_PICK): Promise<string[] | null> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: limit > 1,
      selectionLimit: limit,
      orderedSelection: true,
      quality: 1,
      exif: false,
    });
    if (result.canceled || result.assets.length === 0) return null;
    return result.assets.map((a) => a.uri);
  } catch (e) {
    logError('pickImagesFromGallery', e);
    throw new AppError('errors.import', e);
  }
}

export type PickedFiles = {
  images: string[];
  pdfs: { uri: string; name: string }[];
  /** Names of files that were neither images nor PDFs. */
  skipped: string[];
};

const isPdf = (a: DocumentPicker.DocumentPickerAsset) =>
  a.mimeType === 'application/pdf' || a.name.toLowerCase().endsWith('.pdf');
const isImage = (a: DocumentPicker.DocumentPickerAsset) =>
  (a.mimeType ?? '').startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(a.name);

export async function pickFiles(): Promise<PickedFiles | null> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/*', 'application/pdf'],
      multiple: true,
      copyToCacheDirectory: true, // gives us readable file:// URIs instead of content://
    });
    if (result.canceled || result.assets.length === 0) return null;
    const picked: PickedFiles = { images: [], pdfs: [], skipped: [] };
    for (const asset of result.assets) {
      if (isPdf(asset)) picked.pdfs.push({ uri: asset.uri, name: asset.name });
      else if (isImage(asset)) picked.images.push(asset.uri);
      else picked.skipped.push(asset.name);
    }
    return picked;
  } catch (e) {
    logError('pickFiles', e);
    throw new AppError('errors.import', e);
  }
}

/** File name without its extension, used as the title of imported PDFs. */
export const titleFromFileName = (name: string): string =>
  name.replace(/\.[^./\\]+$/, '').trim() || name;
