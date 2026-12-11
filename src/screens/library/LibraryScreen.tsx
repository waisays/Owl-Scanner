// LibraryScreen.tsx - Library tab: folders (create, rename, delete) and documents at the
// library root. Tap a folder to open it, long-press for its actions. All changes go to SQLite.
import { useCallback, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { DocumentRow } from '../../components/DocumentRow';
import { EmptyState } from '../../components/EmptyState';
import { ListItem } from '../../components/ListItem';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import type { TabScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { FolderWithCount } from '../../types/models';
import { spacing } from '../../theme';

type PromptState = { mode: 'create' } | { mode: 'rename'; folder: FolderWithCount } | null;

export function LibraryScreen({ navigation }: TabScreenProps<'Library'>) {
  const { t } = useTranslation();
  const { folders, rootDocuments, loading, refresh, createFolder, renameFolder, deleteFolder } =
    useLibraryStore();
  const [prompt, setPrompt] = useState<PromptState>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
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
      {isEmpty ? (
        <EmptyState
          title={t('library.emptyTitle')}
          body={t('library.emptyBody')}
          actionLabel={t('home.scanCta')}
          onAction={() => navigation.navigate('Scan')}
        />
      ) : null}

      {folders.length > 0 ? (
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

      {rootDocuments.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(80).duration(350)}>
          <SectionHeader title={t('library.documents')} />
          <Card>
            {rootDocuments.map((doc) => (
              <DocumentRow
                key={doc.id}
                document={doc}
                onPress={() => navigation.navigate('Document', { documentId: doc.id })}
              />
            ))}
          </Card>
        </Animated.View>
      ) : null}

      {!isEmpty ? (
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: spacing.xs },
});
