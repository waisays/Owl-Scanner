// paths.ts - Where Owl Scanner keeps files on the device.
//   <documents>/owl/docs/<documentId>/   page images of one document (persistent)
//   <cache>/owl-tmp/                     scratch files (safe to clear at any time)
import { Directory, File, Paths } from 'expo-file-system';
import { AppError } from './errors';
import { isWeb } from './runtime';

const ROOT = 'owl';

export const libraryDir = (): Directory => new Directory(Paths.document, ROOT, 'docs');
export const documentDir = (documentId: string): Directory =>
  new Directory(libraryDir(), documentId);
export const tempDir = (): Directory => new Directory(Paths.cache, 'owl-tmp');
/** Unsaved captured pages waiting in the scan review screen. */
export const draftDir = (): Directory => new Directory(tempDir(), 'draft');
/** Intermediate images of the page editor (undo steps). */
export const editDir = (): Directory => new Directory(tempDir(), 'edit');

/** Native scanners sometimes return bare paths; image and file APIs want file:// URIs. */
export function toFileUri(pathOrUri: string): string {
  return /^[a-z]+:\/\//i.test(pathOrUri) ? pathOrUri : `file://${pathOrUri}`;
}

/** Deletes one file, ignoring files that are already gone. */
export function deleteFileQuietly(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Nothing useful to do: a leftover file only costs a little space.
  }
}

/** Creates a directory (and parents) if it does not exist yet. */
export function ensureDir(dir: Directory): Directory {
  try {
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    return dir;
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
}

/** Makes sure the base folders exist. Called once at startup. */
export function ensureBaseDirs(): void {
  // expo-file-system has no web implementation; the browser preview keeps no files.
  if (isWeb) return;
  ensureDir(libraryDir());
  ensureDir(tempDir());
}

/** Deletes all files of one document. Missing folders are ignored. */
export function deleteDocumentFiles(documentId: string): void {
  try {
    const dir = documentDir(documentId);
    if (dir.exists) dir.delete();
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
}

/** Empties the scratch folder and recreates it. */
export function clearTempDir(): void {
  try {
    const dir = tempDir();
    if (dir.exists) dir.delete();
    ensureDir(dir);
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
}

/** Total bytes of all files below a directory (recursive). */
export function directorySize(dir: Directory): number {
  if (!dir.exists) return 0;
  let total = 0;
  for (const entry of dir.list()) {
    if (entry instanceof File) total += entry.size ?? 0;
    else total += directorySize(entry);
  }
  return total;
}

/** Human readable size like "3.4 MB". */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
