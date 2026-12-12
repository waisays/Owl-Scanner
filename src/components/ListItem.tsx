// ListItem.tsx - A row with a round icon badge, title, optional subtitle and trailing
// element. Uses row layout so it mirrors automatically in RTL (Urdu).
import type { ReactNode } from 'react';
import { I18nManager, View } from 'react-native';
import { colors, radii, spacing, type ColorName, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  icon: IconName;
  title: string;
  subtitle?: string;
  iconColor?: ColorName;
  trailing?: ReactNode;
  showChevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
};

export function ListItem({
  icon,
  title,
  subtitle,
  iconColor = 'accent',
  trailing,
  showChevron = false,
  onPress,
  onLongPress,
}: Props) {
  const styles = useStyles();
  const content = (
    <>
      <View style={styles.badge}>
        <Icon name={icon} size={22} color={colors[iconColor]} />
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {showChevron ? (
        // The chevron points "forward", so it flips in RTL.
        <View style={I18nManager.isRTL ? styles.flip : undefined}>
          <Icon name="chevron" size={18} color={colors.textFaint} />
        </View>
      ) : null}
    </>
  );

  if (!onPress && !onLongPress) return <View style={styles.row}>{content}</View>;
  return (
    <PressableScale onPress={onPress} onLongPress={onLongPress} style={styles.row} pressedScale={0.98}>
      {content}
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: spacing.xxs },
  flip: { transform: [{ scaleX: -1 }] },
}));
