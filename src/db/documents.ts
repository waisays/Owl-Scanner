// documents.ts - Repository for documents and library statistics.
// Pages are written by the scan flow (phase b); here we read and manage documents.
import type { DocumentRecord, LibraryStats } from '../types/models';
import { nowIso } from '../utils/dates';
import { deleteDocumentFiles } from '../utils/paths';
import { getDb } from './database';
import { guard } from './guard';

export type DocumentRow = {
  id: string;
  kind: string;
  source_uri: string | null;
  folder_id: string | null;
  title: string;
  page_count: number;
  thumbnail_uri: string | null;
  is_locked: number;
  is_favorite: number;
  created_at: string;
  updated_at: string;
};

export const toDocument = (r: DocumentRow): DocumentRecord => ({
  id: r.id,
  kind: r.kind === 'pdf' ? 'pdf' : 'scan',
  sourceUri: r.source_uri,
  folderId: r.folder_id,
  title: r.title,
  pageCount: r.page_count,
  thumbnailUri: r.thumbnail_uri,
  isLocked: r.is_locked === 1,
  isFavorite: r.is_favorite === 1,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const getDocument = (id: string): Promise<DocumentRecord | null> =>
  guard(async () => {
    const db = await getDb();
    const row = await db.getFirstAsync<DocumentRow>(
      'SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL',
      id,
    );
    return row ? toDocument(row) : null;
  });

/** Most recently changed documents across the whole library. */
export const listRecentDocuments = (limit = 10): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<DocumentRow>(
      'SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?',
      limit,
    );
    return rows.map(toDocument);
  });

/** Documents inside one folder, or at the library root when folderId is null. */
export const listDocumentsInFolder = (folderId: string | null): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const rows =
      folderId === null
        ? await db.getAllAsync<DocumentRow>(
            'SELECT * FROM documents WHERE deleted_at IS NULL AND folder_id IS NULL ORDER BY updated_at DESC',
          )
        : await db.getAllAsync<DocumentRow>(
            'SELECT * FROM documents WHERE deleted_at IS NULL AND folder_id = ? ORDER BY updated_at DESC',
            folderId,
          );
    return rows.map(toDocument);
  });

export const renameDocument = (id: string, title: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      'UPDATE documents SET title = ?, updated_at = ? WHERE id = ?',
      title.trim(),
      nowIso(),
      id,
    );
  });

export const moveDocument = (id: string, folderId: string | null): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      'UPDATE documents SET folder_id = ?, updated_at = ? WHERE id = ?',
      folderId,
      nowIso(),
      id,
    );
  });

/** Soft-deletes the document row (kept for sync) and removes its image files. */
export const deleteDocument = (id: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      await db.runAsync('UPDATE pages SET deleted_at = ? WHERE document_id = ?', now, id);
      await db.runAsync(
        'UPDATE documents SET deleted_at = ?, updated_at = ? WHERE id = ?',
        now,
        now,
        id,
      );
    });
    deleteDocumentFiles(id);
  });

export const getLibraryStats = (): Promise<LibraryStats> =>
  guard(async () => {
    const db = await getDb();
    const row = await db.getFirstAsync<LibraryStats>(
      `SELECT
         (SELECT COUNT(*) FROM documents WHERE deleted_at IS NULL) AS documents,
         (SELECT COUNT(*) FROM pages WHERE deleted_at IS NULL) AS pages,
         (SELECT COUNT(*) FROM folders WHERE deleted_at IS NULL) AS folders`,
    );
    return row ?? { documents: 0, pages: 0, folders: 0 };
  });
