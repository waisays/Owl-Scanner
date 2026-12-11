// settingsStore.ts - User preferences, persisted to AsyncStorage.
// `language` is null until the user picks one; the app then follows the device locale.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DocumentSort } from '../db/documents';
import type { Language } from '../i18n';

type SettingsState = {
  language: Language | null;
  hapticsEnabled: boolean;
  /** Order of document lists in the Library and folders. */
  documentSort: DocumentSort;
  setLanguage: (language: Language) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setDocumentSort: (sort: DocumentSort) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: null,
      hapticsEnabled: true,
      documentSort: 'updated',
      setLanguage: (language) => set({ language }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setDocumentSort: (documentSort) => set({ documentSort }),
    }),
    {
      name: 'owl-settings',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      // Fields missing from older saved data fall back to the defaults above (shallow merge).
      partialize: (s) => ({
        language: s.language,
        hapticsEnabled: s.hapticsEnabled,
        documentSort: s.documentSort,
      }),
    },
  ),
);

/** Resolves once persisted settings are loaded from disk. */
export function waitForSettingsHydration(): Promise<void> {
  if (useSettingsStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useSettingsStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
