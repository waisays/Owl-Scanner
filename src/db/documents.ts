// documents.ts - Repository for documents and library statistics.
// Pages are written by the scan flow (phase b); here we read and manage documents.
import type { DocumentRecord, LibraryStats } from '../types/models';
import { nowIso } from '../utils/dates';
import { clearLibraryDir, deleteDocumentFiles } from '../utils/paths';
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
  trashed_at: string | null;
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
  trashedAt: r.trashed_at ?? null,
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
      'SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 0 ORDER BY updated_at DESC LIMIT ?',
      limit,
    );
    return rows.map(toDocument);
  });

/** How document lists are ordered. Stored in settings so the choice survives restarts. */
export type DocumentSort = 'updated' | 'created' | 'title' | 'pages';

export const DOCUMENT_SORTS: readonly DocumentSort[] = ['updated', 'created', 'title', 'pages'];

// Fixed ORDER BY clauses (never built from user input). `id` breaks ties so the order
// is stable between reloads.
const ORDER_BY: Record<DocumentSort, string> = {
  updated: 'updated_at DESC, id',
  created: 'created_at DESC, id',
  title: 'title COLLATE NOCASE ASC, id',
  pages: 'page_count DESC, updated_at DESC, id',
};

/** Documents inside one folder, or at the library root when folderId is null. */
export const listDocumentsInFolder = (
  folderId: string | null,
  sort: DocumentSort = 'updated',
): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const order = ORDER_BY[sort];
    const rows =
      folderId === null
        ? await db.getAllAsync<DocumentRow>(
            `SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 0 AND folder_id IS NULL ORDER BY ${order}`,
          )
        : await db.getAllAsync<DocumentRow>(
            `SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 0 AND folder_id = ? ORDER BY ${order}`,
            folderId,
          );
    return rows.map(toDocument);
  });

/** Every document in every folder (used by the Library category filters). */
export const listAllDocuments = (sort: DocumentSort = 'updated'): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<DocumentRow>(
      `SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 0 ORDER BY ${ORDER_BY[sort]}`,
    );
    return rows.map(toDocument);
  });

/** Escapes LIKE wildcards so a search for "50%" matches the literal text. */
const likePattern = (query: string): string =>
  `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Searches the whole library (every folder) by document title and by recognized page
 * text (pages.ocr_text, filled by the OCR feature). Case-insensitive for Latin letters.
 * When folderId is given, the search is limited to that folder.
 */
export const searchDocuments = (
  query: string,
  sort: DocumentSort = 'updated',
  folderId?: string,
): Promise<DocumentRecord[]> =>
  guard(async () => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const db = await getDb();
    const pattern = likePattern(trimmed);
    const folderClause = folderId ? 'AND d.folder_id = ?' : '';
    const params: string[] = [pattern, pattern];
    if (folderId) params.push(folderId);
    const rows = await db.getAllAsync<DocumentRow>(
      `SELECT d.* FROM documents d
       WHERE d.deleted_at IS NULL AND d.trashed_at IS NULL AND d.is_locked = 0
         AND (
           d.title LIKE ? ESCAPE '\\'
           OR EXISTS (
             SELECT 1 FROM pages p
             WHERE p.document_id = d.id AND p.deleted_at IS NULL AND p.ocr_text LIKE ? ESCAPE '\\'
           )
         )
         ${folderClause}
       ORDER BY ${ORDER_BY[sort]}`,
      ...params,
    );
    return rows.map(toDocument);
  });

export const renameDocument = (id: string, title: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      'UPDATE documents SET title = ?, updated_at = ?, sync_rev = sync_rev + 1 WHERE id = ?',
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

/** Puts a document into the Vault (hidden from the library) or takes it out again. */
export const setLocked = (id: string, locked: boolean): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync('UPDATE documents SET is_locked = ?, sync_rev = sync_rev + 1 WHERE id = ?', locked ? 1 : 0, id);
  });

/** Documents in the Vault, most recently changed first. */
export const listVaultDocuments = (): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<DocumentRow>(
      'SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 1 ORDER BY updated_at DESC',
    );
    return rows.map(toDocument);
  });

/** Days a document stays in the trash before it is deleted for good. */
export const TRASH_DAYS = 30;

/** Moves documents to the trash: hidden from the library, files kept, restorable. */
export const trashDocuments = (ids: readonly string[]): Promise<void> =>
  guard(async () => {
    if (ids.length === 0) return;
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      for (const id of ids) {
        await db.runAsync('UPDATE documents SET trashed_at = ?, sync_rev = sync_rev + 1 WHERE id = ? AND deleted_at IS NULL', now, id);
      }
    });
  });

/** Brings documents back from the trash to where they were. */
export const restoreDocuments = (ids: readonly string[]): Promise<void> =>
  guard(async () => {
    if (ids.length === 0) return;
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      for (const id of ids) {
        // Its folder may have been deleted meanwhile: then it returns to the library root.
        await db.runAsync(
          `UPDATE documents SET trashed_at = NULL, updated_at = ?, sync_rev = sync_rev + 1,
             folder_id = CASE WHEN folder_id IN (SELECT id FROM folders WHERE deleted_at IS NULL) THEN folder_id ELSE NULL END
           WHERE id = ?`,
          now,
          id,
        );
      }
    });
  });

/** Documents in the trash, most recently trashed first. */
export const listTrashedDocuments = (): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<DocumentRow>(
      'SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NOT NULL ORDER BY trashed_at DESC',
    );
    return rows.map(toDocument);
  });

/** Ids of trashed documents older than TRASH_DAYS (to be deleted for good). */
export const listExpiredTrash = (): Promise<string[]> =>
  guard(async () => {
    const db = await getDb();
    const cutoff = new Date(Date.now() - TRASH_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const rows = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM documents WHERE deleted_at IS NULL AND trashed_at IS NOT NULL AND trashed_at < ?',
      cutoff,
    );
    return rows.map((r) => r.id);
  });

/** Deletes for good: soft-deletes the document row (kept for sync) and removes its files. */
export const deleteDocument = (id: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      await db.runAsync('UPDATE pages SET deleted_at = ? WHERE document_id = ?', now, id);
      await db.runAsync(
        'UPDATE documents SET deleted_at = ?, updated_at = ?, sync_rev = sync_rev + 1 WHERE id = ?',
        now,
        now,
        id,
      );
    });
    deleteDocumentFiles(id);
  });

/** Favourite documents across the library, most recently changed first. */
export const listFavoriteDocuments = (limit = 20): Promise<DocumentRecord[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<DocumentRow>(
      'SELECT * FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 0 AND is_favorite = 1 ORDER BY updated_at DESC LIMIT ?',
      limit,
    );
    return rows.map(toDocument);
  });

/** Marks or unmarks a document as favourite. updated_at is kept: starring is not an edit. */
export const setFavorite = (id: string, favorite: boolean): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync('UPDATE documents SET is_favorite = ? WHERE id = ?', favorite ? 1 : 0, id);
  });

/** Moves several documents to one folder (null = library root) in a single transaction. */
export const moveDocuments = (ids: readonly string[], folderId: string | null): Promise<void> =>
  guard(async () => {
    if (ids.length === 0) return;
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      for (const id of ids) {
        await db.runAsync(
          'UPDATE documents SET folder_id = ?, updated_at = ? WHERE id = ?',
          folderId,
          now,
          id,
        );
      }
    });
  });

/** Soft-deletes several documents in one transaction, then removes their files. */
export const deleteDocuments = (ids: readonly string[]): Promise<void> =>
  guard(async () => {
    if (ids.length === 0) return;
    const db = await getDb();
    const now = nowIso();
    await db.withTransactionAsync(async () => {
      for (const id of ids) {
        await db.runAsync('UPDATE pages SET deleted_at = ? WHERE document_id = ?', now, id);
        await db.runAsync(
          'UPDATE documents SET deleted_at = ?, updated_at = ?, sync_rev = sync_rev + 1 WHERE id = ?',
          now,
          now,
          id,
        );
      }
    });
    // Files go only after the rows are committed, so a failed transaction loses nothing.
    // Every folder is attempted; the first file error is reported afterwards.
    let fileError: unknown = null;
    for (const id of ids) {
      try {
        deleteDocumentFiles(id);
      } catch (e) {
        fileError ??= e;
      }
    }
    if (fileError) throw fileError;
  });

export const getLibraryStats = (): Promise<LibraryStats> =>
  guard(async () => {
    const db = await getDb();
    const row = await db.getFirstAsync<LibraryStats>(
      `SELECT
         (SELECT COUNT(*) FROM documents WHERE deleted_at IS NULL AND trashed_at IS NULL AND is_locked = 0) AS documents,
         (SELECT COUNT(*) FROM pages p JOIN documents d ON d.id = p.document_id
           WHERE p.deleted_at IS NULL AND d.deleted_at IS NULL AND d.trashed_at IS NULL AND d.is_locked = 0) AS pages,
         (SELECT COUNT(*) FROM folders WHERE deleted_at IS NULL) AS folders`,
    );
    return row ?? { documents: 0, pages: 0, folders: 0 };
  });

/**
 * Removes the whole local library for good: every page, document (also trashed) and folder
 * row, then all document files. Used by "delete account", which must leave no data behind.
 */
export const wipeLibrary = (): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM documents');
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM pages');
      await db.runAsync('DELETE FROM documents');
      await db.runAsync('DELETE FROM folders');
    });
    for (const row of rows) deleteDocumentFiles(row.id);
    clearLibraryDir(); // also files of rows that were already gone
  });
