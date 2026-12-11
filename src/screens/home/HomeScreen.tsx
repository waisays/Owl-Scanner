// HomeScreen.tsx - Start tab: greeting, library stats and the most recent documents.
// Data comes from SQLite through libraryStore and reloads whenever the tab gains focus.
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { DocumentRow } from '../../components/DocumentRow';
import { EmptyState } from '../../components/EmptyState';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import type { TabScreenProps } from '../../navigation/types';
import { useLibraryStore } from '../../store/libraryStore';
import { spacing, type ColorName } from '../../theme';
import { dayPart } from '../../utils/dates';

const GREETING = {
  morning: 'home.greetingMorning',
  afternoon: 'home.greetingAfternoon',
  evening: 'home.greetingEvening',
  night: 'home.greetingNight',
} as const;

export function HomeScreen({ navigation }: TabScreenProps<'Home'>) {
  const { t } = useTranslation();
  const { stats, recentDocuments, loading, refresh } = useLibraryStore();

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const statItems: { label: string; value: number; color: ColorName }[] = [
    { label: t('home.statDocuments'), value: stats.documents, color: 'accent' },
    { label: t('home.statPages'), value: stats.pages, color: 'secondary' },
    { label: t('home.statFolders'), value: stats.folders, color: 'text' },
  ];

  return (
    <Screen refreshing={loading} onRefresh={refresh}>
      <Animated.View entering={FadeInDown.duration(400)} style={styles.hero}>
        <View style={styles.heroText}>
          <AppText variant="caption" color="accent">
            {t(GREETING[dayPart()])}
          </AppText>
          <AppText variant="display">{t('home.headline')}</AppText>
        </View>
        <OwlLogo size={84} />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(400)} style={styles.stats}>
        {statItems.map((item) => (
          <Card key={item.label} style={styles.stat}>
            <AppText variant="title" color={item.color}>
              {item.value}
            </AppText>
            <AppText variant="caption" color="textMuted" numberOfLines={1}>
              {item.label}
            </AppText>
          </Card>
        ))}
      </Animated.View>

      {recentDocuments.length === 0 ? (
        <EmptyState
          title={t('home.emptyTitle')}
          body={t('home.emptyBody')}
          actionLabel={t('home.scanCta')}
          onAction={() => navigation.navigate('Scan')}
        />
      ) : (
        <Animated.View entering={FadeInDown.delay(160).duration(400)}>
          <SectionHeader
            title={t('home.recent')}
            actionLabel={t('home.seeAll')}
            onAction={() => navigation.navigate('Library')}
          />
          <Card>
            {recentDocuments.map((doc) => (
              <DocumentRow
                key={doc.id}
                document={doc}
                onPress={() => navigation.navigate('Document', { documentId: doc.id })}
              />
            ))}
          </Card>
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroText: { flex: 1, gap: spacing.xs },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xxs },
});
