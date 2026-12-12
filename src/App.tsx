// App.tsx - Application root. Boot sequence while the splash screen stays visible:
//   1. load persisted settings   2. start i18n (saved or device language)
//   3. create storage folders    4. open + migrate the SQLite database
// (web preview: step 4 runs in the background so a browser storage problem cannot block)
// If any step fails, a friendly error screen with "Try again" is shown instead.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppText } from './components/AppText';
import { Button } from './components/Button';
import { OwlLogo } from './components/OwlLogo';
import { ToastHost } from './components/ToastHost';
import { getDb } from './db/database';
import i18n, { detectDeviceLanguage, initI18n } from './i18n';
import { RootStack } from './navigation/RootStack';
import { useSettingsStore, waitForSettingsHydration } from './store/settingsStore';
import { colors, spacing } from './theme';
import { logError } from './utils/errors';
import { ensureBaseDirs } from './utils/paths';
import { isWeb } from './utils/runtime';

// Keep the native splash up until boot finishes. Ignore errors (e.g. already hidden).
SplashScreen.preventAutoHideAsync().catch(() => undefined);

type BootState = 'loading' | 'ready' | 'error';

async function boot(): Promise<void> {
  await waitForSettingsHydration();
  const saved = useSettingsStore.getState().language;
  await initI18n(saved ?? detectDeviceLanguage());
  ensureBaseDirs();
  if (isWeb) {
    // Browser preview: show the app even if browser storage is unavailable; screens
    // then report "could not read your library" instead of the whole app failing.
    getDb().catch((e: unknown) => logError('boot.webDb', e));
  } else {
    await getDb();
  }
}

export default function App() {
  const [state, setState] = useState<BootState>('loading');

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

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {state === 'ready' ? (
          <>
            <RootStack />
            <ToastHost />
          </>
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

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xxl,
    backgroundColor: colors.background,
  },
});
