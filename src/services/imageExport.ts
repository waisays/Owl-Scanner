// imageExport.ts - Pages as pictures, made on the phone:
//   savePagesToGallery  copies every page image of a scanned document into the photo
//                       library (expo-media-library's Asset API; the older root
//                       functions such as saveToLibraryAsync throw in SDK 58)
//   buildLongImage      stitches all pages under each other into one tall JPEG (Skia),
//                       handy for chats that prefer one picture over a PDF
// Imported PDFs have no page images, so both need a scanned document.
import { File } from 'expo-file-system';
import { Asset } from 'expo-media-library';
import { ImageFormat, Skia } from '@shopify/react-native-skia';
import * as pagesRepo from '../db/pages';
import { colors } from '../theme';
import type { DocumentRecord } from '../types/models';
import { AppError } from '../utils/errors';
import { ensureDir, toFileUri } from '../utils/paths';
import { ensureMediaPermission } from '../utils/permissions';
import { exportDir, safeFileName } from './pdf';

/** Long image limits: wide enough to read, short enough for phones and chat apps. */
const LONG_MAX_WIDTH = 1240;
const LONG_MAX_HEIGHT = 20000;
const LONG_GAP = 16; // white gap between pages, in px
const LONG_QUALITY = 85;

export type ImageProgress = (done: number, total: number) => void;

async function scanPages(doc: DocumentRecord) {
  if (doc.kind !== 'scan') throw new AppError('errors.officeNeedsScan');
  const pages = await pagesRepo.listPages(doc.id);
  if (pages.length === 0) throw new AppError('errors.imageExport');
  return pages;
}

/**
 * Saves every page to the photo library. Returns the number of saved pictures, or null
 * when the user did not allow photo access (the permission helper already explained it).
 */
export async function savePagesToGallery(doc: DocumentRecord, onProgress?: ImageProgress): Promise<number | null> {
  const pages = await scanPages(doc);
  if (!(await ensureMediaPermission())) return null;
  try {
    let saved = 0;
    for (const [i, page] of pages.entries()) {
      await Asset.create(page.imageUri);
      saved++;
      onProgress?.(i + 1, pages.length);
    }
    return saved;
  } catch (e) {
    throw new AppError('errors.imageExport', e);
  }
}

/** One tall JPEG of all pages (in order). Returns its file URI. */
export async function buildLongImage(doc: DocumentRecord, onProgress?: ImageProgress): Promise<string> {
  const pages = await scanPages(doc);
  try {
    // Every page is scaled to the same width; shrink that width if the total gets too tall.
    let width = Math.min(LONG_MAX_WIDTH, ...pages.map((p) => p.width));
    const heightAt = (w: number) =>
      pages.reduce((sum, p) => sum + Math.round((p.height * w) / p.width), 0) + LONG_GAP * (pages.length - 1);
    if (heightAt(width) > LONG_MAX_HEIGHT) width = Math.floor((width * LONG_MAX_HEIGHT) / heightAt(width));
    const height = heightAt(width);

    const surface = Skia.Surface.Make(width, height);
    if (!surface) throw new AppError('errors.imageExport');
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color(colors.inkPaper));
    const paint = Skia.Paint();
    let y = 0;
    for (const [i, page] of pages.entries()) {
      const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(toFileUri(page.imageUri)));
      if (!image) throw new AppError('errors.imageExport');
      const h = Math.round((page.height * width) / page.width);
      canvas.drawImageRect(
        image,
        Skia.XYWHRect(0, 0, image.width(), image.height()),
        Skia.XYWHRect(0, y, width, h),
        paint,
      );
      image.dispose();
      y += h + LONG_GAP;
      onProgress?.(i + 1, pages.length);
    }
    surface.flush();
    const snapshot = surface.makeImageSnapshot();
    const bytes = snapshot.encodeToBytes(ImageFormat.JPEG, LONG_QUALITY);
    snapshot.dispose();
    surface.dispose();

    const out = new File(ensureDir(exportDir()), safeFileName(doc.title, 'jpg'));
    if (out.exists) out.delete();
    out.create();
    out.writeSync(bytes);
    return out.uri;
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.imageExport', e);
  }
}
