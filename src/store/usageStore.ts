// usageStore.ts - Today's task counter for the signed-in account, persisted on the device.
//   canStart()  may a new processing task begin? (free tasks left, or Pro)
//   record()    a task produced its result: count it locally, then report it to the server
//   flush()     reports tasks done offline, one request per task, while the day lasts
//   refresh()   reads the server counter (Account screen, app start)
// Rules live in src/services/usage.ts; the server hook stays the source of truth.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { ApiError } from '../services/api';
import * as auth from '../services/auth';
import {
  applyConsume,
  canStartTask,
  consumeRemote,
  emptyUsage,
  normalize,
  remainingTasks,
  utcDay,
  type UsageState,
} from '../services/usage';
import { isPlanPro } from '../services/session';
import { logError } from '../utils/errors';
import { useAuthStore } from './authStore';
import { useSettingsStore } from './settingsStore';

type UsageStore = UsageState & {
  canStart: () => boolean;
  /** Free tasks left today, null = unlimited. */
  remaining: () => number | null;
  isPro: () => boolean;
  record: () => Promise<void>;
  flush: () => Promise<void>;
  refresh: () => Promise<void>;
};

/** Current account and token (null when signed out). */
const account = () => {
  const session = useAuthStore.getState().session;
  return { userId: session?.user.id ?? null, token: session?.token ?? null, planPro: isPlanPro(session?.user) };
};

let flushing = false;

export const useUsageStore = create<UsageStore>()(
  persist(
    (set, get) => {
      /** State for the current account and UTC day (resets after midnight or an account change). */
      const current = (): UsageState => {
        const s = get();
        const next = normalize(
          { userId: s.userId, day: s.day, used: s.used, unsent: s.unsent, pro: s.pro },
          account().userId,
          Date.now(),
        );
        if (next.userId !== s.userId || next.day !== s.day) set(next);
        return next;
      };

      return {
        ...emptyUsage(null, utcDay(Date.now())),

        // DEV only: the simulate-Pro switch (Settings) never works in a release build.
        isPro: () => current().pro || account().planPro || (__DEV__ && useSettingsStore.getState().devSimulatePro),
        canStart: () => canStartTask(current(), get().isPro()),
        remaining: () => remainingTasks(current(), get().isPro()),

        record: async () => {
          const s = current();
          set({ used: s.used + 1, unsent: s.unsent + 1 });
          await get().flush();
        },

        flush: async () => {
          if (flushing) return;
          flushing = true;
          try {
            for (;;) {
              const s = current();
              const { token } = account();
              if (!token || s.unsent <= 0) return;
              const result = await consumeRemote(token);
              // The account may have changed while the request was running.
              if (account().userId !== s.userId) return;
              set(applyConsume(current(), result));
            }
          } catch (e) {
            // Offline or server trouble: unsent tasks stay and are reported next time.
            logError('usage.flush', e instanceof ApiError ? e.kind : e);
          } finally {
            flushing = false;
          }
        },

        refresh: async () => {
          await get().flush();
          const { token, userId } = account();
          if (!token) return;
          try {
            const usage = await auth.fetchUsage(token);
            if (!usage || account().userId !== userId) return;
            const s = current();
            // Tasks still unsent are not on the server yet.
            set({ used: usage.count + s.unsent, pro: usage.pro });
          } catch (e) {
            logError('usage.refresh', e instanceof ApiError ? e.kind : e);
          }
        },
      };
    },
    {
      name: 'owl-usage',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ userId: s.userId, day: s.day, used: s.used, unsent: s.unsent, pro: s.pro }),
    },
  ),
);
