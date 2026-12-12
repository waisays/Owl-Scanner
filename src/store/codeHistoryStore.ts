// codeHistoryStore.ts - The last codes the user read (newest first, at most 50), saved
// on the device with AsyncStorage so they survive restarts. Nothing leaves the phone.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

const MAX_ENTRIES = 50;

export type CodeHistoryEntry = { id: number; data: string; format: string; at: string };

type CodeHistoryState = {
  entries: CodeHistoryEntry[];
  add: (data: string, format: string) => void;
  remove: (id: number) => void;
  clear: () => void;
};

export const useCodeHistoryStore = create<CodeHistoryState>()(
  persist(
    (set) => ({
      entries: [],
      // Reading the same code again moves it to the top instead of adding a duplicate.
      add: (data, format) =>
        set((s) => ({
          entries: [
            { id: Date.now(), data, format, at: new Date().toISOString() },
            ...s.entries.filter((e) => e.data !== data),
          ].slice(0, MAX_ENTRIES),
        })),
      remove: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
      clear: () => set({ entries: [] }),
    }),
    { name: 'owl-code-history', version: 1, storage: createJSONStorage(() => AsyncStorage) },
  ),
);
