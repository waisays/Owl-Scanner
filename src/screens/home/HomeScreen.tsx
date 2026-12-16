// HomeScreen.tsx - Start tab: greeting with Owly, a search pill (opens the Library search),
// library stats and shelves of cards: recent scans, favourites and folders. Shelves
// without data are hidden. Data comes from SQLite through libraryStore and reloads
// whenever the tab gains focus; skeletons show during the very first load.
import { useCallback } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { AdBanner } from '../../components/AdBanner';
import { EmptyState } from '../../components/EmptyState';
import { Icon, type IconName } from '../../components/Icon';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { CarouselSection } from '../../components/ui/CarouselSection';
import { DocumentCard } from '../../components/ui/DocumentCard';
import { FolderCard } from '../../components/ui/FolderCard';
import { SearchPill } from '../../components/ui/SearchPill';
import { DocumentCardSkeleton, Skeleton } from '../../components/ui/Skeleton';
import type { TabScreenProps } from '../../navigation/types';
import { useLibraryStore } from '../../store/libraryStore';
import type { DocumentRecord } from '../../types/models';
import { colors, makeStyles, radii, shadows, spacing, type ColorName } from '../../theme';
import { dayPart } from '../../utils/dates';
import { formatNumber } from '../../utils/format';

const GREETING = {
  morning: 'home.greetingMorning',
  afternoon: 'home.greetingAfternoon',
  evening: 'home.greetingEvening',
  night: 'home.greetingNight',
} as const;

// Width of one card on a shelf: about two and a half cards fit on a phone screen.
const SHELF_CARD_WIDTH = 150;

type Stat = { label: string; value: string; icon: IconName; tint: ColorName; tintSoft: ColorName };

export function HomeScreen({ navigation }: TabScreenProps<'Home'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { stats, recentDocuments, favoriteDocuments, folders, loading, loaded, refresh, setFavorite } =
    useLibraryStore();

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const statItems: Stat[] = [
    { label: t('home.statDocuments'), value: formatNumber(stats.documents), icon: 'file', tint: 'accent', tintSoft: 'accentSoft' },
    { label: t('home.statPages'), value: formatNumber(stats.pages), icon: 'scanFrame', tint: 'secondary', tintSoft: 'secondarySoft' },
    { label: t('home.statFolders'), value: formatNumber(stats.folders), icon: 'library', tint: 'info', tintSoft: 'infoSoft' },
  ];

  const openDocument = (doc: DocumentRecord) => navigation.navigate('Document', { documentId: doc.id });

  const shelfCard = (doc: DocumentRecord) => (
    <DocumentCard
      key={doc.id}
      document={doc}
      width={SHELF_CARD_WIDTH}
      onPress={() => openDocument(doc)}
      onToggleFavorite={() => void setFavorite(doc.id, !doc.isFavorite)}
    />
  );

  return (
    <Screen refreshing={loading && loaded} onRefresh={refresh}>
      <Animated.View entering={FadeInDown.duration(400)} style={styles.hero}>
        <View style={styles.heroText}>
          <AppText variant="bodyStrong" color="accent">
            {t(GREETING[dayPart()])}
          </AppText>
          <AppText variant="display" accessibilityRole="header">
            {t('home.headline')}
          </AppText>
        </View>
        <OwlLogo size={80} />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(60).duration(400)}>
        <SearchPill
          placeholder={t('ui.searchPlaceholder')}
          onPress={() => navigation.navigate('Library', { focusSearch: true })}
        />
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(120).duration(400)} style={styles.stats}>
        {statItems.map((item) =>
          loaded ? (
            <View key={item.label} style={[styles.stat, { backgroundColor: colors[item.tintSoft] }]}>
              <Icon name={item.icon} size={20} color={colors[item.tint]} />
              <AppText variant="title">{item.value}</AppText>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>
                {item.label}
              </AppText>
            </View>
          ) : (
            <Skeleton key={item.label} height={112} radius={radii.card} style={styles.flex} />
          ),
        )}
      </Animated.View>

      {!loaded ? (
        <View style={styles.skeletonShelf}>
          <Skeleton width="45%" height={22} />
          <View style={styles.skeletonRow}>
            <DocumentCardSkeleton width={SHELF_CARD_WIDTH} />
            <DocumentCardSkeleton width={SHELF_CARD_WIDTH} />
          </View>
        </View>
      ) : recentDocuments.length === 0 ? (
        <EmptyState
          title={t('home.emptyTitle')}
          body={t('home.emptyBody')}
          actionLabel={t('home.scanCta')}
          onAction={() => navigation.navigate('Scan')}
        />
      ) : (
        <>
          <CarouselSection
            title={t('home.recentScans')}
            seeAllLabel={t('home.seeAll')}
            onSeeAll={() => navigation.navigate('Library')}
            delay={160}
          >
            {recentDocuments.map(shelfCard)}
          </CarouselSection>

          {favoriteDocuments.length > 0 ? (
            <CarouselSection title={t('home.favorites')} delay={200}>
              {favoriteDocuments.map(shelfCard)}
            </CarouselSection>
          ) : null}

          {folders.length > 0 ? (
            <CarouselSection
              title={t('home.collections')}
              seeAllLabel={t('home.seeAll')}
              onSeeAll={() => navigation.navigate('Library')}
              delay={240}
            >
              {folders.map((folder) => (
                <FolderCard
                  key={folder.id}
                  folder={folder}
                  width={SHELF_CARD_WIDTH}
                  onPress={() => navigation.navigate('Folder', { folderId: folder.id })}
                />
              ))}
            </CarouselSection>
          ) : null}
        </>
      )}

      {/* Free plan only; the ads switch (src/config/ads.ts) decides. */}
      <AdBanner placement="home" onRemoveAds={() => navigation.navigate('Paywall')} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  heroText: { flex: 1, gap: spacing.xs },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: {
    flex: 1,
    minHeight: 112,
    padding: spacing.lg,
    borderRadius: radii.card,
    gap: spacing.xs,
    ...shadows.none,
  },
  flex: { flex: 1 },
  skeletonShelf: { gap: spacing.md },
  skeletonRow: { flexDirection: 'row', gap: spacing.lg },
}));
