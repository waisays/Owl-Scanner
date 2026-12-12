// ScanScreen.tsx - Opened by the owl-eye button (or "scan into this folder/document").
// Smart document = ML Kit scanner, From gallery = photo picker, From files = images and
// PDFs. The code reader is delivered in phase f and says so when tapped.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import type { IconName } from '../../components/Icon';
import { FullAppCard } from '../../components/FullAppCard';
import { ListItem } from '../../components/ListItem';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { useCaptureFlow, type CaptureTarget } from '../../hooks/useCaptureFlow';
import type { RootStackScreenProps } from '../../navigation/types';
import { isScannerAvailable } from '../../native/scanner';
import { showToast } from '../../store/toastStore';
import { spacing, makeStyles } from '../../theme';

type ModeKey = 'document' | 'gallery' | 'files' | 'code';

type Mode = {
  key: ModeKey;
  title: 'scan.modeDocument' | 'scan.modeImport' | 'scan.modeFile' | 'scan.modeCode';
  hint: 'scan.modeDocumentHint' | 'scan.modeImportHint' | 'scan.modeFileHint' | 'scan.modeCodeHint';
  icon: IconName;
  soon?: boolean;
};

const MODES: Mode[] = [
  { key: 'document', title: 'scan.modeDocument', hint: 'scan.modeDocumentHint', icon: 'scanFrame' },
  { key: 'gallery', title: 'scan.modeImport', hint: 'scan.modeImportHint', icon: 'image' },
  { key: 'files', title: 'scan.modeFile', hint: 'scan.modeFileHint', icon: 'file' },
  { key: 'code', title: 'scan.modeCode', hint: 'scan.modeCodeHint', icon: 'qr', soon: true },
];

export function ScanScreen({ navigation, route }: RootStackScreenProps<'Scan'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { busyMessage, scan, gallery, files } = useCaptureFlow();
  const target: CaptureTarget = {
    folderId: route.params?.folderId ?? null,
    documentId: route.params?.documentId ?? null,
  };

  // false in Expo Go and the web preview: the ML Kit scanner is native-only.
  const scannerReady = isScannerAvailable();

  const onMode = (mode: ModeKey) => {
    switch (mode) {
      case 'document':
        if (!scannerReady) return showToast(t('errors.fullAppOnly'));
        return void scan(target);
      case 'gallery':
        return void gallery(target);
      case 'files':
        return void files(target);
      case 'code':
        return showToast(t('scan.notReady'));
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Animated.View entering={FadeInDown.duration(350)} style={styles.hero}>
        <OwlLogo size={72} />
        <View style={styles.heroText}>
          <AppText variant="title">{t('scan.title')}</AppText>
          <AppText color="textMuted">{t('scan.subtitle')}</AppText>
        </View>
      </Animated.View>
      {!scannerReady ? <FullAppCard feature={t('scan.modeDocument')} compact /> : null}
      <Animated.View entering={FadeInDown.delay(80).duration(350)}>
        <Card glow>
          {MODES.map((mode) => (
            <ListItem
              key={mode.key}
              icon={mode.icon}
              iconColor={mode.soon || (mode.key === 'document' && !scannerReady) ? 'textFaint' : 'accent'}
              title={t(mode.title)}
              subtitle={mode.soon ? `${t(mode.hint)} · ${t('common.soon')}` : t(mode.hint)}
              showChevron
              onPress={() => onMode(mode.key)}
            />
          ))}
        </Card>
      </Animated.View>
      <Button title={t('common.close')} variant="ghost" onPress={() => navigation.goBack()} />
      <BusyOverlay visible={busyMessage !== null} message={busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  heroText: { flex: 1, gap: spacing.xs },
}));
