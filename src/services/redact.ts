// redact.ts - Removes parts of a document for good. A black box drawn over a PDF would leave
// the text below it in the file, so nothing of the source PDF is copied. Instead:
//   1. every page is a picture (the scan itself, or an imported page drawn by pdfRender)
//   2. the boxes are painted into the pixels and the picture is encoded again
//   3. a NEW, empty PDF gets only these pictures: no text, fonts, links, notes, form fields,
//      attachments, title or other details of the source
// All pages go this way, also those without a box: pages of a PDF share fonts and pictures,
// so a copied page could bring covered content of another page along.
import { File } from 'expo-file-system';
import { PDFDocument } from '@cantoo/pdf-lib';
import type { Point } from '../types/editor';
import { AppError } from '../utils/errors';
import { deleteFileQuietly, ensureDir } from '../utils/paths';
import { coverImage } from './imageEditor';
import { exportDir, safeFileName } from './pdf';

/** A covered area as shares of the displayed page (0..1, from the top left). */
export type Cover = { x: number; y: number; width: number; height: number };

/** One page to write: its picture, its size in PDF points and what to cover. */
export type RedactPage = { uri: string; width: number; height: number; pageWidth: number; pageHeight: number };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** Smaller drags are taps, not covers. */
const MIN_SHARE = 0.004;

/** The area between two finger positions; null when it is only a tap. */
export function coverFromDrag(a: Point, b: Point): Cover | null {
  const x = clamp(Math.min(a.x, b.x));
  const y = clamp(Math.min(a.y, b.y));
  const width = clamp(Math.max(a.x, b.x)) - x;
  const height = clamp(Math.max(a.y, b.y)) - y;
  return width < MIN_SHARE || height < MIN_SHARE ? null : { x, y, width, height };
}

/** Index of the topmost cover under a point, -1 when there is none. */
export function coverAt(covers: Cover[], p: Point): number {
  for (let i = covers.length - 1; i >= 0; i--) {
    const c = covers[i];
    if (p.x >= c.x && p.x <= c.x + c.width && p.y >= c.y && p.y <= c.y + c.height) return i;
  }
  return -1;
}

/**
 * The cover in whole pixels, always rounded outwards and a little larger (1/500 of the
 * page), so that no half-covered edge of a letter stays readable.
 */
export function coverPixels(cover: Cover, width: number, height: number): Cover {
  const pad = Math.max(2, Math.round(Math.max(width, height) / 500));
  const left = Math.max(0, Math.floor(cover.x * width) - pad);
  const top = Math.max(0, Math.floor(cover.y * height) - pad);
  const right = Math.min(width, Math.ceil((cover.x + cover.width) * width) + pad);
  const bottom = Math.min(height, Math.ceil((cover.y + cover.height) * height) + pad);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Writes the redacted PDF. `getPage` delivers one page at a time (memory). Any failure stops
 * everything: there is never a file with a page missing or uncovered. The title is only the
 * file name and must not come from the source, which could contain what was covered.
 */
export async function buildRedactedPdf(
  count: number,
  getPage: (index: number) => Promise<RedactPage>,
  covers: Record<number, Cover[] | undefined>,
  title: string,
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  if (count < 1 || !Object.values(covers).some((c) => c && c.length > 0)) throw new AppError('errors.pdfExport');
  // A cover for a page that does not exist would silently cover nothing.
  if (Object.entries(covers).some(([i, c]) => c?.length && Number(i) >= count)) throw new AppError('errors.pdfExport');
  try {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    for (let i = 0; i < count; i++) {
      const page = await getPage(i);
      const picture = await coverImage(page, (covers[i] ?? []).map((c) => coverPixels(c, page.width, page.height)));
      try {
        const image = await pdf.embedJpg(await new File(picture.uri).bytes());
        pdf.addPage([page.pageWidth, page.pageHeight]).drawImage(image, { x: 0, y: 0, width: page.pageWidth, height: page.pageHeight });
      } finally {
        deleteFileQuietly(picture.uri);
      }
      onProgress?.(i + 1, count);
    }
    const out = new File(ensureDir(exportDir()), safeFileName(title, 'pdf'));
    if (out.exists) out.delete();
    out.create();
    out.writeSync(await pdf.save({ updateFieldAppearances: false }));
    return out.uri;
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}
