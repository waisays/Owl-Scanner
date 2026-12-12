// FolderCard.tsx - A folder as a soft tinted tile (icon, name, document count), used in
// carousels and the Library grid.
import { View, type DimensionValue } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FolderWithCount } from '../../types/models';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';
import { AppText } from '../AppText';
import { Icon } from '../Icon';
import { PressableScale } from '../PressableScale';

type Props = {
  folder: FolderWithCount;
  width?: DimensionValue;
  onPress: () => void;
  onLongPress?: () => void;
};

export function FolderCard({ folder, width, onPress, onLongPress }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.card, width !== undefined ? { width } : null]}
      accessibilityLabel={`${folder.name}, ${t('common.documents', { count: folder.documentCount })}`}
    >
      <View style={styles.icon}>
        <Icon name="library" size={24} color={colors.accent} />
      </View>
      <AppText variant="bodyStrong" numberOfLines={1}>
        {folder.name}
      </AppText>
      <AppText variant="caption" color="textMuted" numberOfLines={1}>
        {t('common.documents', { count: folder.documentCount })}
      </AppText>
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
}));
