// ToolboxScreen.tsx - Toolbox tab: every page tool grouped by purpose. Tools that are
// not built yet carry a "Soon" chip and explain that they arrive in an upcoming update
// (each one is delivered in phases c to f, see PROGRESS.md).
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { IconName } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { ToolTile } from '../../components/ToolTile';
import { showToast } from '../../store/toastStore';
import { spacing, type ColorName, makeStyles } from '../../theme';

type ToolKey =
  | 'toolbox.toolReadText'
  | 'toolbox.toolTranslate'
  | 'toolbox.toolMerge'
  | 'toolbox.toolSplit'
  | 'toolbox.toolProtect'
  | 'toolbox.toolCompress'
  | 'toolbox.toolWord'
  | 'toolbox.toolExcel'
  | 'toolbox.toolSlides'
  | 'toolbox.toolCodes'
  | 'toolbox.toolCount'
  | 'toolbox.toolSolver';

type Section = {
  title: 'toolbox.sectionText' | 'toolbox.sectionPdf' | 'toolbox.sectionConvert' | 'toolbox.sectionSmart';
  tint: ColorName;
  tools: { key: ToolKey; icon: IconName }[];
};

const SECTIONS: Section[] = [
  {
    title: 'toolbox.sectionText',
    tint: 'accent',
    tools: [
      { key: 'toolbox.toolReadText', icon: 'text' },
      { key: 'toolbox.toolTranslate', icon: 'translate' },
    ],
  },
  {
    title: 'toolbox.sectionPdf',
    tint: 'secondary',
    tools: [
      { key: 'toolbox.toolMerge', icon: 'merge' },
      { key: 'toolbox.toolSplit', icon: 'split' },
      { key: 'toolbox.toolProtect', icon: 'lock' },
      { key: 'toolbox.toolCompress', icon: 'compress' },
    ],
  },
  {
    title: 'toolbox.sectionConvert',
    tint: 'accent',
    tools: [
      { key: 'toolbox.toolWord', icon: 'word' },
      { key: 'toolbox.toolExcel', icon: 'sheet' },
      { key: 'toolbox.toolSlides', icon: 'slides' },
    ],
  },
  {
    title: 'toolbox.sectionSmart',
    tint: 'secondary',
    tools: [
      { key: 'toolbox.toolCodes', icon: 'qr' },
      { key: 'toolbox.toolCount', icon: 'count' },
      { key: 'toolbox.toolSolver', icon: 'sparkle' },
    ],
  },
];

export function ToolboxScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <Screen title={t('toolbox.title')} subtitle={t('toolbox.subtitle')}>
      {SECTIONS.map((section, i) => (
        <Animated.View key={section.title} entering={FadeInDown.delay(i * 60).duration(350)}>
          <SectionHeader title={t(section.title)} />
          <View style={styles.grid}>
            {section.tools.map((tool) => (
              <ToolTile
                key={tool.key}
                icon={tool.icon}
                tint={section.tint}
                label={t(tool.key)}
                badge={t('common.soon')}
                onPress={() => showToast(t('toolbox.notReady'))}
              />
            ))}
          </View>
        </Animated.View>
      ))}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
}));
