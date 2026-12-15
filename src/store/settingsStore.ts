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
  /**
   * Last used translation pair, so the next translation starts there. null = not chosen
   * yet: the Translate screen then starts with a pair based on the app language
   * (services/languageDefaults.ts).
   */
  translateFrom: TranslateLanguageCode | null;
  translateTo: TranslateLanguageCode | null;
  /** true once the welcome slides were finished or skipped. */
  onboardingDone: boolean;
  /** Ask for fingerprint / screen lock when the app opens or returns after a while. */
  appLock: boolean;
  /** Find and straighten the page in photos taken with our camera or imported (not ML Kit scans). */
  autoCrop: boolean;
  /** Development builds only: act as Owl Pro without buying (ignored in release builds). */
  devSimulatePro: boolean;
  setLanguage: (language: Language | null) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setDocumentSort: (sort: DocumentSort) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setLibraryView: (view: LibraryView) => void;
  setTranslatePair: (from: TranslateLanguageCode, to: TranslateLanguageCode) => void;
  finishOnboarding: () => void;
  setAppLock: (enabled: boolean) => void;
  setDevSimulatePro: (enabled: boolean) => void;
  setAutoCrop: (enabled: boolean) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      language: null,
      hapticsEnabled: true,
      documentSort: 'updated',
      themeMode: 'light',
      libraryView: 'grid',
      translateFrom: null,
      translateTo: null,
      onboardingDone: false,
      appLock: false,
      devSimulatePro: false,
      autoCrop: true,
      setLanguage: (language) => set({ language }),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      setDocumentSort: (documentSort) => set({ documentSort }),
      setThemeMode: (themeMode) => set({ themeMode }),
      setLibraryView: (libraryView) => set({ libraryView }),
      setTranslatePair: (translateFrom, translateTo) => set({ translateFrom, translateTo }),
      finishOnboarding: () => set({ onboardingDone: true }),
      setAppLock: (appLock) => set({ appLock }),
      setDevSimulatePro: (devSimulatePro) => set({ devSimulatePro }),
      setAutoCrop: (autoCrop) => set({ autoCrop }),
    }),
    {
      name: 'owl-settings',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      // v1 -> v2: the old fixed default pair (German -> English) becomes "not chosen", so it
      // now follows the app language. A pair the user picked themselves is kept.
      migrate: (persisted, version) => {
        const saved = (persisted ?? {}) as Partial<SettingsState>;
        if (version < 2 && saved.translateFrom === 'de' && saved.translateTo === 'en') {
          return { ...saved, translateFrom: null, translateTo: null };
        }
        return saved;
      },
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
        devSimulatePro: s.devSimulatePro,
        autoCrop: s.autoCrop,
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
