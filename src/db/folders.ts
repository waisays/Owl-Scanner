// folders.ts - Repository for folders. All queries skip soft-deleted rows.
import type { Folder, FolderWithCount } from '../types/models';
import { nowIso } from '../utils/dates';
import { createId } from '../utils/ids';
import { getDb, runTransaction } from './database';
import { guard } from './guard';

type FolderRow = {
  id: string;
  name: string;
  parent_id: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
  document_count?: number;
};

const toFolder = (r: FolderRow): Folder => ({
  id: r.id,
  name: r.name,
  parentId: r.parent_id,
  color: r.color,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const listFolders = (): Promise<FolderWithCount[]> =>
  guard(async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<FolderRow>(
      `SELECT f.*, (
         SELECT COUNT(*) FROM documents d WHERE d.folder_id = f.id AND d.deleted_at IS NULL AND d.trashed_at IS NULL AND d.is_locked = 0
       ) AS document_count
       FROM folders f
       WHERE f.deleted_at IS NULL
       ORDER BY f.name COLLATE NOCASE`,
    );
    return rows.map((r) => ({ ...toFolder(r), documentCount: r.document_count ?? 0 }));
  });

export const getFolder = (id: string): Promise<Folder | null> =>
  guard(async () => {
    const db = await getDb();
    const row = await db.getFirstAsync<FolderRow>(
      'SELECT * FROM folders WHERE id = ? AND deleted_at IS NULL',
      id,
    );
    return row ? toFolder(row) : null;
  });

export const createFolder =(name: string, parentId: string | null = null): Promise<Folder> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    const folder: Folder = {
      id: createId(),
      name: name.trim(),
      parentId,
      color: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.runAsync(
      'INSERT INTO folders (id, name, parent_id, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      folder.id,
      folder.name,
      folder.parentId,
      folder.color,
      folder.createdAt,
      folder.updatedAt,
    );
    return folder;
  });

export const renameFolder = (id: string, name: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      'UPDATE folders SET name = ?, updated_at = ? WHERE id = ?',
      name.trim(),
      nowIso(),
      id,
    );
  });

/** Soft-deletes a folder; its documents and sub-folders move up to the root. */
export const deleteFolder = (id: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    const now = nowIso();
    await runTransaction(db, async () => {
      await db.runAsync(
        'UPDATE documents SET folder_id = NULL, updated_at = ? WHERE folder_id = ?',
        now,
        id,
      );
      await db.runAsync(
        'UPDATE folders SET parent_id = NULL, updated_at = ? WHERE parent_id = ?',
        now,
        id,
      );
      await db.runAsync(
        'UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id = ?',
        now,
        now,
        id,
      );
    });
  });
