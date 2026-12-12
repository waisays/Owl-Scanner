// CodeScannerScreen.tsx - Code reader: QR codes and barcodes, read live with expo-camera
// (works in Expo Go and in our own builds) or from a picture in the gallery. A found code
// pauses the camera and shows a result card with the right actions: open a link, write an
// e-mail, call, show a map, copy a Wi-Fi password, copy or share the text. Every code is
// kept in an on-device history (src/store/codeHistoryStore).
import { useEffect, useState } from 'react';
import { Linking, ScrollView, Share, View } from 'react-native';
import { CameraView, type BarcodeScanningResult } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { EmptyState } from '../../components/EmptyState';
import { Icon, type IconName } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import type { RootStackScreenProps } from '../../navigation/types';
import { actionUrl, classifyCode, CODE_TYPES, readCodesFromImage, type CodeKind, type ParsedCode } from '../../services/codes';
import { strongFeedback, successFeedback } from '../../services/haptics';
import { pickImagesFromGallery } from '../../services/scanner';
import { useCodeHistoryStore } from '../../store/codeHistoryStore';
import { showToast } from '../../store/toastStore';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';
import { formatShortDate } from '../../utils/dates';
import { logError, userMessage } from '../../utils/errors';
import { ensureCameraPermission, openAppSettings } from '../../utils/permissions';

type PermissionState = 'checking' | 'granted' | 'denied';

/** Kinds that have an "Open" action (see services/codes actionUrl). */
type OpenableKind = 'url' | 'email' | 'phone' | 'sms' | 'geo' | 'product';
const isOpenable = (kind: CodeKind): kind is OpenableKind =>
  kind === 'url' || kind === 'email' || kind === 'phone' || kind === 'sms' || kind === 'geo' || kind === 'product';

const KIND_ICON: Record<CodeKind, IconName> = {
  url: 'globe',
  wifi: 'vibrate',
  email: 'share',
  phone: 'info',
  sms: 'text',
  geo: 'globe',
  contact: 'profile',
  product: 'qr',
  text: 'text',
};

export function CodeScannerScreen({ navigation }: RootStackScreenProps<'CodeScanner'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const history = useCodeHistoryStore((s) => s.entries);
  const addToHistory = useCodeHistoryStore((s) => s.add);
  const clearHistory = useCodeHistoryStore((s) => s.clear);
  const [permission, setPermission] = useState<PermissionState>('checking');
  const [result, setResult] = useState<ParsedCode | null>(null);
  const [torch, setTorch] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let active = true;
    void ensureCameraPermission().then((granted) => {
      if (active) setPermission(granted ? 'granted' : 'denied');
    });
    return () => {
      active = false;
    };
  }, []);

  const show = (code: ParsedCode, format: string) => {
    strongFeedback();
    addToHistory(code.data, format);
    setResult(code);
  };

  // The camera keeps reporting the same code many times a second; the handler is removed
  // (prop set to undefined) while a result is shown, so only the first report counts.
  const onScanned = (scan: BarcodeScanningResult) => show(classifyCode(scan.data, scan.type), scan.type);

  const fromPhoto = async () => {
    try {
      const uris = await pickImagesFromGallery(1);
      if (!uris?.[0]) return;
      const codes = await readCodesFromImage(uris[0]);
      if (codes.length === 0) {
        showToast(t('codes.noneInPhoto'));
        return;
      }
      show(codes[0], '');
      if (codes.length > 1) showToast(t('codes.moreInPhoto', { count: codes.length }));
    } catch (e) {
      logError('codes.fromPhoto', e);
      showToast(userMessage(e), 'error');
    }
  };

  const copy = async (text: string, message: string) => {
    try {
      await Clipboard.setStringAsync(text);
      successFeedback();
      showToast(message, 'success');
    } catch (e) {
      logError('codes.copy', e);
      showToast(userMessage(e), 'error');
    }
  };

  const open = async (code: ParsedCode) => {
    const url = actionUrl(code);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch (e) {
      logError('codes.open', e);
      showToast(t('codes.cannotOpen'), 'error');
    }
  };

  const historyChoices: Choice<string>[] = history.map((entry) => {
    const code = classifyCode(entry.data, entry.format);
    return {
      key: String(entry.id),
      label: code.summary || code.data,
      icon: KIND_ICON[code.kind],
      subtitle: `${t(`codes.kind.${code.kind}`)} · ${formatShortDate(entry.at)}`,
    };
  });

  if (permission === 'denied') {
    return (
      <SafeAreaView style={styles.center}>
        <EmptyState title={t('permissions.cameraTitle')} body={t('permissions.cameraRationale')} />
        <Button title={t('common.openSettings')} onPress={() => void openAppSettings()} />
        <Button title={t('codes.fromPhoto')} icon="image" variant="secondary" onPress={() => void fromPhoto()} />
        <Button title={t('common.close')} variant="ghost" onPress={() => navigation.goBack()} />
        {result ? <ResultCard code={result} onOpen={open} onCopy={copy} onAgain={() => setResult(null)} /> : null}
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      {permission === 'granted' ? (
        <CameraView
          style={styles.camera}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: CODE_TYPES }}
          onBarcodeScanned={result || showHistory ? undefined : onScanned}
        />
      ) : null}

      {/* Aiming square in the middle of the view. */}
      <View pointerEvents="none" style={styles.aimWrap}>
        <View style={styles.aim} />
        {!result ? (
          <AppText variant="bodyStrong" color="white" align="center" style={styles.aimHint}>
            {t('codes.hint')}
          </AppText>
        ) : null}
      </View>

      <SafeAreaView edges={['top']} style={styles.topBar}>
        <RoundButton icon="close" label={t('common.close')} onPress={() => navigation.goBack()} />
        <View style={styles.topRight}>
          <RoundButton icon="flash" label={t('codes.torch')} active={torch} onPress={() => setTorch((v) => !v)} />
          <RoundButton icon="image" label={t('codes.fromPhoto')} onPress={() => void fromPhoto()} />
          <RoundButton
            icon="history"
            label={t('codes.history')}
            onPress={() => (history.length > 0 ? setShowHistory(true) : showToast(t('codes.historyEmpty')))}
          />
        </View>
      </SafeAreaView>

      {result ? (
        <SafeAreaView edges={['bottom']} style={styles.bottom}>
          <ResultCard code={result} onOpen={open} onCopy={copy} onAgain={() => setResult(null)} />
        </SafeAreaView>
      ) : null}

      <ChoiceSheet
        visible={showHistory}
        title={t('codes.history')}
        choices={[
          ...historyChoices,
          { key: '__clear__', label: t('codes.clearHistory'), icon: 'trash', destructive: true },
        ]}
        onSelect={(key) => {
          if (key === '__clear__') {
            clearHistory();
            return;
          }
          const entry = history.find((e) => String(e.id) === key);
          if (entry) setResult(classifyCode(entry.data, entry.format));
        }}
        onClose={() => setShowHistory(false)}
      />
    </View>
  );
}

type ResultProps = {
  code: ParsedCode;
  onOpen: (code: ParsedCode) => Promise<void>;
  onCopy: (text: string, message: string) => Promise<void>;
  onAgain: () => void;
};

/** What was found and what can be done with it. */
function ResultCard({ code, onOpen, onCopy, onAgain }: ResultProps) {
  const styles = useStyles();
  const { t } = useTranslation();
  const kind = code.kind;
  return (
    <Animated.View entering={FadeInDown.duration(300)} style={styles.card}>
      <View style={styles.cardHead}>
        <View style={styles.kindIcon}>
          <Icon name={KIND_ICON[code.kind]} size={22} color={colors.accent} />
        </View>
        <View style={styles.flex}>
          <AppText variant="label" color="textMuted">
            {t(`codes.kind.${code.kind}`).toUpperCase()}
          </AppText>
          <AppText variant="subheading" numberOfLines={2}>
            {code.summary || code.data}
          </AppText>
        </View>
      </View>

      {code.wifi ? (
        <AppText color="textMuted" selectable>
          {t('codes.wifiPassword')}: {code.wifi.password || t('codes.wifiOpen')}
        </AppText>
      ) : (
        <ScrollView style={styles.dataBox}>
          <AppText variant="caption" color="textMuted" selectable>
            {code.data}
          </AppText>
        </ScrollView>
      )}

      <View style={styles.actions}>
        {isOpenable(kind) && actionUrl(code) ? (
          <Button title={t(`codes.open.${kind}`)} icon="chevron" style={styles.flex} onPress={() => void onOpen(code)} />
        ) : null}
        {code.wifi?.password ? (
          <Button
            title={t('codes.copyPassword')}
            icon="copy"
            style={styles.flex}
            onPress={() => void onCopy(code.wifi?.password ?? '', t('codes.passwordCopied'))}
          />
        ) : null}
      </View>
      <View style={styles.actions}>
        <Button
          title={t('ocr.copy')}
          icon="copy"
          variant="secondary"
          style={styles.flex}
          onPress={() => void onCopy(code.data, t('codes.copied'))}
        />
        <Button
          title={t('ocr.share')}
          icon="share"
          variant="secondary"
          style={styles.flex}
          onPress={() => void Share.share({ message: code.data }).catch((e: unknown) => logError('codes.share', e))}
        />
      </View>
      <Button title={t('codes.again')} icon="qr" variant="ghost" onPress={onAgain} />
    </Animated.View>
  );
}

function RoundButton({ icon, label, onPress, active }: { icon: IconName; label: string; onPress: () => void; active?: boolean }) {
  const styles = useStyles();
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.round, active && styles.roundActive]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      hitSlop={6}
    >
      <Icon name={icon} size={22} color={active ? colors.onAccent : colors.white} />
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  // The camera is always dark, whatever the app theme.
  root: { flex: 1, backgroundColor: colors.cameraBackground },
  center: { flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md, backgroundColor: colors.background },
  camera: { flex: 1 },
  aimWrap: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  aim: {
    width: 240,
    height: 240,
    borderRadius: radii.card,
    borderWidth: 3,
    borderColor: colors.accent,
    ...shadows.glow,
  },
  aimHint: { paddingHorizontal: spacing.xl },
  topBar: {
    position: 'absolute',
    top: 0,
    start: 0,
    end: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  topRight: { flexDirection: 'row', gap: spacing.sm },
  round: {
    width: 46,
    height: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.cameraScrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundActive: { backgroundColor: colors.accent },
  bottom: { position: 'absolute', start: 0, end: 0, bottom: 0, padding: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.soft,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  kindIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  dataBox: { maxHeight: 96 },
  actions: { flexDirection: 'row', gap: spacing.sm },
}));
