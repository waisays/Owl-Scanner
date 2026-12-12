// FullAppCard.tsx - Friendly owl card shown where a feature needs native code that the
// current runtime does not have: Expo Go (design preview) or the web preview.
// The text explains which app is needed instead of failing silently or crashing.
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { colors, radii, spacing, makeStyles } from '../theme';
import { isWeb } from '../utils/runtime';
import { AppText } from './AppText';
import { OwlLogo } from './OwlLogo';

type Props = {
  /** Optional name of the feature, e.g. "Read text". */
  feature?: string;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function FullAppCard({ feature, compact, style }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <Animated.View entering={FadeInDown.duration(300)} style={[styles.card, compact && styles.compact, style]}>
      <OwlLogo size={compact ? 44 : 72} />
      <View style={styles.text}>
        <AppText variant={compact ? 'bodyStrong' : 'heading'}>
          {feature ? t('fullApp.titleFeature', { feature }) : t('fullApp.title')}
        </AppText>
        <AppText variant="caption" color="textMuted">
          {isWeb ? t('fullApp.bodyWeb') : t('fullApp.bodyExpoGo')}
        </AppText>
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles(() => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.card,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  compact: { padding: spacing.md, gap: spacing.md },
  text: { flex: 1, gap: spacing.xs },
}));
