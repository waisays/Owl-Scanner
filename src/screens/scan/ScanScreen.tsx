// ScanScreen.tsx - Opened by the owl-eye button. Lists the capture modes. The capture
// flows themselves are built in phase b (scanner, gallery and file import) and phase f
// (code reader); until then each mode explains that it arrives with the next update.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ListItem } from '../../components/ListItem';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import type { IconName } from '../../components/Icon';
import type { RootStackScreenProps } from '../../navigation/types';
import { showToast } from '../../store/toastStore';
import { spacing } from '../../theme';

type Mode = {
  title: 'scan.modeDocument' | 'scan.modeImport' | 'scan.modeFile' | 'scan.modeCode';
  hint: 'scan.modeDocumentHint' | 'scan.modeImportHint' | 'scan.modeFileHint' | 'scan.modeCodeHint';
  icon: IconName;
};

const MODES: Mode[] = [
  { title: 'scan.modeDocument', hint: 'scan.modeDocumentHint', icon: 'scanFrame' },
  { title: 'scan.modeImport', hint: 'scan.modeImportHint', icon: 'image' },
  { title: 'scan.modeFile', hint: 'scan.modeFileHint', icon: 'file' },
  { title: 'scan.modeCode', hint: 'scan.modeCodeHint', icon: 'qr' },
];

export function ScanScreen({ navigation }: RootStackScreenProps<'Scan'>) {
  const { t } = useTranslation();
  return (
    <Screen edges={['top', 'bottom']}>
      <Animated.View entering={FadeInDown.duration(350)} style={styles.hero}>
        <OwlLogo size={72} />
        <View style={styles.heroText}>
          <AppText variant="title">{t('scan.title')}</AppText>
          <AppText color="textMuted">{t('scan.subtitle')}</AppText>
        </View>
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(80).duration(350)}>
        <Card glow>
          {MODES.map((mode) => (
            <ListItem
              key={mode.title}
              icon={mode.icon}
              title={t(mode.title)}
              subtitle={t(mode.hint)}
              showChevron
              onPress={() => showToast(t('scan.notReady'))}
            />
          ))}
        </Card>
      </Animated.View>
      <Button title={t('common.close')} variant="ghost" onPress={() => navigation.goBack()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  heroText: { flex: 1, gap: spacing.xs },
});
