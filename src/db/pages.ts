// pages.ts - Repository for document pages plus the transactional writes that create
// documents together with their pages. Positions are always kept as 0..n-1 without gaps,
// and documents.page_count is updated in the same transaction as the page change.
import type * as SQLite from 'expo-sqlite';
import type { DocumentKind, Page, PageFilter } from '../types/models';
import { nowIso } from '../utils/dates';
import { getDb } from './database';
import { guard } from './guard';

type PageRow = {
  id: string;
  document_id: string;
  position: number;
  image_uri: string;
  original_uri: string;
  width: number;
  height: number;
  filter: string;
  rotation: number;
  ocr_text: string | null;
  created_at: string;
  updated_at: string;
};

const FILTERS: readonly PageFilter[] = ['original', 'enhance', 'grayscale', 'blackWhite', 'vivid'];

const toPage = (r: PageRow): Page => ({
  id: r.id,
  documentId: r.document_id,
  position: r.position,
  imageUri: r.image_uri,
  originalUri: r.original_uri,
  width: r.width,
  height: r.height,
  filter: (FILTERS as readonly string[]).includes(r.filter) ? (r.filter as PageFilter) : 'original',
  rotation: r.rotation,
  ocrText: r.ocr_text,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Values needed to store a new page; ids and file paths are chosen by the caller. */
export type NewPage = {
  id: string;
  imageUri: string;
  /** The untouched photo when the page was auto-cropped; defaults to imageUri. */
  originalUri?: string;
  width: number;
  height: number;
};

export type NewDocument = {
  id: string;
  title: string;
  folderId: string | null;
  kind: DocumentKind;
  sourceUri: string | null;
  pageCount: number;
  thumbnailUri: string | null;
};

async function insertPagesTx(
  db: SQLite.SQLiteDatabase,
  documentId: string,
  pages: NewPage[],
  startPosition: number,
  now: string,
): Promise<void> {
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    await db.runAsync(
      `INSERT INTO pages (id, document_id, position, image_uri, original_uri, width, height, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      documentId,
      startPosition + i,
      p.imageUri,
      p.originalUri ?? p.imageUri, // the untouched capture; editors write image_uri only
      p.width,
      p.height,
      now,
      now,
    );
  }
}

/** Recounts live pages and stores the count on the document. */
async function syncPageCountTx(db: SQLite.SQLiteDatabase, documentId: string, now: string) {
  await db.runAsync(
    `UPDATE documents SET updated_at = ?, sync_rev = sync_rev + 1, page_count = (
       SELECT COUNT(*) FROM pages WHERE document_id = ? AND deleted_at IS NULL
     ) WHERE id = ?`,
    now,
    documentId,
    documentId,
  );
}

export const listPages = (documentId: string): Promise<Page[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<PageRow>(
      'SELECT * FROM pages WHERE document_id = ? AND deleted_at IS NULL ORDER BY position',
      documentId,
    );
    return rows.map(toPage);
  });

/** Creates a document and all of its pages atomically. */
export const insertDocumentWithPages = (doc: NewDocument, pages: NewPage[]): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO documents (id, folder_id, title, kind, source_uri, page_count, thumbnail_uri, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        doc.id,
        doc.folderId,
        doc.title,
        doc.kind,
        doc.sourceUri,
        doc.pageCount,
        doc.thumbnailUri,
        now,
        now,
      );
      await insertPagesTx(db, doc.id, pages, 0, now);
    });
  });

/** Adds pages to the end of an existing document. */
export const appendPages = (documentId: string, pages: NewPage[]): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      const row = await db.getFirstAsync<{ next: number }>(
        'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM pages WHERE document_id = ? AND deleted_at IS NULL',
        documentId,
      );
      await insertPagesTx(db, documentId, pages, row?.next ?? 0, now);
      await syncPageCountTx(db, documentId, now);
    });
  });

/** Writes the given page order (array of page ids) as positions 0..n-1. */
export const reorderPages = (documentId: string, orderedIds: string[]): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await db.runAsync(
          'UPDATE pages SET position = ?, updated_at = ? WHERE id = ? AND document_id = ?',
          i,
          now,
          orderedIds[i],
          documentId,
        );
      }
      // Page order changes the order of the text in the cloud copy.
      await db.runAsync('UPDATE documents SET updated_at = ?, sync_rev = sync_rev + 1 WHERE id = ?', now, documentId);
    });
  });

/** Soft-deletes one page and closes the gap in positions. */
export const deletePage = (page: Page): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      await db.runAsync('UPDATE pages SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, page.id);
      await db.runAsync(
        'UPDATE pages SET position = position - 1, updated_at = ? WHERE document_id = ? AND position > ? AND deleted_at IS NULL',
        now,
        page.documentId,
        page.position,
      );
      await syncPageCountTx(db, page.documentId, now);
    });
  });

export const setDocumentThumbnail = (documentId: string, thumbnailUri: string | null): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync('UPDATE documents SET thumbnail_uri = ? WHERE id = ?', thumbnailUri, documentId);
  });

/**
 * Points the page at a new (edited) image. original_uri is never changed. Recognized
 * text is cleared because it may no longer match the picture (crop, rotate, erase).
 */
export const updatePageImage = (
  pageId: string,
  imageUri: string,
  width: number,
  height: number,
  filter: PageFilter,
): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      const row = await db.getFirstAsync<{ document_id: string }>(
        'SELECT document_id FROM pages WHERE id = ?',
        pageId,
      );
      await db.runAsync(
        'UPDATE pages SET image_uri = ?, width = ?, height = ?, filter = ?, rotation = 0, ocr_text = NULL, updated_at = ? WHERE id = ?',
        imageUri,
        width,
        height,
        filter,
        now,
        pageId,
      );
      if (row) {
        // The page's text was cleared, so the cloud copy's text changes too.
        await db.runAsync('UPDATE documents SET updated_at = ?, sync_rev = sync_rev + 1 WHERE id = ?', now, row.document_id);
      }
    });
  });

export const getPage = (pageId: string): Promise<Page | null> =>
  guard(async () => {
    const db = await getDb();
    const row = await db.getFirstAsync<PageRow>('SELECT * FROM pages WHERE id = ? AND deleted_at IS NULL', pageId);
    return row ? toPage(row) : null;
  });

/**
 * Stores the recognized (or user-corrected) text of a page. '' means "read, but no text
 * found"; NULL (never written here) means "not read yet".
 */
export const setPageText = (pageId: string, text: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('UPDATE pages SET ocr_text = ?, updated_at = ? WHERE id = ?', text, nowIso(), pageId);
      // The text is part of the document's cloud copy (searchable there too).
      await db.runAsync(
        'UPDATE documents SET sync_rev = sync_rev + 1 WHERE id = (SELECT document_id FROM pages WHERE id = ?)',
        pageId,
      );
    });
  });
