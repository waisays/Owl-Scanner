// DocumentRow.tsx - One document in a list: thumbnail (or owl placeholder tile), title,
// page count and last change date. In selection mode a round check mark at the start
// shows whether the document is picked.
import { Image, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DocumentRecord } from '../types/models';
import { formatShortDate } from '../utils/dates';
import { colors, radii, spacing, makeStyles } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  document: DocumentRecord;
  onPress?: () => void;
  onLongPress?: () => void;
  /** undefined = normal row; true/false = selection mode, picked or not. */
  selected?: boolean;
};

export function DocumentRow({ document, onPress, onLongPress, selected }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  const selecting = selected !== undefined;
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.row}
      pressedScale={0.98}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
    >
      {selecting ? (
        <View style={[styles.mark, selected && styles.markOn]}>
          {selected ? <Icon name="check" size={14} color={colors.onAccent} strokeWidth={3} /> : null}
        </View>
      ) : null}
      <View style={styles.thumb}>
        {document.thumbnailUri ? (
          <Image source={{ uri: document.thumbnailUri }} style={styles.image} resizeMode="cover" />
        ) : (
          <Icon name="file" size={24} color={colors.accent} />
        )}
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {document.title}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {t('common.pages', { count: document.pageCount })} ·{' '}
          {t('library.updated', { date: formatShortDate(document.updatedAt) })}
        </AppText>
      </View>
      {document.isLocked ? <Icon name="lock" size={18} color={colors.textFaint} /> : null}
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  thumb: {
    width: 48,
    height: 60,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  text: { flex: 1, gap: spacing.xxs },
  mark: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markOn: { backgroundColor: colors.accent, borderColor: colors.accent },
}));
