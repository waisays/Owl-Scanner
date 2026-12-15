// syncEngine.test.ts - Cloud copy queue with retries (src/services/syncEngine.ts), run
// against an in-memory queue and a fake server: creates, updates, deletes, growing
// pauses after failures, stopping when offline or the session expired, and recovery.
import { ApiError, type ApiErrorKind } from '../src/services/api';
import {
  REMOTE_TEXT_MAX,
  REMOTE_TITLE_MAX,
  retryDelayMs,
  RETRY_BASE_MS,
  RETRY_MAX_MS,
  runSyncOnce,
  toRemoteDocument,
  type RemoteDocument,
  type SyncItem,
  type SyncRemote,
  type SyncStore,
} from '../src/services/syncEngine';

type Row = SyncItem & { syncedRev: number; nextAt: string | null; error: string | null };

/** In-memory version of db/sync.ts with the same "due" rule. */
function memoryStore(rows: Row[]): SyncStore & { rows: Row[] } {
  return {
    rows,
    listDue: async (nowIso, limit) =>
      rows
        .filter((r) => r.rev > r.syncedRev && (r.nextAt === null || r.nextAt <= nowIso))
        .sort((a, b) => a.attempts - b.attempts)
        .slice(0, limit)
        .map((r) => ({ ...r })),
    markSynced: async (id, rev, remoteId) => {
      const r = rows.find((x) => x.id === id)!;
      r.syncedRev = Math.max(r.syncedRev, rev);
      r.remoteId = remoteId;
      r.attempts = 0;
      r.nextAt = null;
      r.error = null;
    },
    markFailed: async (id, attempts, nextAt, error) => {
      const r = rows.find((x) => x.id === id)!;
      r.attempts = attempts;
      r.nextAt = nextAt;
      r.error = error;
    },
  };
}

/** Fake PocketBase: records by id, plus an optional failure for the next calls. */
function fakeServer() {
  const records = new Map<string, RemoteDocument>();
  let nextId = 1;
  let failWith: ApiErrorKind | null = null;
  const calls: string[] = [];
  const check = () => {
    if (failWith) throw new ApiError(failWith);
  };
  const remote: SyncRemote = {
    create: async (doc) => {
      calls.push('create');
      check();
      const id = `r${nextId++}`;
      records.set(id, doc);
      return id;
    },
    update: async (id, doc) => {
      calls.push(`update ${id}`);
      check();
      if (!records.has(id)) throw new ApiError('notFound', 404);
      records.set(id, doc);
    },
    remove: async (id) => {
      calls.push(`remove ${id}`);
      check();
      if (!records.delete(id)) throw new ApiError('notFound', 404);
    },
  };
  return {
    remote,
    records,
    calls,
    fail: (kind: ApiErrorKind | null) => {
      failWith = kind;
    },
  };
}

const row = (id: string, extra: Partial<Row> = {}): Row => ({
  id,
  rev: 1,
  syncedRev: 0,
  remoteId: null,
  attempts: 0,
  removed: false,
  title: `Doc ${id}`,
  kind: 'scan',
  pages: 2,
  ocrText: 'hello',
  nextAt: null,
  error: null,
  ...extra,
});

const NOW = new Date('2026-12-15T10:00:00.000Z');
const at = (ms: number) => () => new Date(NOW.getTime() + ms);

describe('retry pauses', () => {
  it('start at 30 s, double, and stop growing at 6 h', () => {
    expect(retryDelayMs(1)).toBe(RETRY_BASE_MS);
    expect(retryDelayMs(2)).toBe(2 * RETRY_BASE_MS);
    expect(retryDelayMs(3)).toBe(4 * RETRY_BASE_MS);
    expect(retryDelayMs(50)).toBe(RETRY_MAX_MS);
    expect(retryDelayMs(1000)).toBe(RETRY_MAX_MS);
  });
});

describe('payload', () => {
  it('respects the server limits', () => {
    const doc = toRemoteDocument(row('a', { title: 'x'.repeat(500), ocrText: 'y'.repeat(REMOTE_TEXT_MAX + 10) }));
    expect(doc.title).toHaveLength(REMOTE_TITLE_MAX);
    expect(doc.ocr_text).toHaveLength(REMOTE_TEXT_MAX);
    expect(toRemoteDocument(row('b', { title: '   ' })).title).toBe('-');
  });
});

describe('runSyncOnce', () => {
  it('creates, then updates the same cloud record', async () => {
    const store = memoryStore([row('a')]);
    const server = fakeServer();
    expect(await runSyncOnce(store, server.remote, at(0))).toEqual({ synced: 1, failed: 0, stoppedBy: null });
    expect(store.rows[0].remoteId).toBe('r1');

    store.rows[0].rev = 2;
    store.rows[0].title = 'Renamed';
    await runSyncOnce(store, server.remote, at(0));
    expect(server.calls).toEqual(['create', 'update r1']);
    expect(server.records.get('r1')?.title).toBe('Renamed');
    expect(store.rows[0].syncedRev).toBe(2);
  });

  it('removes the cloud copy of deleted, trashed or Vault documents', async () => {
    const server = fakeServer();
    server.records.set('r9', toRemoteDocument(row('a')));
    const store = memoryStore([row('a', { remoteId: 'r9', removed: true, rev: 3, syncedRev: 2 })]);
    await runSyncOnce(store, server.remote, at(0));
    expect(server.records.has('r9')).toBe(false);
    expect(store.rows[0].remoteId).toBeNull();
  });

  it('never uploads a removed document that has no cloud copy', async () => {
    const server = fakeServer();
    const store = memoryStore([row('a', { removed: true })]);
    await runSyncOnce(store, server.remote, at(0));
    expect(server.calls).toEqual([]);
    expect(store.rows[0].syncedRev).toBe(1);
  });

  it('treats an already deleted cloud copy as done, and re-creates a vanished one', async () => {
    const server = fakeServer();
    const store = memoryStore([
      row('gone', { remoteId: 'missing', removed: true }),
      row('edit', { remoteId: 'missing2' }),
    ]);
    const outcome = await runSyncOnce(store, server.remote, at(0));
    expect(outcome).toEqual({ synced: 2, failed: 0, stoppedBy: null });
    expect(store.rows[1].remoteId).toBe('r1');
  });

  it('stops when offline, waits a growing pause, and recovers', async () => {
    const server = fakeServer();
    const store = memoryStore([row('a'), row('b')]);
    server.fail('offline');

    const first = await runSyncOnce(store, server.remote, at(0));
    expect(first).toEqual({ synced: 0, failed: 1, stoppedBy: 'offline' });
    expect(server.calls).toHaveLength(1); // the second document was not tried
    const failed = store.rows.find((r) => r.attempts === 1)!;
    expect(failed.nextAt).toBe(new Date(NOW.getTime() + RETRY_BASE_MS).toISOString());
    expect(failed.error).toBe('offline');

    // Still offline: the untried document fails, the failed one keeps its pause.
    await runSyncOnce(store, server.remote, at(1000));
    expect(store.rows.map((r) => r.attempts).sort()).toEqual([1, 1]);

    // A failure after the pause doubles it.
    await runSyncOnce(store, server.remote, at(RETRY_BASE_MS + 1000));
    const twice = store.rows.find((r) => r.attempts === 2)!;
    expect(twice.nextAt).toBe(new Date(NOW.getTime() + RETRY_BASE_MS + 1000 + 2 * RETRY_BASE_MS).toISOString());

    // Back online and after every pause: everything uploads and the counters reset.
    server.fail(null);
    const done = await runSyncOnce(store, server.remote, at(10 * RETRY_BASE_MS));
    expect(done).toEqual({ synced: 2, failed: 0, stoppedBy: null });
    expect(store.rows.every((r) => r.attempts === 0 && r.nextAt === null && r.remoteId !== null)).toBe(true);
  });

  it('stops on an expired session without counting a failure', async () => {
    const server = fakeServer();
    const store = memoryStore([row('a')]);
    server.fail('auth');
    expect(await runSyncOnce(store, server.remote, at(0))).toEqual({ synced: 0, failed: 0, stoppedBy: 'auth' });
    expect(store.rows[0]).toMatchObject({ attempts: 0, nextAt: null, syncedRev: 0 });
  });

  it('keeps going after a problem with a single document', async () => {
    const server = fakeServer();
    const store = memoryStore([row('bad'), row('good')]);
    const create = server.remote.create;
    server.remote.create = async (doc) => {
      if (doc.title === 'Doc bad') throw new ApiError('badRequest', 400);
      return create(doc);
    };
    const outcome = await runSyncOnce(store, server.remote, at(0));
    expect(outcome).toEqual({ synced: 1, failed: 1, stoppedBy: null });
    expect(store.rows.find((r) => r.id === 'bad')).toMatchObject({ attempts: 1, error: 'badRequest' });
  });

  it('stops when the server has no documents collection yet', async () => {
    const server = fakeServer();
    const store = memoryStore([row('a'), row('b')]);
    server.fail('notFound');
    expect(await runSyncOnce(store, server.remote, at(0))).toEqual({ synced: 0, failed: 1, stoppedBy: 'notFound' });
  });

  it('works through more documents than one batch', async () => {
    const server = fakeServer();
    const store = memoryStore(Array.from({ length: 60 }, (_, i) => row(`d${i}`)));
    const outcome = await runSyncOnce(store, server.remote, at(0));
    expect(outcome.synced).toBe(60);
    expect(server.records.size).toBe(60);
  });
});
