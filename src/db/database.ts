// database.ts - Opens the single SQLite database and runs pending migrations.
// Every repository calls getDb(); the first call opens and migrates, later calls reuse
// the same promise so concurrent callers never open the database twice.
import * as SQLite from 'expo-sqlite';
import { AppError } from '../utils/errors';
import { isWeb } from '../utils/runtime';
import { MIGRATIONS } from './schema';

const DB_NAME = 'owl-scanner.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version++) {
    // PRAGMA does not accept bound parameters; the value is our own integer.
    const sql = `${MIGRATIONS[version]}\nPRAGMA user_version = ${version + 1};`;
    if (isWeb) {
      // The browser preview's SQLite has no exclusive transactions (they hang there).
      await db.withTransactionAsync(() => db.execAsync(sql));
    } else {
      await db.withExclusiveTransactionAsync((txn) => txn.execAsync(sql));
    }
  }
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  // WAL is for the on-device database; the browser's OPFS storage does not need it.
  await db.execAsync(isWeb ? 'PRAGMA foreign_keys = ON;' : 'PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db);
  return db;
}

// In the browser preview, SQLite runs in a worker on OPFS storage. Some browsers or
// private windows never finish opening it, so give up after a while instead of hanging.
const WEB_OPEN_TIMEOUT_MS = 8000;

function withWebTimeout<T>(task: Promise<T>): Promise<T> {
  if (!isWeb) return task;
  return Promise.race([
    task,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error('SQLite did not open in the browser')), WEB_OPEN_TIMEOUT_MS);
    }),
  ]);
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = withWebTimeout(open()).catch((e: unknown) => {
      dbPromise = null; // allow a retry after a failed open
      throw new AppError('errors.database', e);
    });
  }
  return dbPromise;
}

// All transactions share one connection, where SQLite allows only one at a time. A second
// BEGIN would fail and its ROLLBACK would cancel the first one, so they run one after another.
let transactions: Promise<unknown> = Promise.resolve();

/** Runs `task` in a transaction, after every earlier one has finished. Do not nest. */
export function runTransaction(db: SQLite.SQLiteDatabase, task: () => Promise<void>): Promise<void> {
  const run = transactions.then(() => db.withTransactionAsync(task));
  transactions = run.catch(() => undefined); // a failed one must not block the next
  return run;
}
