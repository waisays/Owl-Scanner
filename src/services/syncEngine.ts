// syncEngine.ts - The retry logic of the cloud copy, free of storage and network details so
// it is fully unit-tested (__tests__/syncEngine.test.ts). src/services/sync.ts plugs in the
// SQLite queue (db/sync.ts) and the PocketBase API.
//
// The queue: every document whose local revision is newer than the last uploaded one.
// One run takes the documents that are due and, per document:
//   - removed locally (deleted for good, in the trash, or in the Vault) -> delete the cloud
//     copy if there is one (the Vault never leaves the phone);
//   - otherwise create the cloud copy, or update it (re-created if it vanished on the server).
// Errors:
//   - connection problems, server errors, rate limits: this document waits a growing pause
//     (30 s, 1 min, 2 min ... at most 6 h) and the run stops, as the next ones would fail too;
//   - expired session (auth): the run stops without counting a failure; the session refresh
//     in authStore handles it, and the documents are retried with the new token;
//   - problems with one document (validation, forbidden): it waits the pause, the run goes on.
import { ApiError, type ApiErrorKind } from './api';

export type SyncItem = {
  id: string;
  /** Local revision this snapshot belongs to. */
  rev: number;
  remoteId: string | null;
  /** Failed attempts so far (0 = never failed). */
  attempts: number;
  /** Deleted, in the trash or in the Vault: the cloud copy must go. */
  removed: boolean;
  title: string;
  kind: 'scan' | 'pdf';
  pages: number;
  ocrText: string;
};

/** Body of a PocketBase `documents` record (backend/schema.md), without the owner. */
export type RemoteDocument = { title: string; kind: 'scan' | 'pdf'; pages: number; ocr_text: string };

export type SyncStore = {
  /** Waiting documents whose pause is over, oldest failures last. */
  listDue: (nowIso: string, limit: number) => Promise<SyncItem[]>;
  /** The snapshot of `rev` is on the server (remoteId null = no cloud copy any more). */
  markSynced: (id: string, rev: number, remoteId: string | null) => Promise<void>;
  markFailed: (id: string, attempts: number, nextAtIso: string, error: string) => Promise<void>;
};

export type SyncRemote = {
  /** Creates the cloud copy and returns its record id. */
  create: (doc: RemoteDocument) => Promise<string>;
  update: (remoteId: string, doc: RemoteDocument) => Promise<void>;
  remove: (remoteId: string) => Promise<void>;
};

export type SyncOutcome = {
  synced: number;
  failed: number;
  /** Why the run ended early, or null when every due document was handled. */
  stoppedBy: ApiErrorKind | null;
};

/** Server limits of the `documents` collection (backend/pb_schema.json). */
export const REMOTE_TITLE_MAX = 200;
export const REMOTE_TEXT_MAX = 500000;

export const RETRY_BASE_MS = 30 * 1000;
export const RETRY_MAX_MS = 6 * 60 * 60 * 1000;

/** Pause before the next try after `attempts` failures: 30 s doubling, at most 6 h. */
export function retryDelayMs(attempts: number): number {
  const exponent = Math.min(Math.max(0, attempts - 1), 20); // 2^20 already exceeds the cap
  return Math.min(RETRY_BASE_MS * 2 ** exponent, RETRY_MAX_MS);
}

/** Error kinds after which the rest of the run would fail as well. */
const STOP_KINDS: ReadonlySet<ApiErrorKind> = new Set<ApiErrorKind>([
  'offline',
  'timeout',
  'notConfigured',
  'server',
  'rateLimit',
  'auth',
  // Only create() can still fail with 404 here (pushItem handles it for update/remove):
  // the `documents` collection is missing because the backend setup has not run yet.
  'notFound',
]);

export function toRemoteDocument(item: SyncItem): RemoteDocument {
  return {
    title: item.title.trim().slice(0, REMOTE_TITLE_MAX) || '-',
    kind: item.kind,
    pages: Math.max(0, Math.round(item.pages)),
    ocr_text: item.ocrText.slice(0, REMOTE_TEXT_MAX),
  };
}

/** Uploads one document; returns the cloud record id afterwards (null = none). */
async function pushItem(item: SyncItem, remote: SyncRemote): Promise<string | null> {
  if (item.removed) {
    if (item.remoteId) {
      try {
        await remote.remove(item.remoteId);
      } catch (e) {
        // Already gone on the server: that is the wanted result.
        if (!(e instanceof ApiError && e.kind === 'notFound')) throw e;
      }
    }
    return null;
  }
  const doc = toRemoteDocument(item);
  if (item.remoteId) {
    try {
      await remote.update(item.remoteId, doc);
      return item.remoteId;
    } catch (e) {
      // Deleted on the server (e.g. from another phone): upload it again.
      if (!(e instanceof ApiError && e.kind === 'notFound')) throw e;
    }
  }
  return remote.create(doc);
}

const BATCH = 25;
const MAX_BATCHES = 8;

/** Handles every due document once (in batches). Never throws for upload problems. */
export async function runSyncOnce(store: SyncStore, remote: SyncRemote, now: () => Date = () => new Date()): Promise<SyncOutcome> {
  const outcome: SyncOutcome = { synced: 0, failed: 0, stoppedBy: null };
  const seen = new Set<string>();
  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    // Documents handled in this run are skipped, even if they changed again meanwhile.
    const due = (await store.listDue(now().toISOString(), BATCH)).filter((item) => !seen.has(item.id));
    if (due.length === 0) break;
    for (const item of due) {
      seen.add(item.id);
      try {
        const remoteId = await pushItem(item, remote);
        await store.markSynced(item.id, item.rev, remoteId);
        outcome.synced++;
      } catch (e) {
        const kind: ApiErrorKind | 'unknown' = e instanceof ApiError ? e.kind : 'unknown';
        if (kind === 'auth') {
          outcome.stoppedBy = 'auth';
          return outcome;
        }
        const attempts = item.attempts + 1;
        const nextAt = new Date(now().getTime() + retryDelayMs(attempts)).toISOString();
        await store.markFailed(item.id, attempts, nextAt, kind);
        outcome.failed++;
        if (kind !== 'unknown' && STOP_KINDS.has(kind)) {
          outcome.stoppedBy = kind;
          return outcome;
        }
      }
    }
    if (due.length < BATCH) break;
  }
  return outcome;
}
