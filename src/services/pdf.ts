// pdf.ts - Builds PDF files from a document's page images, fully on-device with pdf-lib
// (pure JavaScript, so it also works in Expo Go). Output goes to <cache>/owl-tmp/export/,
// from where it is shared or saved; the library itself keeps the page images.
//   pageSize 'fit': every PDF page has the shape of its image (no white borders)
//   pageSize 'a4':  A4 sheets (portrait or landscape per image), image centred with a margin
import { File, Directory } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { PDFDocument } from '@cantoo/pdf-lib';
import * as pagesRepo from '../db/pages';
import type { DocumentRecord, Page } from '../types/models';
import { AppError } from '../utils/errors';
import { ensureDir, tempDir } from '../utils/paths';

export type PdfPageSize = 'fit' | 'a4';

export type BuildPdfOptions = {
  pageSize?: PdfPageSize;
  /** Reports progress after each embedded page. */
  onProgress?: (done: number, total: number) => void;
  /** Re-encode every image first (smaller files): longest edge in px and JPEG quality 0..1. */
  maxEdge?: number;
  quality?: number;
};

// PDF units are points (1/72 inch). A4 = 210 x 297 mm.
const A4 = { width: 595.28, height: 841.89 };
const A4_MARGIN = 24;

export const exportDir = (): Directory => new Directory(tempDir(), 'export');

/** A file name that is safe on every platform and share target, e.g. "Rent contract.pdf". */
export function safeFileName(title: string, extension: string): string {
  const base = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'Owl Scanner'}.${extension}`;
}

/** PNG files start with 0x89 'P' 'N' 'G'; everything else we store is JPEG. */
const isPng = (bytes: Uint8Array): boolean =>
  bytes.length > 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;

/** JPEG bytes of an image scaled down to `maxEdge` (never up). The temp file is removed. */
export async function reencode(uri: string, maxEdge: number, quality: number): Promise<Uint8Array> {
  const context = ImageManipulator.manipulate(uri);
  let ref = await context.renderAsync();
  if (Math.max(ref.width, ref.height) > maxEdge) {
    ref = await ImageManipulator.manipulate(ref)
      .resize(ref.width >= ref.height ? { width: maxEdge } : { height: maxEdge })
      .renderAsync();
  }
  const saved = await ref.saveAsync({ compress: quality, format: SaveFormat.JPEG });
  const file = new File(saved.uri);
  try {
    return await file.bytes();
  } finally {
    if (file.exists) file.delete();
  }
}

/** Creates a PDF of the given pages (in their order) and returns its file:// URI. */
export async function buildPdfFromPages(
  title: string,
  pages: Page[],
  { pageSize = 'fit', onProgress, maxEdge, quality }: BuildPdfOptions = {},
): Promise<string> {
  if (pages.length === 0) throw new AppError('errors.pdfExport');
  try {
    const pdf = await PDFDocument.create();
    pdf.setTitle(title);
    pdf.setCreator('Owl Scanner');
    pdf.setProducer('Owl Scanner');

    for (const [index, page] of pages.entries()) {
      const bytes = maxEdge ? await reencode(page.imageUri, maxEdge, quality ?? 0.7) : await new File(page.imageUri).bytes();
      const image = isPng(bytes) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const landscape = image.width > image.height;

      if (pageSize === 'a4') {
        const sheet = landscape ? { width: A4.height, height: A4.width } : A4;
        const box = { width: sheet.width - A4_MARGIN * 2, height: sheet.height - A4_MARGIN * 2 };
        const scale = Math.min(box.width / image.width, box.height / image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        pdf
          .addPage([sheet.width, sheet.height])
          .drawImage(image, { x: (sheet.width - w) / 2, y: (sheet.height - h) / 2, width: w, height: h });
      } else {
        // Keep the image shape; size the page like an A4 sheet's short edge so viewers
        // open it at a sensible zoom instead of at the image's pixel size.
        const shortEdge = A4.width;
        const scale = shortEdge / Math.min(image.width, image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        pdf.addPage([w, h]).drawImage(image, { x: 0, y: 0, width: w, height: h });
      }
      onProgress?.(index + 1, pages.length);
    }

    const out = new File(ensureDir(exportDir()), safeFileName(title, 'pdf'));
    if (out.exists) out.delete();
    out.create();
    // writeSync: File.write() is asynchronous and would hand out an unfinished file.
    out.writeSync(await pdf.save());
    return out.uri;
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/**
 * A shareable PDF for any document: imported PDFs are returned as they are, scans are
 * built from their current pages.
 */
export async function pdfForDocument(
  doc: DocumentRecord,
  options: BuildPdfOptions = {},
): Promise<string> {
  if (doc.kind === 'pdf') {
    if (!doc.sourceUri) throw new AppError('errors.notFound');
    return doc.sourceUri;
  }
  return buildPdfFromPages(doc.title, await pagesRepo.listPages(doc.id), options);
}
