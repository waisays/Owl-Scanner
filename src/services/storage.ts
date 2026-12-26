// storage.ts - Moves captured images and imported files into the library:
//   - normalizeImage: re-encodes any picked/scanned image as a JPEG (max 2400 px edge)
//     inside the draft folder and reports its real size
//   - saveDraftAsDocument / appendDraftToDocument: copy draft images into the document
//     folder, then write the rows in one SQLite transaction
//   - importPdf: keeps an imported PDF as-is and records its page count (read with pdf-lib)
//   - thumbnails: a small JPEG of the first page, regenerated when page 1 changes
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { PDFDocument } from '@cantoo/pdf-lib';
import * as documentsRepo from '../db/documents';
import * as pagesRepo from '../db/pages';
import type { DraftPage, Page } from '../types/models';
import { AppError, logError } from '../utils/errors';
import { createId } from '../utils/ids';
import {
  deleteDocumentFiles,
  deleteFileQuietly,
  documentDir,
  draftDir,
  ensureDir,
  toFileUri,
} from '../utils/paths';

const MAX_EDGE = 2400; // keeps text sharp while files stay around 0.5-1.5 MB
const JPEG_QUALITY = 0.85;
const THUMB_WIDTH = 360;

/** Re-encodes an image into the draft folder and returns it as a draft page. */
export async function normalizeImage(sourceUri: string): Promise<DraftPage> {
  try {
    let ref = await ImageManipulator.manipulate(toFileUri(sourceUri)).renderAsync();
    const longEdge = Math.max(ref.width, ref.height);
    if (longEdge > MAX_EDGE) {
      const resize = ref.width >= ref.height ? { width: MAX_EDGE } : { height: MAX_EDGE };
      ref = await ImageManipulator.manipulate(ref).resize(resize).renderAsync();
    }
    const saved = await ref.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
    const id = createId();
    const dest = new File(ensureDir(draftDir()), `${id}.jpg`);
    new File(saved.uri).moveSync(dest);
    return { id, uri: dest.uri, width: saved.width, height: saved.height };
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.import', e);
  }
}

/**
 * Normalizes several images in order; `onProgress` reports how many are done. An image that
 * cannot be read is skipped, so one bad picture never loses the others; only when none can
 * be read the error is thrown.
 */
export async function normalizeImages(
  uris: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<DraftPage[]> {
  const pages: DraftPage[] = [];
  let failure: unknown = null;
  for (const [index, uri] of uris.entries()) {
    try {
      pages.push(await normalizeImage(uri));
    } catch (e) {
      logError('storage.normalize', e);
      failure = e;
    }
    onProgress?.(index + 1, uris.length);
  }
  if (pages.length === 0 && failure) throw failure;
  return pages;
}

/** Every file a draft page owns: its image and, when cropped, the original photo. */
export function draftPageFiles(page: DraftPage): string[] {
  const original = page.crop?.original.uri;
  return original && original !== page.uri ? [page.uri, original] : [page.uri];
}

/** Deletes draft image files (after saving or discarding), originals included. */
export function discardDraftFiles(pages: DraftPage[]): void {
  pages.forEach((p) => draftPageFiles(p).forEach(deleteFileQuietly));
}

/** Writes a small thumbnail JPEG of `imageUri` into the document folder. */
async function makeThumbnail(documentId: string, imageUri: string): Promise<string> {
  const ref = await ImageManipulator.manipulate(imageUri).resize({ width: THUMB_WIDTH }).renderAsync();
  const saved = await ref.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  // A fresh name each time so <Image> does not show a cached old thumbnail.
  const dest = new File(ensureDir(documentDir(documentId)), `thumb-${Date.now()}.jpg`);
  new File(saved.uri).moveSync(dest);
  return dest.uri;
}

/**
 * Copies draft images into the document folder; returns the rows to insert. A page that
 * was auto-cropped also brings its whole original photo, stored as the page's original,
 * so the page editor's "Start over" (and Find edges) can still reach the uncropped photo.
 */
function copyDraftIntoDocument(documentId: string, draft: DraftPage[]): pagesRepo.NewPage[] {
  const dir = ensureDir(documentDir(documentId));
  return draft.map((p) => {
    const id = createId();
    const dest = new File(dir, `${id}.jpg`);
    new File(p.uri).copySync(dest);
    const original = p.crop?.original.uri;
    let originalUri: string | undefined;
    if (original && original !== p.uri) {
      try {
        const keep = new File(dir, `${id}-original.jpg`);
        new File(original).copySync(keep);
        originalUri = keep.uri;
      } catch {
        // Losing the original only removes "Start over" to the uncropped photo; the page is safe.
        originalUri = undefined;
      }
    }
    return { id, imageUri: dest.uri, originalUri, width: p.width, height: p.height };
  });
}

/** Creates a new scan document from draft pages. Returns the new document id. */
export async function saveDraftAsDocument(
  title: string,
  folderId: string | null,
  draft: DraftPage[],
): Promise<string> {
  const documentId = createId();
  try {
    const pages = copyDraftIntoDocument(documentId, draft);
    const thumbnailUri = pages[0] ? await makeThumbnail(documentId, pages[0].imageUri) : null;
    await pagesRepo.insertDocumentWithPages(
      { id: documentId, title, folderId, kind: 'scan', sourceUri: null, pageCount: pages.length, thumbnailUri },
      pages,
    );
    discardDraftFiles(draft);
    return documentId;
  } catch (e) {
    // Roll back the copied files so no orphan folder stays behind.
    try {
      deleteDocumentFiles(documentId);
    } catch {
      // ignore: the original error is more useful
    }
    throw e instanceof AppError ? e : new AppError('errors.storage', e);
  }
}

/** Adds draft pages to the end of an existing document. */
export async function appendDraftToDocument(documentId: string, draft: DraftPage[]): Promise<void> {
  let copied: pagesRepo.NewPage[] = [];
  try {
    copied = copyDraftIntoDocument(documentId, draft);
    await pagesRepo.appendPages(documentId, copied);
  } catch (e) {
    copied.forEach((p) => {
      deleteFileQuietly(p.imageUri);
      if (p.originalUri) deleteFileQuietly(p.originalUri);
    });
    throw e instanceof AppError ? e : new AppError('errors.storage', e);
  }
  // The pages are saved from here on: nothing below may undo them.
  discardDraftFiles(draft);
  try {
    await refreshThumbnail(documentId);
  } catch (e) {
    logError('storage.thumbnail', e); // only the preview picture is old
  }
}

/** Rebuilds the document thumbnail from its current first page. */
export async function refreshThumbnail(documentId: string): Promise<void> {
  const doc = await documentsRepo.getDocument(documentId);
  if (!doc || doc.kind !== 'scan') return;
  const pages = await pagesRepo.listPages(documentId);
  const next = pages[0] ? await makeThumbnail(documentId, pages[0].imageUri) : null;
  await pagesRepo.setDocumentThumbnail(documentId, next);
  deleteFileQuietly(doc.thumbnailUri);
}

/** Deletes a page (row + image file) and refreshes the thumbnail if it was page 1. */
export async function deletePageAndFile(page: Page): Promise<void> {
  await pagesRepo.deletePage(page);
  deleteFileQuietly(page.imageUri);
  if (page.originalUri !== page.imageUri) deleteFileQuietly(page.originalUri);
  if (page.position === 0) await refreshThumbnail(page.documentId);
}

/** Saves a new page order; refreshes the thumbnail when the first page changed. */
export async function reorderDocumentPages(documentId: string, before: Page[], orderedIds: string[]) {
  await pagesRepo.reorderPages(documentId, orderedIds);
  if (before[0]?.id !== orderedIds[0]) await refreshThumbnail(documentId);
}

/** Imports a PDF file as a 'pdf' document. Returns the new document id. */
export async function importPdf(
  uri: string,
  title: string,
  folderId: string | null,
): Promise<string> {
  const documentId = createId();
  try {
    const source = new File(toFileUri(uri));
    let pageCount: number;
    try {
      const pdf = await PDFDocument.load(await source.bytes(), {
        ignoreEncryption: true, // password-protected PDFs still report their page count
        updateMetadata: false,
      });
      pageCount = pdf.getPageCount();
    } catch (e) {
      throw new AppError('errors.pdfRead', e);
    }
    const dest = new File(ensureDir(documentDir(documentId)), 'source.pdf');
    source.copySync(dest);
    await pagesRepo.insertDocumentWithPages(
      { id: documentId, title, folderId, kind: 'pdf', sourceUri: dest.uri, pageCount, thumbnailUri: null },
      [],
    );
    return documentId;
  } catch (e) {
    try {
      deleteDocumentFiles(documentId);
    } catch {
      // ignore: the original error is more useful
    }
    throw e instanceof AppError ? e : new AppError('errors.import', e);
  }
}
