// LibraryScreen.tsx - Library tab: folders (create, rename, delete) and documents at the
// library root. Tap a folder to open it, long-press for its actions. A search field finds
// documents in every folder by name or page text; the sort choice orders document lists;
// long-pressing a document starts multi-select (move / delete). All changes go to SQLite.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { DocumentRow } from '../../components/DocumentRow';
import { EmptyState } from '../../components/EmptyState';
import { ListItem } from '../../components/ListItem';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import { SearchField } from '../../components/SearchField';
import { SectionHeader } from '../../components/SectionHeader';
import { DOCUMENT_SORTS, searchDocuments, type DocumentSort } from '../../db/documents';
import { useDocumentSelection } from '../../hooks/useDocumentSelection';
import type { TabScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { useLibraryStore } from '../../store/libraryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord, FolderWithCount } from '../../types/models';
import { spacing, makeStyles } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

type PromptState = { mode: 'create' } | { mode: 'rename'; folder: FolderWithCount } | null;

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

export function LibraryScreen({ navigation }: TabScreenProps<'Library'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { folders, rootDocuments, loading, refresh, createFolder, renameFolder, deleteFolder } =
    useLibraryStore();
  const sort = useSettingsStore((s) => s.documentSort);
  const setSort = useSettingsStore((s) => s.setDocumentSort);
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DocumentRecord[] | null>(null);
  // Bumped after edits so an open search re-runs with fresh data.
  const [searchVersion, setSearchVersion] = useState(0);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      setSearchVersion((v) => v + 1);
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
  }, [query, searching, sort, searchVersion]);

  const listedDocuments = searching ? (results ?? NO_DOCUMENTS) : rootDocuments;
  const visibleIds = useMemo(() => listedDocuments.map((d) => d.id), [listedDocuments]);
  const selection = useDocumentSelection({
    visibleIds,
    currentFolderId: searching ? undefined : null,
    onChanged: () => setSearchVersion((v) => v + 1),
  });

  const changeSort = (next: DocumentSort) => {
    setSort(next);
    void refresh(); // the store reads the new sort from settings
  };

  const sortChoices: Choice<DocumentSort>[] = DOCUMENT_SORTS.map((key) => ({
    key,
    label: t(SORT_LABEL_KEY[key]),
    icon: 'sort',
    selected: key === sort,
  }));

  const renderDocument = (doc: DocumentRecord) => (
    <DocumentRow
      key={doc.id}
      document={doc}
      selected={selection.selectedState(doc.id)}
      onPress={() =>
        selection.onRowPress(doc.id, () => navigation.navigate('Document', { documentId: doc.id }))
      }
      onLongPress={() => selection.onRowLongPress(doc.id)}
    />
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

  const openFolderActions = (folder: FolderWithCount) => {
    Alert.alert(folder.name, undefined, [
      { text: t('common.rename'), onPress: () => setPrompt({ mode: 'rename', folder }) },
      { text: t('common.delete'), style: 'destructive', onPress: () => confirmDelete(folder) },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  };

  const isEmpty = folders.length === 0 && rootDocuments.length === 0;

  return (
    <Screen
      title={t('library.title')}
      refreshing={loading}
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
      {!isEmpty ? (
        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('library.searchPlaceholder')}
          clearLabel={t('library.clearSearch')}
        />
      ) : null}

      {!isEmpty && !selection.active ? (
        <View style={styles.toolbar}>
          <AppText variant="caption" color="textFaint" style={styles.hint}>
            {listedDocuments.length > 1 ? t('library.selectHint') : ''}
          </AppText>
          <Chip label={t(SORT_LABEL_KEY[sort])} icon="sort" onPress={() => setSortOpen(true)} />
        </View>
      ) : null}

      {selection.bar}

      {searching ? (
        results === null ? null : results.length === 0 ? (
          <EmptyState title={t('library.noResultsTitle')} body={t('library.noResultsBody', { query: query.trim() })} />
        ) : (
          <Animated.View entering={FadeInDown.duration(250)}>
            <SectionHeader title={t('library.results')} />
            <Card>{results.map(renderDocument)}</Card>
          </Animated.View>
        )
      ) : null}

      {isEmpty ? (
        <EmptyState
          title={t('library.emptyTitle')}
          body={t('library.emptyBody')}
          actionLabel={t('home.scanCta')}
          onAction={() => navigation.navigate('Scan')}
        />
      ) : null}

      {!searching && folders.length > 0 ? (
        <Animated.View entering={FadeInDown.duration(350)} layout={LinearTransition}>
          <SectionHeader title={t('library.folders')} />
          <Card>
            {folders.map((folder) => (
              <ListItem
                key={folder.id}
                icon="library"
                title={folder.name}
                subtitle={t('common.documents', { count: folder.documentCount })}
                onLongPress={() => openFolderActions(folder)}
                onPress={() => navigation.navigate('Folder', { folderId: folder.id })}
                showChevron
              />
            ))}
          </Card>
        </Animated.View>
      ) : null}

      {!searching && rootDocuments.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(80).duration(350)}>
          <SectionHeader title={t('library.documents')} />
          <Card>{rootDocuments.map(renderDocument)}</Card>
        </Animated.View>
      ) : null}

      {!isEmpty && !searching ? (
        <AppText variant="caption" color="textFaint" align="center" style={styles.footer}>
          {t('common.documents', { count: rootDocuments.length + folders.reduce((n, f) => n + f.documentCount, 0) })}
        </AppText>
      ) : null}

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
      {selection.sheet}
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  footer: { marginTop: spacing.xs },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  hint: { flex: 1 },
}));
