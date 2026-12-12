// DocumentCard.tsx - Image-first document card.
//   grid: 4:5 thumbnail (20px radius), favourite heart top-end, page-count badge,
//         one-line title, subtitle with date and type
//   list: compact row with a small thumbnail, for long lists
// In selection mode (selected !== undefined) a round check replaces the heart.
import { Image, View, type DimensionValue } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DocumentRecord } from '../../types/models';
import { formatShortDate } from '../../utils/dates';
import { colors, makeStyles, radii, shadows, spacing } from '../../theme';
import { AppText } from '../AppText';
import { Icon } from '../Icon';
import { PressableScale } from '../PressableScale';

type Props = {
  document: DocumentRecord;
  variant?: 'grid' | 'list';
  /** Fixed width (carousels). Grid cells stretch when omitted. */
  width?: DimensionValue;
  onPress?: () => void;
  onLongPress?: () => void;
  onToggleFavorite?: () => void;
  selected?: boolean;
};

export function DocumentCard({
  document,
  variant = 'grid',
  width,
  onPress,
  onLongPress,
  onToggleFavorite,
  selected,
}: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const selecting = selected !== undefined;
  const subtitle = `${formatShortDate(document.updatedAt)} · ${
    document.kind === 'pdf' ? t('ui.typePdf') : t('ui.typeScan')
  }`;

  const thumb = document.thumbnailUri ? (
    <Image source={{ uri: document.thumbnailUri }} style={styles.image} resizeMode="cover" />
  ) : (
    <Icon name="file" size={variant === 'grid' ? 40 : 24} color={colors.accent} />
  );

  const mark = selecting ? (
    <View style={[styles.mark, selected && styles.markOn]}>
      {selected ? <Icon name="check" size={14} color={colors.onAccent} strokeWidth={3} /> : null}
    </View>
  ) : onToggleFavorite ? (
    <PressableScale
      onPress={onToggleFavorite}
      hitSlop={8}
      pressedScale={0.85}
      style={styles.heart}
      accessibilityRole="button"
      accessibilityState={{ selected: document.isFavorite }}
      accessibilityLabel={document.isFavorite ? t('ui.unfavorite') : t('ui.favorite')}
    >
      <Icon
        name="heart"
        size={18}
        color={document.isFavorite ? colors.accent : colors.textMuted}
        fill={document.isFavorite ? colors.accent : 'none'}
      />
    </PressableScale>
  ) : null;

  const a11y = {
    accessibilityRole: selecting ? ('checkbox' as const) : ('button' as const),
    accessibilityState: selecting ? { checked: selected } : undefined,
    accessibilityLabel: `${document.title}, ${t('common.pages', { count: document.pageCount })}`,
  };

  if (variant === 'list') {
    return (
      <PressableScale onPress={onPress} onLongPress={onLongPress} style={styles.listRow} {...a11y}>
        <View style={styles.listThumb}>{thumb}</View>
        <View style={styles.listText}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {document.title}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {t('common.pages', { count: document.pageCount })} · {subtitle}
          </AppText>
        </View>
        {document.isLocked ? <Icon name="lock" size={18} color={colors.textFaint} /> : null}
        {mark}
      </PressableScale>
    );
  }

  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.card, width !== undefined ? { width } : styles.flex]}
      {...a11y}
    >
      <View style={[styles.thumb, selected && styles.thumbSelected]}>
        {thumb}
        <View style={styles.badge}>
          <AppText variant="label" color="white">
            {t('common.pages', { count: document.pageCount })}
          </AppText>
        </View>
        {mark ? <View style={styles.markSlot}>{mark}</View> : null}
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {document.title}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {subtitle}
        </AppText>
      </View>
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  flex: { flex: 1 },
  card: { gap: spacing.sm },
  thumb: {
    aspectRatio: 4 / 5,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadows.card,
  },
  thumbSelected: { borderWidth: 3, borderColor: colors.accent },
  image: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    start: spacing.sm,
    bottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(14, 20, 32, 0.72)', // dark scrim reads on any photo, both themes
  },
  markSlot: { position: 'absolute', top: spacing.sm, end: spacing.sm },
  heart: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  mark: {
    width: 26,
    height: 26,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: colors.textFaint,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { gap: spacing.xxs, paddingHorizontal: spacing.xs },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  listThumb: {
    width: 52,
    height: 65,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  listText: { flex: 1, gap: spacing.xxs },
}));
