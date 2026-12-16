// LibraryScreen.tsx - Library tab. A search pill finds documents in every folder by name
// or page text (its filter button opens the sort options); category chips narrow the
// list (all, scans, PDFs, favourites); folders show as tiles (tap to open, long-press for
// a rename/delete sheet); documents show as an image grid or a compact list. Long-pressing
// a document starts multi-select (move / delete). All changes go to SQLite.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { AdBanner } from '../../components/AdBanner';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import { CategoryChips, type Category } from '../../components/ui/CategoryChips';
import { DocumentCard } from '../../components/ui/DocumentCard';
import { FolderCard } from '../../components/ui/FolderCard';
import { Grid } from '../../components/ui/Grid';
import { SearchPill } from '../../components/ui/SearchPill';
import { DocumentCardSkeleton } from '../../components/ui/Skeleton';
import { DOCUMENT_SORTS, listAllDocuments, searchDocuments, type DocumentSort } from '../../db/documents';
import { useDocumentSelection } from '../../hooks/useDocumentSelection';
import type { TabScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { useLibraryStore } from '../../store/libraryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord, FolderWithCount } from '../../types/models';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

type PromptState = { mode: 'create' } | { mode: 'rename'; folder: FolderWithCount } | null;
type CategoryKey = 'all' | 'scans' | 'pdfs' | 'favorites';
type FolderAction = 'rename' | 'delete';

// Stable empty list so memoized ids do not change on every render.
const NO_DOCUMENTS: DocumentRecord[] = [];

// Wait this long after the last keystroke before querying SQLite.
const SEARCH_DEBOUNCE_MS = 250;

const SORT_LABEL_KEY = {
  updated: 'library.sortUpdated',
  created: 'library.sortCreated',
  title: 'library.sortTitleAsc',
  pages: 'library.sortPages',
} as const satisfies Record<DocumentSort, string>;

const CATEGORY_FILTER: Record<CategoryKey, (d: DocumentRecord) => boolean> = {
  all: () => true,
  scans: (d) => d.kind === 'scan',
  pdfs: (d) => d.kind === 'pdf',
  favorites: (d) => d.isFavorite,
};

export function LibraryScreen({ navigation, route }: TabScreenProps<'Library'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { folders, rootDocuments, loading, loaded, refresh, createFolder, renameFolder, deleteFolder, setFavorite } =
    useLibraryStore();
  const sort = useSettingsStore((s) => s.documentSort);
  const setSort = useSettingsStore((s) => s.setDocumentSort);
  const view = useSettingsStore((s) => s.libraryView);
  const setView = useSettingsStore((s) => s.setLibraryView);
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [folderMenu, setFolderMenu] = useState<FolderWithCount | null>(null);
  const [category, setCategory] = useState<CategoryKey>('all');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DocumentRecord[] | null>(null);
  const [allDocuments, setAllDocuments] = useState<DocumentRecord[] | null>(null);
  // Bumped after edits so open searches and category lists re-run with fresh data.
  const [version, setVersion] = useState(0);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      setVersion((v) => v + 1);
    }, [refresh]),
  );

  // Debounced search across the whole library. `cancelled` drops answers to old queries.
  const searching = query.trim().length > 0;
  useEffect(() => {
    if (!searching) {
      setResults(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      searchDocuments(query, sort)
        .then((found) => {
          if (!cancelled) setResults(found);
        })
        .catch((e: unknown) => {
          logError('library.search', e);
          if (!cancelled) showToast(userMessage(e), 'error');
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, searching, sort, version]);

  // A category other than "all" lists matching documents from every folder.
  const filtering = category !== 'all';
  useEffect(() => {
    if (!filtering || searching) return undefined;
    let cancelled = false;
    listAllDocuments(sort)
      .then((docs) => {
        if (!cancelled) setAllDocuments(docs);
      })
      .catch((e: unknown) => {
        logError('library.category', e);
        if (!cancelled) showToast(userMessage(e), 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [filtering, searching, sort, version]);

  const source = searching ? results : filtering ? allDocuments : rootDocuments;
  const listedDocuments = useMemo(
    () => (source ?? NO_DOCUMENTS).filter(CATEGORY_FILTER[category]),
    [source, category],
  );
  const visibleIds = useMemo(() => listedDocuments.map((d) => d.id), [listedDocuments]);
  const selection = useDocumentSelection({
    visibleIds,
    // Root list: documents live in the library root; otherwise they come from anywhere.
    currentFolderId: searching || filtering ? undefined : null,
    onChanged: () => setVersion((v) => v + 1),
  });

  const changeSort = (next: DocumentSort) => {
    setSort(next);
    void refresh(); // the store reads the new sort from settings
  };

  const toggleFavorite = async (doc: DocumentRecord) => {
    if (await setFavorite(doc.id, !doc.isFavorite)) setVersion((v) => v + 1);
  };

  const sortChoices: Choice<DocumentSort>[] = DOCUMENT_SORTS.map((key) => ({
    key,
    label: t(SORT_LABEL_KEY[key]),
    icon: 'sort',
    selected: key === sort,
  }));

  const categories: Category<CategoryKey>[] = [
    { key: 'all', label: t('library.catAll'), icon: 'grid' },
    { key: 'scans', label: t('library.catScans'), icon: 'scanFrame' },
    { key: 'pdfs', label: t('library.catPdfs'), icon: 'file' },
    { key: 'favorites', label: t('library.catFavorites'), icon: 'heart' },
  ];

  const openDocument = (doc: DocumentRecord) =>
    selection.onRowPress(doc.id, () => navigation.navigate('Document', { documentId: doc.id }));

  const renderDocuments = (docs: DocumentRecord[]): ReactNode =>
    view === 'grid' ? (
      <Grid>
        {docs.map((doc) => (
          <DocumentCard
            key={doc.id}
            document={doc}
            selected={selection.selectedState(doc.id)}
            onPress={() => openDocument(doc)}
            onLongPress={() => selection.onRowLongPress(doc.id)}
            onToggleFavorite={() => void toggleFavorite(doc)}
          />
        ))}
      </Grid>
    ) : (
      <Card>
        {docs.map((doc) => (
          <DocumentCard
            key={doc.id}
            variant="list"
            document={doc}
            selected={selection.selectedState(doc.id)}
            onPress={() => openDocument(doc)}
            onLongPress={() => selection.onRowLongPress(doc.id)}
            onToggleFavorite={() => void toggleFavorite(doc)}
          />
        ))}
      </Card>
    );

  const onPromptConfirm = async (name: string) => {
    const current = prompt;
    setPrompt(null);
    if (!current) return;
    const ok =
      current.mode === 'create'
        ? await createFolder(name)
        : await renameFolder(current.folder.id, name);
    if (ok) {
      successFeedback();
      showToast(t(current.mode === 'create' ? 'library.folderCreated' : 'library.folderRenamed'), 'success');
    }
  };

  const confirmDelete = (folder: FolderWithCount) => {
    Alert.alert(t('library.deleteFolderTitle'), t('library.deleteFolderBody', { name: folder.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          if (await deleteFolder(folder.id)) showToast(t('library.folderDeleted'), 'success');
        },
      },
    ]);
  };

  const folderChoices: Choice<FolderAction>[] = [
    { key: 'rename', label: t('library.renameFolder'), icon: 'edit' },
    { key: 'delete', label: t('common.delete'), icon: 'trash', destructive: true },
  ];

  const libraryEmpty = loaded && folders.length === 0 && rootDocuments.length === 0;
  const showFolders = !searching && !filtering && folders.length > 0;
  const listReady = searching ? results !== null : filtering ? allDocuments !== null : loaded;

  return (
    <Screen
      title={t('library.title')}
      refreshing={loading && loaded}
      onRefresh={refresh}
      headerRight={
        <Button
          title={t('library.newFolder')}
          icon="plus"
          variant="secondary"
          onPress={() => setPrompt({ mode: 'create' })}
        />
      }
    >
      {libraryEmpty ? (
        <EmptyState
          title={t('library.emptyTitle')}
          body={t('library.emptyBody')}
          actionLabel={t('home.scanCta')}
          onAction={() => navigation.navigate('Scan')}
        />
      ) : (
        <>
          <SearchPill
            placeholder={t('ui.searchPlaceholder')}
            value={query}
            onChangeText={setQuery}
            clearLabel={t('library.clearSearch')}
            onFilterPress={() => setSortOpen(true)}
            filterLabel={t('ui.filter')}
            autoFocus={route.params?.focusSearch === true}
          />
          <CategoryChips items={categories} selected={category} onSelect={setCategory} />
        </>
      )}

      {selection.bar}

      {showFolders ? (
        <Animated.View entering={FadeInDown.duration(350)} layout={LinearTransition} style={styles.section}>
          <AppText variant="heading">{t('library.folders')}</AppText>
          <Grid>
            {folders.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                onPress={() => navigation.navigate('Folder', { folderId: folder.id })}
                onLongPress={() => setFolderMenu(folder)}
              />
            ))}
          </Grid>
        </Animated.View>
      ) : null}

      {!libraryEmpty ? (
        <Animated.View entering={FadeInDown.delay(80).duration(350)} style={styles.section}>
          <View style={styles.listHeader}>
            <AppText variant="heading" style={styles.flex}>
              {searching ? t('library.results') : t('library.documents')}
            </AppText>
            <AppText variant="caption" color="textMuted">
              {t(SORT_LABEL_KEY[sort])}
            </AppText>
            <PressableScale
              onPress={() => setView(view === 'grid' ? 'list' : 'grid')}
              style={styles.viewToggle}
              accessibilityLabel={view === 'grid' ? t('library.viewList') : t('library.viewGrid')}
              pressedScale={0.92}
            >
              <Icon name={view === 'grid' ? 'list' : 'grid'} size={20} color={colors.text} />
            </PressableScale>
          </View>

          {!listReady ? (
            <Grid>
              <DocumentCardSkeleton />
              <DocumentCardSkeleton />
            </Grid>
          ) : listedDocuments.length === 0 ? (
            searching ? (
              <EmptyState title={t('library.noResultsTitle')} body={t('library.noResultsBody', { query: query.trim() })} />
            ) : (
              <EmptyState title={t('library.emptyCategoryTitle')} body={t('library.emptyCategoryBody')} />
            )
          ) : (
            <>
              {renderDocuments(listedDocuments)}
              {listedDocuments.length > 1 && !selection.active ? (
                <AppText variant="caption" color="textFaint" align="center">
                  {t('library.selectHint')}
                </AppText>
              ) : null}
            </>
          )}
        </Animated.View>
      ) : null}

      {/* Free plan only; hidden while picking documents so it never sits under the action bar. */}
      {!selection.active ? <AdBanner placement="library" onRemoveAds={() => navigation.navigate('Paywall')} /> : null}

      <PromptModal
        visible={prompt !== null}
        title={prompt?.mode === 'rename' ? t('library.renameFolder') : t('library.newFolder')}
        label={t('library.folderName')}
        placeholder={t('library.folderNamePlaceholder')}
        initialValue={prompt?.mode === 'rename' ? prompt.folder.name : ''}
        confirmLabel={prompt?.mode === 'rename' ? t('common.save') : t('common.create')}
        onConfirm={onPromptConfirm}
        onCancel={() => setPrompt(null)}
      />
      <ChoiceSheet
        visible={sortOpen}
        title={t('library.sortTitle')}
        choices={sortChoices}
        onSelect={changeSort}
        onClose={() => setSortOpen(false)}
      />
      <ChoiceSheet
        visible={folderMenu !== null}
        title={folderMenu?.name ?? t('library.folderActions')}
        choices={folderChoices}
        onSelect={(action) => {
          const folder = folderMenu;
          if (!folder) return;
          if (action === 'rename') setPrompt({ mode: 'rename', folder });
          else confirmDelete(folder);
        }}
        onClose={() => setFolderMenu(null)}
      />
      {selection.sheet}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  section: { gap: spacing.md },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  viewToggle: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
