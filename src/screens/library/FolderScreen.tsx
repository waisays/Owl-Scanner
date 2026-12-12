// FolderScreen.tsx - The documents inside one folder. Scans and photos can be captured
// straight into this folder; the menu renames or deletes the folder (its documents move
// back to the library root). Documents follow the Library's sort choice; long-press starts
// multi-select (move / delete). Reloads whenever the screen gains focus.
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { DocumentCard } from '../../components/ui/DocumentCard';
import { Grid } from '../../components/ui/Grid';
import { DocumentCardSkeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/EmptyState';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import * as documentsRepo from '../../db/documents';
import * as foldersRepo from '../../db/folders';
import { useCaptureFlow } from '../../hooks/useCaptureFlow';
import { useDocumentSelection } from '../../hooks/useDocumentSelection';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { useLibraryStore } from '../../store/libraryStore';
import { useSettingsStore } from '../../store/settingsStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord, Folder } from '../../types/models';
import { spacing, makeStyles } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

type FolderAction = 'rename' | 'delete';

export function FolderScreen({ navigation, route }: RootStackScreenProps<'Folder'>) {
  const styles = useStyles();
  const { folderId } = route.params;
  const { t } = useTranslation();
  const capture = useCaptureFlow();
  const sort = useSettingsStore((s) => s.documentSort);
  const view = useSettingsStore((s) => s.libraryView);
  const [folder, setFolder] = useState<Folder | null>(null);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextFolder, docs] = await Promise.all([
        foldersRepo.getFolder(folderId),
        documentsRepo.listDocumentsInFolder(folderId, sort),
      ]);
      setFolder(nextFolder);
      setDocuments(docs);
    } catch (e) {
      logError('folder.load', e);
      showToast(userMessage(e), 'error');
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [folderId, sort]);

  const visibleIds = useMemo(() => documents.map((d) => d.id), [documents]);
  const selection = useDocumentSelection({
    visibleIds,
    currentFolderId: folderId,
    onChanged: () => void load(),
  });

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: folder?.name ?? '' });
  }, [navigation, folder?.name]);

  const openDocument = (doc: DocumentRecord) =>
    selection.onRowPress(doc.id, () => navigation.navigate('Document', { documentId: doc.id }));

  const toggleFavorite = async (doc: DocumentRecord) => {
    if (await useLibraryStore.getState().setFavorite(doc.id, !doc.isFavorite)) await load();
  };

  const rename = async (name: string) => {
    setRenaming(false);
    if (await useLibraryStore.getState().renameFolder(folderId, name)) {
      successFeedback();
      showToast(t('library.folderRenamed'), 'success');
      await load();
    }
  };

  const confirmDelete = (current: Folder) => {
    Alert.alert(t('library.deleteFolderTitle'), t('library.deleteFolderBody', { name: current.name }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          if (await useLibraryStore.getState().deleteFolder(current.id)) {
            showToast(t('library.folderDeleted'), 'success');
            navigation.goBack();
          }
        },
      },
    ]);
  };

  if (loaded && !folder) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={t('errors.notFound')} body={t('library.emptyBody')} />
      </Screen>
    );
  }

  const choices: Choice<FolderAction>[] = [
    { key: 'rename', label: t('library.renameFolder'), icon: 'edit' },
    { key: 'delete', label: t('common.delete'), icon: 'trash', destructive: true },
  ];

  return (
    <Screen edges={['bottom']} refreshing={loading} onRefresh={() => void load()}>
      <View style={styles.row}>
        <Button
          title={t('folder.scanHere')}
          icon="scanFrame"
          style={styles.flex}
          onPress={() => void capture.scan({ folderId })}
        />
        <Button title={t('document.more')} variant="ghost" onPress={() => setMenu(true)} />
      </View>
      <Button
        title={t('folder.importHere')}
        icon="image"
        variant="secondary"
        onPress={() => void capture.gallery({ folderId })}
      />

      {!loaded ? (
        <Grid>
          {[0, 1, 2, 3].map((i) => (
            <DocumentCardSkeleton key={i} />
          ))}
        </Grid>
      ) : documents.length === 0 ? (
        <EmptyState title={t('folder.emptyTitle')} body={t('folder.emptyBody')} />
      ) : documents.length > 0 ? (
        <Animated.View entering={FadeInDown.duration(350)} style={styles.list}>
          {selection.bar}
          {view === 'grid' ? (
            <Grid>
              {documents.map((doc) => (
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
              {documents.map((doc) => (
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
          )}
        </Animated.View>
      ) : null}

      <ChoiceSheet
        visible={menu}
        title={folder?.name ?? ''}
        choices={choices}
        onSelect={(action) => {
          if (!folder) return;
          if (action === 'rename') setRenaming(true);
          else confirmDelete(folder);
        }}
        onClose={() => setMenu(false)}
      />
      <PromptModal
        visible={renaming}
        title={t('library.renameFolder')}
        label={t('library.folderName')}
        placeholder={t('library.folderNamePlaceholder')}
        initialValue={folder?.name ?? ''}
        confirmLabel={t('common.save')}
        onConfirm={(name) => void rename(name)}
        onCancel={() => setRenaming(false)}
      />
      {selection.sheet}
      <BusyOverlay visible={capture.busyMessage !== null} message={capture.busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  list: { gap: spacing.lg },
}));
