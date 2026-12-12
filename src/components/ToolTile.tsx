// ToolTile.tsx - Square tile for the Toolbox and Scan grids: icon badge, label, and an
// optional "Soon" chip for tools that ship in a later update.
import { StyleSheet, View } from 'react-native';
import { colors, radii, spacing, type ColorName, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  icon: IconName;
  label: string;
  tint?: ColorName;
  badge?: string;
  onPress: () => void;
};

export function ToolTile({ icon, label, tint = 'accent', badge, onPress }: Props) {
  const styles = useStyles();
  return (
    <PressableScale onPress={onPress} style={styles.tile} accessibilityLabel={label}>
      <View style={[styles.iconWrap, { backgroundColor: tint === 'secondary' ? colors.secondarySoft : colors.accentSoft }]}>
        <Icon name={icon} size={26} color={colors[tint]} />
      </View>
      <AppText variant="caption" align="center" numberOfLines={2}>
        {label}
      </AppText>
      {badge ? (
        <View style={styles.badge}>
          <AppText variant="label" color="textMuted">
            {badge}
          </AppText>
        </View>
      ) : null}
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  tile: {
    flexBasis: '30%',
    flexGrow: 1,
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    end: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
}));
