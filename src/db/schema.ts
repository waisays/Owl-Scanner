// schema.ts - Ordered SQLite migrations. Each entry upgrades the database by one version;
// the applied version is stored in `PRAGMA user_version`. Never edit a shipped migration:
// append a new one instead.

export const MIGRATIONS: readonly string[] = [
  // v1: folders, documents, pages
  `
  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    parent_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    color TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    synced_at TEXT
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY NOT NULL,
    folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    page_count INTEGER NOT NULL DEFAULT 0,
    thumbnail_uri TEXT,
    is_locked INTEGER NOT NULL DEFAULT 0,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    synced_at TEXT
  );

  CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY NOT NULL,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    image_uri TEXT NOT NULL,
    original_uri TEXT NOT NULL,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    filter TEXT NOT NULL DEFAULT 'original',
    rotation INTEGER NOT NULL DEFAULT 0,
    ocr_text TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    synced_at TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_documents_folder ON documents(folder_id);
  CREATE INDEX IF NOT EXISTS idx_documents_updated ON documents(updated_at);
  CREATE INDEX IF NOT EXISTS idx_pages_document ON pages(document_id, position);
  `,

  // v2: imported PDFs are kept as the original file; `kind` tells scans and PDFs apart.
  `
  ALTER TABLE documents ADD COLUMN kind TEXT NOT NULL DEFAULT 'scan';
  ALTER TABLE documents ADD COLUMN source_uri TEXT;
  `,

  // v3: trash. A trashed document keeps its files until it is restored or deleted for
  // good (by the user, or automatically after TRASH_DAYS).
  `
  ALTER TABLE documents ADD COLUMN trashed_at TEXT;
  CREATE INDEX IF NOT EXISTS idx_documents_trashed ON documents(trashed_at);
  `,

  // v4: cloud copy of document details (title, kind, page count, recognised text) on the
  // Owl Scanner server. Every change that matters for the copy raises sync_rev; a document
  // is waiting while sync_rev > synced_rev. Failed uploads wait sync_next_at (growing pause).
  // Existing documents start as waiting (sync_rev 1 > synced_rev 0).
  `
  ALTER TABLE documents ADD COLUMN remote_id TEXT;
  ALTER TABLE documents ADD COLUMN sync_rev INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE documents ADD COLUMN synced_rev INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE documents ADD COLUMN sync_attempts INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE documents ADD COLUMN sync_next_at TEXT;
  ALTER TABLE documents ADD COLUMN sync_error TEXT;
  `,
];
