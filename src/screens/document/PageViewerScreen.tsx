// PageViewerScreen.tsx - Full-screen, swipeable view of a scanned document's pages,
// starting at the page that was tapped. The header shows "Page x of y", a Text button
// (read the visible page's text) and an Edit button that opens the page editor. Pages reload on focus, so
// edits show up right after saving. Swiping follows the reading direction (RTL in ar/ur).
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { pagerDirectionProps, useLayoutDirection } from '../../i18n/direction';
import * as pagesRepo from '../../db/pages';
import type { RootStackScreenProps } from '../../navigation/types';
import { showToast } from '../../store/toastStore';
import type { Page } from '../../types/models';
import { colors, spacing, makeStyles } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

export function PageViewerScreen({ navigation, route }: RootStackScreenProps<'PageViewer'>) {
  const styles = useStyles();
  const { documentId, initialIndex } = route.params;
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  // Page 1 starts at the reading start; in Arabic/Urdu the next page comes from the left.
  const pager = pagerDirectionProps(useLayoutDirection());
  const [pages, setPages] = useState<Page[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [index, setIndex] = useState(initialIndex);
  // The visible page, readable inside the focus callback without re-subscribing.
  const indexRef = useRef(initialIndex);
  indexRef.current = index;

  useFocusEffect(
    useCallback(() => {
      let active = true;
      pagesRepo
        .listPages(documentId)
        .then((list) => {
          if (!active) return;
          setPages(list);
          setIndex(Math.min(Math.max(indexRef.current, 0), Math.max(list.length - 1, 0)));
        })
        .catch((e: unknown) => {
          logError('pageViewer.load', e);
          showToast(userMessage(e), 'error');
        })
        .finally(() => {
          if (active) setLoaded(true);
        });
      return () => {
        active = false;
      };
    }, [documentId]),
  );

  const currentPage = pages[index];
  useLayoutEffect(() => {
    navigation.setOptions({
      title: pages.length > 0 ? t('review.pageOf', { current: index + 1, total: pages.length }) : '',
      headerRight: currentPage
        ? () => (
            <View style={styles.headerActions}>
              <Chip
                label={t('document.readText')}
                icon="text"
                onPress={() => navigation.navigate('ReadText', { documentId, pageId: currentPage.id })}
              />
              <Chip
                label={t('editor.title')}
                icon="edit"
                color="accent"
                onPress={() => navigation.navigate('PageEditor', { pageId: currentPage.id })}
              />
            </View>
          )
        : undefined,
    });
  }, [navigation, t, index, pages.length, currentPage, documentId]);

  // Every page is exactly one screen wide, which lets the list jump to any index.
  const getItemLayout = useCallback(
    (_: ArrayLike<Page> | null | undefined, i: number) => ({ length: width, offset: width * i, index: i }),
    [width],
  );

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== index) setIndex(next);
  };

  if (loaded && pages.length === 0) {
    return (
      <View style={styles.root}>
        <EmptyState title={t('document.noPages')} body={t('document.pageHint')} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {pages.length > 0 ? (
        <FlatList
          data={pages}
          keyExtractor={(p) => p.id}
          horizontal
          inverted={pager.inverted}
          style={pager.style}
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={getItemLayout}
          onMomentumScrollEnd={onScrollEnd}
          renderItem={({ item }) => (
            <View style={[styles.page, { width }]}>
              <Image source={{ uri: item.imageUri }} style={styles.image} resizeMode="contain" />
            </View>
          )}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background },
  page: { flex: 1, padding: spacing.md },
  image: { flex: 1, width: '100%' },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
}));
