// SelectionBar.tsx - Action strip shown while several documents are selected:
// selected count, select all / deselect all, move, delete and done.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { colors, radii, shadows, spacing, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Chip } from './Chip';

type Props = {
  count: number;
  allSelected: boolean;
  onToggleAll: () => void;
  onMove: () => void;
  onDelete: () => void;
  onDone: () => void;
};

export function SelectionBar({ count, allSelected, onToggleAll, onMove, onDelete, onDone }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const none = count === 0;
  return (
    <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOutUp.duration(180)} style={styles.root}>
      <View style={styles.header}>
        <AppText variant="subheading" style={styles.count} accessibilityLiveRegion="polite">
          {t('library.selected', { count })}
        </AppText>
        <Chip label={t('common.done')} icon="check" color="accent" onPress={onDone} />
      </View>
      <View style={styles.actions}>
        <Chip
          label={allSelected ? t('library.deselectAll') : t('library.selectAll')}
          onPress={onToggleAll}
        />
        <Chip label={t('library.moveSelected')} icon="library" disabled={none} onPress={onMove} />
        <Chip label={t('common.delete')} icon="trash" color="danger" disabled={none} onPress={onDelete} />
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles(() => ({
  root: {
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.accentSoft,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.card,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  count: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
