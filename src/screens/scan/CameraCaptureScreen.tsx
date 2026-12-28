// CameraCaptureScreen.tsx - Simple multi-page camera built on expo-camera. Used when the
// ML Kit document scanner is not available (Expo Go, or phones without Google Play
// services). Take as many shots as needed, then "Done" prepares them as draft pages and
// opens the review screen. Page edges are found and straightened automatically (setting
// "Find page edges"); corners can be adjusted on the review screen.
import { useEffect, useRef, useState } from 'react';
import { Alert, Image, ScrollView, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { CameraView } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { CAPTURE_MODES } from '../../config/captureModes';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import type { RootStackScreenProps } from '../../navigation/types';
import { strongFeedback } from '../../services/haptics';
import { prepareModePages } from '../../services/scanModes';
import i18n, { isRtlLanguage } from '../../i18n';
import { useScanDraftStore } from '../../store/scanDraftStore';
import { useSettingsStore } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { ensureCameraPermission, openAppSettings } from '../../utils/permissions';

type PermissionState = 'checking' | 'granted' | 'denied';

export function CameraCaptureScreen({ navigation, route }: RootStackScreenProps<'CameraCapture'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const mode = route.params?.mode ?? 'document';
  const append = route.params?.append ?? false;
  const camera = useRef<CameraView>(null);
  const [permission, setPermission] = useState<PermissionState>('checking');
  const [ready, setReady] = useState(false);
  const [shooting, setShooting] = useState(false);
  /** Pages are in the draft: leaving is safe, the effect below opens the review. */
  const [finished, setFinished] = useState(false);
  const [shots, setShots] = useState<string[]>([]);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void ensureCameraPermission().then((granted) => {
      if (active) setPermission(granted ? 'granted' : 'denied');
    });
    return () => {
      active = false;
    };
  }, []);

  // Going back would lose the photos: ask first (not while they are being prepared).
  usePreventRemove(shots.length > 0 && !finished, ({ data }) => {
    Alert.alert(t('review.discardTitle'), t('review.discardBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('review.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (!finished) return;
    // Adding to a scan: the review screen is already open below this one.
    if (append) navigation.goBack();
    else navigation.replace('ScanReview');
  }, [append, finished, navigation]);

  const shoot = async () => {
    if (!camera.current || !ready || shooting) return;
    setShooting(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.92, skipProcessing: false });
      strongFeedback();
      setShots((prev) => [...prev, photo.uri]);
    } catch (e) {
      logError('camera.shoot', e);
      showToast(userMessage(e), 'error');
    } finally {
      setShooting(false);
    }
  };

  const finish = async () => {
    if (shots.length === 0) return;
    try {
      if (!append) {
        useScanDraftStore
          .getState()
          .begin({ folderId: route.params?.folderId ?? null, documentId: route.params?.documentId ?? null, mode });
      }
      setBusyMessage(t('scan.working'));
      const autoCrop = useSettingsStore.getState().autoCrop;
      const pages = await prepareModePages(shots, mode, isRtlLanguage(i18n.language), autoCrop, (done, total) =>
        setBusyMessage(t(autoCrop ? 'autocrop.progress' : 'scan.progress', { done, total })),
      );
      useScanDraftStore.getState().add(pages);
      setFinished(true);
    } catch (e) {
      logError('camera.finish', e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  if (permission === 'denied') {
    return (
      <SafeAreaView style={styles.center}>
        <EmptyState title={t('permissions.deniedTitle')} body={t('permissions.cameraRationale')} />
        <Button title={t('common.openSettings')} onPress={() => void openAppSettings()} />
        <Button title={t('common.close')} variant="ghost" onPress={() => navigation.goBack()} />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      {permission === 'granted' ? (
        <CameraView ref={camera} style={styles.camera} facing="back" onCameraReady={() => setReady(true)} />
      ) : null}

      {/* Page guide: a soft frame that helps hold the paper straight. */}
      <View pointerEvents="none" style={styles.guide} />

      <SafeAreaView edges={['bottom']} style={styles.controls}>
        <AppText variant="caption" color="white" align="center">
          {t(mode === 'document' ? 'camera.hint' : CAPTURE_MODES[mode].steps)}
        </AppText>
        {shots.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {shots.map((uri, i) => (
              <Image key={`${uri}-${i}`} source={{ uri }} style={styles.thumb} />
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.row}>
          <Button title={t('common.close')} variant="ghost" onPress={() => navigation.goBack()} />
          <PressableScale
            onPress={() => void shoot()}
            disabled={!ready || shooting}
            accessibilityLabel={t('camera.shutter')}
            style={[styles.shutter, (!ready || shooting) && styles.dim]}
            pressedScale={0.9}
          >
            <Icon name="scanFrame" size={30} color={colors.onAccent} />
          </PressableScale>
          <Button
            title={t('camera.done', { count: shots.length })}
            disabled={shots.length === 0}
            onPress={() => void finish()}
          />
        </View>
      </SafeAreaView>
      <BusyOverlay visible={busyMessage !== null} message={busyMessage ?? ''} />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  // The camera is always dark, whatever the app theme.
  root: { flex: 1, backgroundColor: colors.cameraBackground },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md, backgroundColor: colors.background },
  camera: { flex: 1 },
  guide: {
    position: 'absolute',
    top: '10%',
    bottom: '28%',
    start: '8%',
    end: '8%',
    borderWidth: 2,
    borderColor: colors.accentGlow,
    borderRadius: radii.card,
  },
  controls: {
    position: 'absolute',
    start: 0,
    end: 0,
    bottom: 0,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.cameraScrim,
  },
  strip: { gap: spacing.sm },
  thumb: { width: 44, height: 56, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.white },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: spacing.md },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dim: { opacity: 0.5 },
}));
