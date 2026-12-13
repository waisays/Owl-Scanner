// App.tsx - Application root. Boot sequence while the splash screen stays visible:
//   1. load persisted settings   2. start i18n (saved or device language)
//   3. create storage folders    4. open + migrate the SQLite database
//   5. (background) empty documents that sat in the trash for longer than TRASH_DAYS
//   6. read the stored account session (local only; the token refresh runs in the background)
// The app needs an account: after the welcome slides, signed-out users only see the account
// screens (AuthStack), and unconfirmed emails see the verify screen. A stored session works
// offline, so an unreachable server never locks anyone out after the first login.
// (web preview: step 4 runs in the background so a browser storage problem cannot block)
// If any step fails, a friendly error screen with "Try again" is shown instead.
import { Fragment, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppLockGate } from './components/AppLockGate';
import { AppText } from './components/AppText';
import { Button } from './components/Button';
import { OwlLogo } from './components/OwlLogo';
import { TesseractHost } from './components/TesseractHost';
import { ToastHost } from './components/ToastHost';
import { getDb } from './db/database';
import { deleteDocuments, listExpiredTrash } from './db/documents';
import i18n, { changeLanguage, detectDeviceLanguage, initI18n, isRtlLanguage, resolveLanguage } from './i18n';
import { AuthStack } from './navigation/AuthStack';
import { RootStack } from './navigation/RootStack';
import { VerifyEmailScreen } from './screens/auth/VerifyEmailScreen';
import { OnboardingScreen } from './screens/onboarding/OnboardingScreen';
import { useAuthStore } from './store/authStore';
import { useSettingsStore, waitForSettingsHydration } from './store/settingsStore';
import { colors, spacing, makeStyles, applyTheme, getThemeName } from './theme';
import { useThemeName } from './hooks/useThemeName';
import { logError } from './utils/errors';
import { ensureBaseDirs } from './utils/paths';
import { isWeb } from './utils/runtime';

// Keep the native splash up until boot finishes. Ignore errors (e.g. already hidden).
SplashScreen.preventAutoHideAsync().catch(() => undefined);

type BootState = 'loading' | 'ready' | 'error';

async function boot(): Promise<void> {
  await waitForSettingsHydration();
  const saved = useSettingsStore.getState().language;
  await initI18n(resolveLanguage(saved));
  ensureBaseDirs();
  if (isWeb) {
    // Browser preview: show the app even if browser storage is unavailable; screens
    // then report "could not read your library" instead of the whole app failing.
    getDb().catch((e: unknown) => logError('boot.webDb', e));
  } else {
    await getDb();
    // Documents older than TRASH_DAYS leave the trash for good (in the background).
    purgeExpiredTrash().catch((e: unknown) => logError('boot.purgeTrash', e));
  }
  await useAuthStore.getState().init();
}

async function purgeExpiredTrash(): Promise<void> {
  const ids = await listExpiredTrash();
  if (ids.length > 0) await deleteDocuments(ids);
}

export default function App() {
  // Theme switch: copy the palette into the live `colors` first, then build styles, then
  // re-mount the app tree below (key) so every screen redraws with the new colors.
  const themeName = useThemeName();
  if (getThemeName() !== themeName) applyTheme(themeName);
  const styles = useStyles();
  const [state, setState] = useState<BootState>('loading');
  const onboardingDone = useSettingsStore((s) => s.onboardingDone);

  const start = useCallback(async () => {
    setState('loading');
    try {
      await boot();
      setState('ready');
    } catch (e) {
      logError('boot', e);
      setState('error');
    } finally {
      SplashScreen.hideAsync().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    void start();
  }, [start]);

  // Automatic language: when the app comes back, follow a changed phone language.
  // Also renew the account token when it is due (never throws, works offline).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void useAuthStore.getState().refresh();
      if (next !== 'active' || !i18n.isInitialized) return;
      if (useSettingsStore.getState().language !== null) return;
      changeLanguage(detectDeviceLanguage()).catch((e: unknown) => logError('i18n.follow', e));
    });
    return () => sub.remove();
  }, []);

  // Layout direction follows the active language at once (see i18n/index.ts). Listening to
  // i18next directly works before init too (useTranslation would warn there).
  const [language, setLanguage] = useState(i18n.language ?? 'en');
  useEffect(() => {
    const onChange = (lng: string) => setLanguage(lng);
    i18n.on('languageChanged', onChange);
    return () => i18n.off('languageChanged', onChange);
  }, []);
  const direction = isRtlLanguage(language) ? 'rtl' : 'ltr';

  return (
    <GestureHandlerRootView style={[styles.root, { direction }]}>
      <SafeAreaProvider>
        <StatusBar style={themeName === 'dark' ? 'light' : 'dark'} />
        {state === 'ready' ? (
          <Fragment key={themeName}>
            <AppLockGate>
              {onboardingDone ? <AccountGate /> : <OnboardingScreen />}
            </AppLockGate>
            <ToastHost />
            <TesseractHost />
          </Fragment>
        ) : state === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <View style={styles.center}>
            <OwlLogo size={96} withBadge />
            {/* i18n may have failed too, so fall back to plain English text. */}
            <AppText variant="heading" align="center">
              {i18n.isInitialized ? i18n.t('errors.startup') : 'Owl Scanner could not start.'}
            </AppText>
            <Button
              title={i18n.isInitialized ? i18n.t('errors.retry') : 'Try again'}
              onPress={() => void start()}
            />
          </View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Main app only with an account; account screens or the verify screen otherwise. */
function AccountGate() {
  const styles = useStyles();
  const status = useAuthStore((s) => s.status);
  const verified = useAuthStore((s) => s.session?.user.verified ?? false);
  if (status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (status === 'signedOut') return <AuthStack />;
  if (!verified) return <VerifyEmailScreen />;
  return <RootStack />;
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xxl,
    backgroundColor: colors.background,
  },
}));
