// AppLockGate.tsx - When the app lock is on (Settings), covers the app with a lock
// screen at start and whenever the app comes back after LOCK_AFTER_MS in the background.
// Unlocking uses the fingerprint / face / screen lock prompt (src/services/biometrics).
// The app below stays mounted, so unlocking returns to exactly where the user was.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { authenticate, canAuthenticate } from '../services/biometrics';
import { showToast } from '../store/toastStore';
import { useSettingsStore } from '../store/settingsStore';
import { colors, makeStyles, radii, shadows, spacing } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { OwlLogo } from './OwlLogo';

/** A short trip away (e.g. the share sheet or the camera app) does not lock. */
const LOCK_AFTER_MS = 30_000;

// Survives re-mounts (a theme switch re-mounts the whole tree), so changing the theme
// does not lock the app again. Reset when the app locks.
let unlockedThisSession = false;

export function AppLockGate({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const enabled = useSettingsStore((s) => s.appLock);
  const [locked, setLocked] = useState(enabled && !unlockedThisSession);
  const leftAt = useRef<number | null>(null);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      // The phone's screen lock was removed: nobody could ever unlock, so say what to do.
      if (!(await canAuthenticate())) {
        showToast(t('lock.noScreenLock'), 'error');
        return;
      }
      if (await authenticate(t('lock.reason'))) {
        unlockedThisSession = true;
        setLocked(false);
      }
    } finally {
      prompting.current = false;
    }
  }, [t]);

  // Turning the lock off in Settings unlocks at once.
  useEffect(() => {
    if (!enabled) setLocked(false);
  }, [enabled]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (!useSettingsStore.getState().appLock) return;
      if (state === 'background') {
        // The system prompt itself sends the app to "inactive"/"background" on some
        // phones; ignore that so the prompt does not lock the app again.
        if (!prompting.current) leftAt.current = Date.now();
      } else if (state === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current > LOCK_AFTER_MS) {
          unlockedThisSession = false;
          setLocked(true);
        }
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  // Ask right away whenever the lock screen appears.
  useEffect(() => {
    if (locked) void unlock();
  }, [locked, unlock]);

  return (
    <View style={styles.root}>
      {children}
      {locked ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(200)} style={styles.cover}>
          <View style={styles.halo}>
            <OwlLogo size={112} withBadge />
          </View>
          <AppText variant="heading" align="center">
            {t('lock.title')}
          </AppText>
          <AppText color="textMuted" align="center">
            {t('lock.body')}
          </AppText>
          <Button title={t('lock.unlock')} icon="lock" onPress={() => void unlock()} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1 },
  cover: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xxl,
  },
  halo: { borderRadius: radii.pill, ...shadows.glow, marginBottom: spacing.md },
}));
