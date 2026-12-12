// settingsStore.ts - User preferences, persisted to AsyncStorage.
// `language` is null until the user picks one; the app then follows the device locale.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DocumentSort } from '../db/documents';
import type { Language } from '../i18n';
import type { TranslateLanguageCode } from '../services/translate';

export type ThemeMode = 'light' | 'dark' | 'system';
export type LibraryView = 'grid' | 'list';

type SettingsState = {
  /** null = Automatic: follow the phone's language (also when it changes later). */
  language: Language | null;

  hapticsEnabled: boolean;
  /** Order of document lists in the Library and folders. */
  documentSort: DocumentSort;
  /** Light is the default; 'system' follows the phone's dark mode setting. */
  themeMode: ThemeMode;
  /** Document lists as image grid or compact list. */
  libraryView: LibraryView;
  /** Last used translation pair, so the next translation starts there. */
  translateFrom: TranslateLanguageCode;
  translateTo: TranslateLanguageCode;
  /** true once the welcome slides were finished or skipped. */
  onboardingDone: boolean;
  /** Ask for fingerprint / screen lock when the app opens or returns after a while. */
  appLock: boolean;
  setLanguage: (language: Language | null) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setDocumentSort: (sort: DocumentSort) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setLibraryView: (view: LibraryView) => void;
  setTranslatePair: (from: TranslateLanguageCode, to: TranslateLanguageCode) => void;
  finishOnboarding: () => void;
  setAppLock: (enabled: boolean) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: null,
      hapticsEnabled: true,
      documentSort: 'updated',
      themeMode: 'light',
      libraryView: 'grid',
      translateFrom: 'de',
      translateTo: 'en',
      onboardingDone: false,
      appLock: false,
      setLanguage: (language) => set({ language }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setDocumentSort: (documentSort) => set({ documentSort }),
      setThemeMode: (themeMode) => set({ themeMode }),
      setLibraryView: (libraryView) => set({ libraryView }),
      setTranslatePair: (translateFrom, translateTo) => set({ translateFrom, translateTo }),
      finishOnboarding: () => set({ onboardingDone: true }),
      setAppLock: (appLock) => set({ appLock }),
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
        themeMode: s.themeMode,
        libraryView: s.libraryView,
        translateFrom: s.translateFrom,
        translateTo: s.translateTo,
        onboardingDone: s.onboardingDone,
        appLock: s.appLock,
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
