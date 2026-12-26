// accountDeletion.ts - "Delete account" from start to end, in the order that never leaves
// a half-deleted state the user cannot recover from:
//   1. the server deletes the account (password checked first; documents, usage and
//      entitlements go with it by cascade). If this fails, NOTHING local is touched.
//   2. every local document, folder, file the QR history and saved signatures are removed.
//   3. the session ends with the "account deleted" notice, even when step 2 failed (the
//      account no longer exists), and the caller tells the user about the local failure.
import { wipeLibrary } from '../db/documents';
import { useAuthStore } from '../store/authStore';
import { useCodeHistoryStore } from '../store/codeHistoryStore';
import { useLibraryStore } from '../store/libraryStore';
import { useSignatureStore } from '../store/signatureStore';
import { logError } from '../utils/errors';
import * as auth from './auth';
import type { Session } from './session';
import { forgetSyncOwner } from './sync';

export type DeletionResult =
  | { ok: true; localWipe: 'done' | 'failed' }
  /** The server refused or was unreachable; the account and all data are unchanged. */
  | { ok: false; error: unknown };

export async function deleteAccountEverywhere(session: Session, password: string): Promise<DeletionResult> {
  try {
    await auth.deleteAccount(session, password);
  } catch (error) {
    return { ok: false, error };
  }
  let localWipe: 'done' | 'failed' = 'done';
  try {
    await wipeLibrary();
    useCodeHistoryStore.getState().clear();
    useSignatureStore.getState().clear();
    await forgetSyncOwner();
    await useLibraryStore.getState().refresh();
  } catch (e) {
    logError('account.wipe', e);
    localWipe = 'failed';
  }
  await useAuthStore.getState().logout('accountDeleted');
  return { ok: true, localWipe };
}
