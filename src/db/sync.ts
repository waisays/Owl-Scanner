// sync.ts (db) - The cloud-copy queue stored on the documents table (schema v4): a
// document waits while sync_rev > synced_rev. Used by services/sync.ts through the
// SyncStore shape of services/syncEngine.ts.
import type { SyncItem } from '../services/syncEngine';
import { getDb } from './database';
import { guard } from './guard';

type DueRow = {
  id: string;
  sync_rev: number;
  remote_id: string | null;
  sync_attempts: number;
  removed: number;
  title: string;
  kind: string;
  page_count: number;
  ocr_text: string | null;
};

/** Waiting documents whose retry pause is over; never-failed ones first. */
export const listDueSync = (nowIso: string, limit: number): Promise<SyncItem[]> =>
  guard(async () => {
    const db = await getDb();
    // The text of all live pages in page order, separated by a blank line.
    const rows = await db.getAllAsync<DueRow>(
      `SELECT d.id, d.sync_rev, d.remote_id, d.sync_attempts, d.title, d.kind, d.page_count,
         (d.deleted_at IS NOT NULL OR d.trashed_at IS NOT NULL OR d.is_locked = 1) AS removed,
         (SELECT group_concat(t, char(10) || char(10)) FROM (
            SELECT p.ocr_text AS t FROM pages p
            WHERE p.document_id = d.id AND p.deleted_at IS NULL AND p.ocr_text IS NOT NULL AND p.ocr_text <> ''
            ORDER BY p.position)) AS ocr_text
       FROM documents d
       WHERE d.sync_rev > d.synced_rev AND (d.sync_next_at IS NULL OR d.sync_next_at <= ?)
       ORDER BY d.sync_attempts, d.updated_at
       LIMIT ?`,
      nowIso,
      limit,
    );
    return rows.map((r) => ({
      id: r.id,
      rev: r.sync_rev,
      remoteId: r.remote_id,
      attempts: r.sync_attempts,
      removed: r.removed === 1,
      title: r.title,
      kind: r.kind === 'pdf' ? 'pdf' : 'scan',
      pages: r.page_count,
      ocrText: r.ocr_text ?? '',
    }));
  });

/** Records an upload of revision `rev`; later local changes keep the document waiting. */
export const markSynced = (id: string, rev: number, remoteId: string | null): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      `UPDATE documents SET synced_rev = MAX(synced_rev, ?), remote_id = ?, sync_attempts = 0,
         sync_next_at = NULL, sync_error = NULL WHERE id = ?`,
      rev,
      remoteId,
      id,
    );
  });

export const markSyncFailed = (id: string, attempts: number, nextAtIso: string, error: string): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      'UPDATE documents SET sync_attempts = ?, sync_next_at = ?, sync_error = ? WHERE id = ?',
      attempts,
      nextAtIso,
      error,
      id,
    );
  });

export type SyncCounts = {
  /** Documents waiting for upload (also those in a retry pause). */
  pending: number;
  /** Of those, how many failed at least once. */
  failing: number;
};

export const getSyncCounts = (): Promise<SyncCounts> =>
  guard(async () => {
    const db = await getDb();
    // Removed documents without a cloud copy need no upload, so they are not counted.
    const row = await db.getFirstAsync<SyncCounts>(
      `SELECT COUNT(*) AS pending, COALESCE(SUM(sync_attempts > 0), 0) AS failing FROM documents
       WHERE sync_rev > synced_rev
         AND NOT (remote_id IS NULL AND (deleted_at IS NOT NULL OR trashed_at IS NOT NULL OR is_locked = 1))`,
    );
    return row ?? { pending: 0, failing: 0 };
  });

/**
 * Forgets every cloud copy link, so all documents upload again. Used when a different
 * account signs in on this phone: the old account's record ids are not theirs.
 */
export const resetSyncState = (): Promise<void> =>
  guard(async () => {
    const db = await getDb();
    await db.runAsync(
      'UPDATE documents SET remote_id = NULL, synced_rev = 0, sync_rev = MAX(sync_rev, 1), sync_attempts = 0, sync_next_at = NULL, sync_error = NULL',
    );
  });
