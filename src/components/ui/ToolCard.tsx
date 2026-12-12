// ToolCard.tsx - Rounded card for one tool in the Toolbox: tinted icon badge, name and a
// one-line description. Tools that ship later show a small "Soon" pill and look calmer.
import { View } from 'react-native';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';
import { AppText } from '../AppText';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../PressableScale';

/** Tint families: icon colour + its soft background. */
export type ToolTint = 'amber' | 'teal' | 'violet' | 'blue';

const TINTS = {
  amber: { fg: 'accent', bg: 'accentSoft' },
  teal: { fg: 'secondary', bg: 'secondarySoft' },
  violet: { fg: 'violet', bg: 'violetSoft' },
  blue: { fg: 'info', bg: 'infoSoft' },
} as const;

type Props = {
  icon: IconName;
  title: string;
  description: string;
  tint?: ToolTint;
  /** Shown as a pill when the tool is not available yet (e.g. "Soon"). */
  badge?: string;
  onPress: () => void;
};

export function ToolCard({ icon, title, description, tint = 'amber', badge, onPress }: Props) {
  const styles = useStyles();
  const t = TINTS[tint];
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.card, badge ? styles.calm : null]}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${title}, ${badge}` : title}
      accessibilityHint={description}
    >
      <View style={styles.top}>
        <View style={[styles.iconWrap, { backgroundColor: colors[t.bg] }]}>
          <Icon name={icon} size={24} color={colors[t.fg]} />
        </View>
        {badge ? (
          <View style={styles.badge}>
            <AppText variant="label" color="textMuted">
              {badge}
            </AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="bodyStrong" numberOfLines={1}>
        {title}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={2}>
        {description}
      </AppText>
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  card: {
    flex: 1,
    gap: spacing.xs,
    padding: spacing.lg,
    minHeight: 148,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  calm: { opacity: 0.78 },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: spacing.sm },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
}));
