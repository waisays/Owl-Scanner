// database.ts - Opens the single SQLite database and runs pending migrations.
// Every repository calls getDb(); the first call opens and migrates, later calls reuse
// the same promise so concurrent callers never open the database twice.
import * as SQLite from 'expo-sqlite';
import { AppError } from '../utils/errors';
import { MIGRATIONS } from './schema';

const DB_NAME = 'owl-scanner.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let version = current; version < MIGRATIONS.length; version++) {
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync(MIGRATIONS[version]);
      // PRAGMA does not accept bound parameters; the value is our own integer.
      await txn.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  await migrate(db);
  return db;
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = open().catch((e: unknown) => {
      dbPromise = null; // allow a retry after a failed open
      throw new AppError('errors.database', e);
    });
  }
  return dbPromise;
}
