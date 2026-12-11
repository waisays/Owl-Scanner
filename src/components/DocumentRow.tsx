// DocumentRow.tsx - One document in a list: thumbnail (or owl placeholder tile), title,
// page count and last change date.
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DocumentRecord } from '../types/models';
import { formatShortDate } from '../utils/dates';
import { colors, radii, spacing } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type Props = { document: DocumentRecord; onPress?: () => void; onLongPress?: () => void };

export function DocumentRow({ document, onPress, onLongPress }: Props) {
  const { t } = useTranslation();
  return (
    <PressableScale onPress={onPress} onLongPress={onLongPress} style={styles.row} pressedScale={0.98}>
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

const styles = StyleSheet.create({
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
});
