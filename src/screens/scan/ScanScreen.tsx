// ScanScreen.tsx - Opened by the owl-eye button (or "scan into this folder/document").
// A large hero card starts the smart document scan (ML Kit scanner, or our own camera
// screen where ML Kit is missing); below it, cards for gallery photos, files, and the
// special modes: ID card (both sides on one sheet) and book (a spread becomes two pages),
// which first ask whether to use the camera or existing photos. When the scan goes into a
// folder or an existing document, a chip at the top names the destination.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { ChoiceSheet } from '../../components/ChoiceSheet';
import { Icon, type IconName } from '../../components/Icon';
import { OwlLogo } from '../../components/OwlLogo';
import { PressableScale } from '../../components/PressableScale';
import { Screen } from '../../components/Screen';
import { Grid } from '../../components/ui/Grid';
import { ToolCard, type ToolTint } from '../../components/ui/ToolCard';
import * as documentsRepo from '../../db/documents';
import { useCaptureFlow, type CaptureTarget } from '../../hooks/useCaptureFlow';
import type { RootStackScreenProps } from '../../navigation/types';
import { isScannerAvailable } from '../../native/scanner';
import { useLibraryStore } from '../../store/libraryStore';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';
import { logError } from '../../utils/errors';

type ModeKey = 'gallery' | 'files' | 'code' | 'idCard' | 'book';

type Mode = {
  key: ModeKey;
  title: 'scan.modeImport' | 'scan.modeFile' | 'scan.modeCode' | 'scan.modeIdCard' | 'scan.modeBook';
  hint: 'scan.modeImportHint' | 'scan.modeFileHint' | 'scan.modeCodeHint' | 'scan.modeIdCardHint' | 'scan.modeBookHint';
  icon: IconName;
  tint: ToolTint;
};

const MODES: Mode[] = [
  { key: 'gallery', title: 'scan.modeImport', hint: 'scan.modeImportHint', icon: 'image', tint: 'teal' },
  { key: 'files', title: 'scan.modeFile', hint: 'scan.modeFileHint', icon: 'file', tint: 'blue' },
  { key: 'code', title: 'scan.modeCode', hint: 'scan.modeCodeHint', icon: 'qr', tint: 'violet' },
  { key: 'idCard', title: 'scan.modeIdCard', hint: 'scan.modeIdCardHint', icon: 'profile', tint: 'amber' },
  { key: 'book', title: 'scan.modeBook', hint: 'scan.modeBookHint', icon: 'split', tint: 'teal' },
];

export function ScanScreen({ navigation, route }: RootStackScreenProps<'Scan'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { busyMessage, scan, gallery, files } = useCaptureFlow();
  const folders = useLibraryStore((s) => s.folders);
  const target: CaptureTarget = {
    folderId: route.params?.folderId ?? null,
    documentId: route.params?.documentId ?? null,
  };
  /** Special mode waiting for "camera or gallery?". */
  const [asking, setAsking] = useState<'idCard' | 'book' | null>(route.params?.mode ?? null);
  const [documentTitle, setDocumentTitle] = useState<string | null>(null);

  // Name of the document we append to (for the destination chip).
  useEffect(() => {
    if (!target.documentId) return;
    let active = true;
    documentsRepo
      .getDocument(target.documentId)
      .then((doc) => {
        if (active) setDocumentTitle(doc?.title ?? null);
      })
      .catch((e: unknown) => logError('scan.targetDocument', e));
    return () => {
      active = false;
    };
  }, [target.documentId]);

  const folderName = target.folderId ? folders.find((f) => f.id === target.folderId)?.name : undefined;
  const destination = documentTitle
    ? t('scan.addingTo', { name: documentTitle })
    : folderName
      ? t('scan.savingIn', { name: folderName })
      : null;

  // false in Expo Go / web: the document mode then opens the simple camera instead.
  const scannerReady = isScannerAvailable();

  const onMode = (mode: Mode) => {
    if (mode.key === 'gallery') return void gallery(target);
    if (mode.key === 'files') return void files(target);
    if (mode.key === 'code') return navigation.replace('CodeScanner');
    setAsking(mode.key);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.topRow}>
        <View style={styles.flex}>
          <AppText variant="title">{t('scan.title')}</AppText>
          <AppText color="textMuted">{t('scan.subtitle')}</AppText>
        </View>
        <PressableScale
          onPress={() => navigation.goBack()}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          hitSlop={8}
        >
          <Icon name="close" size={22} color={colors.text} />
        </PressableScale>
      </View>

      {destination ? (
        <View style={styles.destination}>
          <Icon name="library" size={16} color={colors.secondaryText} />
          <AppText variant="caption" color="secondaryText" numberOfLines={1} style={styles.flexShrink}>
            {destination}
          </AppText>
        </View>
      ) : null}

      {/* Hero: the main action, big and glowing. */}
      <Animated.View entering={ZoomIn.duration(350)}>
        <PressableScale
          onPress={() => void scan(target)}
          style={styles.hero}
          accessibilityRole="button"
          accessibilityLabel={t('scan.modeDocument')}
          accessibilityHint={scannerReady ? t('scan.modeDocumentHint') : t('scan.cameraFallbackHint')}
        >
          <View style={styles.heroIcon}>
            <OwlLogo size={64} />
          </View>
          <AppText variant="heading" color="onAccent" align="center">
            {t('scan.modeDocument')}
          </AppText>
          <AppText variant="caption" color="onAccent" align="center" style={styles.heroHint}>
            {scannerReady ? t('scan.modeDocumentHint') : t('scan.cameraFallbackHint')}
          </AppText>
          <View style={styles.heroButton}>
            <Icon name="scanFrame" size={20} color={colors.accentText} />
            <AppText variant="bodyStrong" color="accentText">
              {t('scan.start')}
            </AppText>
          </View>
        </PressableScale>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(350)}>
        <Grid gap={spacing.md}>
          {MODES.map((mode) => (
            <ToolCard
              key={mode.key}
              icon={mode.icon}
              tint={mode.tint}
              title={t(mode.title)}
              description={t(mode.hint)}
              onPress={() => onMode(mode)}
            />
          ))}
        </Grid>
      </Animated.View>

      <ChoiceSheet
        visible={asking !== null}
        title={asking ? t(asking === 'idCard' ? 'scan.modeIdCard' : 'scan.modeBook') : ''}
        choices={[
          {
            key: 'camera',
            label: t('scan.start'),
            subtitle: t(asking === 'book' ? 'scan.bookSteps' : 'scan.idCardSteps'),
            icon: 'scanFrame',
          },
          { key: 'gallery', label: t('scan.modeImport'), icon: 'image' },
        ]}
        onSelect={(key) => {
          if (!asking) return;
          const withMode: CaptureTarget = { ...target, mode: asking };
          setAsking(null);
          void (key === 'camera' ? scan(withMode) : gallery(withMode));
        }}
        onClose={() => setAsking(null)}
      />
      <BusyOverlay visible={busyMessage !== null} message={busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  flex: { flex: 1, gap: spacing.xs },
  flexShrink: { flexShrink: 1 },
  close: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destination: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.secondarySoft,
  },
  hero: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.xl,
    borderRadius: radii.card,
    backgroundColor: colors.accent,
    ...shadows.glow,
  },
  heroIcon: {
    width: 96,
    height: 96,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  heroHint: { opacity: 0.85 },
  heroButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
}));
