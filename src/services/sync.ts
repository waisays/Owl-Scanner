// sync.ts - Keeps the cloud copy of the user's documents (title, kind, page count,
// recognised text; page images stay on the phone) on the Owl Scanner server up to date.
// Offline first: everything is saved locally and queued (db/sync.ts); this module uploads
// the queue with retries (services/syncEngine.ts) whenever the app is signed in:
//   - at start, when the app returns to the foreground, and every minute while open;
//   - one run at a time; failed documents wait a growing pause before the next try.
// An expired session stops the run and asks authStore for a new token. If a different
// account signs in on this phone, all documents are uploaded again for that account.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { listDueSync, markSyncFailed, markSynced, resetSyncState } from '../db/sync';
import { useAuthStore } from '../store/authStore';
import { useUsageStore } from '../store/usageStore';
import { logError } from '../utils/errors';
import { ApiError, apiRequest } from './api';
import { runSyncOnce, type RemoteDocument, type SyncOutcome, type SyncRemote, type SyncStore } from './syncEngine';

const RECORDS = '/api/collections/documents/records';
const OWNER_KEY = 'owl-sync-owner';
const INTERVAL_MS = 60 * 1000;

const store: SyncStore = { listDue: listDueSync, markSynced, markFailed: markSyncFailed };

/** PocketBase calls for the signed-in user's `documents` records. */
export function pocketBaseRemote(token: string, ownerId: string): SyncRemote {
  return {
    create: async (doc: RemoteDocument) => {
      const record = await apiRequest<{ id?: unknown }>(RECORDS, { method: 'POST', token, body: { ...doc, owner: ownerId } });
      if (typeof record?.id !== 'string') throw new ApiError('server');
      return record.id;
    },
    update: async (remoteId, doc) => {
      await apiRequest(`${RECORDS}/${encodeURIComponent(remoteId)}`, { method: 'PATCH', token, body: doc });
    },
    remove: async (remoteId) => {
      await apiRequest(`${RECORDS}/${encodeURIComponent(remoteId)}`, { method: 'DELETE', token });
    },
  };
}

/** Links the local cloud-copy state to the signed-in account (reset on account change). */
async function ensureOwner(userId: string): Promise<void> {
  const previous = await AsyncStorage.getItem(OWNER_KEY);
  if (previous === userId) return;
  // First sign-in or another account: every document uploads again for this account.
  if (previous !== null) await resetSyncState();
  await AsyncStorage.setItem(OWNER_KEY, userId);
}

/** Forgets which account the cloud copy belongs to (after the account was deleted). */
export async function forgetSyncOwner(): Promise<void> {
  await AsyncStorage.removeItem(OWNER_KEY);
}

let running: Promise<SyncOutcome | null> | null = null;

/**
 * Uploads the waiting documents now. Resolves null when nobody is signed in (or the email
 * is not confirmed yet). Never rejects; problems are logged and retried later.
 */
export function syncNow(): Promise<SyncOutcome | null> {
  running ??= (async () => {
    const session = useAuthStore.getState().session;
    if (!session || !session.user.verified) return null;
    try {
      await ensureOwner(session.user.id);
      const outcome = await runSyncOnce(store, pocketBaseRemote(session.token, session.user.id));
      // A rejected token: renew it (or sign out if the account is gone); the next run retries.
      if (outcome.stoppedBy === 'auth') void useAuthStore.getState().refresh(true);
      return outcome;
    } catch (e) {
      logError('sync.run', e);
      return null;
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

/**
 * Runs the upload at start, on return to the foreground and every minute while open.
 * The same moments report tasks done offline (store/usageStore); start also reads the
 * server's task counter.
 */
export function useCloudSync(): void {
  const userId = useAuthStore((s) => (s.session?.user.verified ? s.session.user.id : null));
  useEffect(() => {
    if (!userId) return;
    const tick = () => {
      void syncNow();
      // Free users also re-read their plan: a purchase may have reached the server meanwhile.
      const usage = useUsageStore.getState();
      void (usage.isPro() ? usage.flush() : usage.refresh());
    };
    void syncNow();
    void useUsageStore.getState().refresh();
    let timer: ReturnType<typeof setInterval> | null = setInterval(tick, INTERVAL_MS);
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        tick();
        timer ??= setInterval(tick, INTERVAL_MS);
      } else if (timer) {
        // No uploads in the background: the OS may stop the app at any moment there.
        clearInterval(timer);
        timer = null;
      }
    });
    return () => {
      sub.remove();
      if (timer) clearInterval(timer);
    };
  }, [userId]);
}
