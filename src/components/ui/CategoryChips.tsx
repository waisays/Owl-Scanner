// CategoryChips.tsx - Horizontally scrolling row of category pills (icon + label).
// The selected pill is amber. Scroll direction follows the layout (RTL in Urdu).
import { ScrollView } from 'react-native';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { AppText } from '../AppText';
import { Icon, type IconName } from '../Icon';
import { PressableScale } from '../PressableScale';

export type Category<K extends string> = { key: K; label: string; icon: IconName };

type Props<K extends string> = {
  items: Category<K>[];
  selected: K;
  onSelect: (key: K) => void;
};

export function CategoryChips<K extends string>({ items, selected, onSelect }: Props<K>) {
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}
    >
      {items.map((item) => {
        const active = item.key === selected;
        return (
          <PressableScale
            key={item.key}
            onPress={() => onSelect(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.chip, active && styles.active]}
          >
            <Icon name={item.icon} size={18} color={active ? colors.onAccent : colors.textMuted} />
            <AppText variant="caption" color={active ? 'onAccent' : 'text'} numberOfLines={1}>
              {item.label}
            </AppText>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const useStyles = makeStyles(() => ({
  // Bleed to the screen edges so chips scroll under the page padding.
  scroll: { marginHorizontal: -spacing.xl, flexGrow: 0 },
  row: { gap: spacing.sm, paddingHorizontal: spacing.xl },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  active: { backgroundColor: colors.accent, borderColor: colors.accent },
}));
