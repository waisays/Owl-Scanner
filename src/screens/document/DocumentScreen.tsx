// DocumentScreen.tsx - One document. Scans show a grid of their pages (tap = open the
// page viewer, long-press = edit, move earlier/later or delete); imported PDFs are shown with
// PdfViewer (react-native-pdf on phones, the browser viewer on web). The action row adds
// pages (scans) and opens a menu to share as PDF, rename, move to another folder or delete the document. Data reloads every time the screen gains
// focus, so pages added through the scan flow appear right away.
import { useCallback, useLayoutEffect, useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { PdfViewer } from '../../native/pdf';
import { EmptyState } from '../../components/EmptyState';
import { PressableScale } from '../../components/PressableScale';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import * as documentsRepo from '../../db/documents';
import * as pagesRepo from '../../db/pages';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { buildPdfFromPages, type PdfPageSize } from '../../services/pdf';
import { MIME, shareFile } from '../../services/share';
import { deletePageAndFile, reorderDocumentPages } from '../../services/storage';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord, Page } from '../../types/models';
import { colors, radii, spacing, makeStyles } from '../../theme';
import { formatShortDate } from '../../utils/dates';
import { logError, userMessage } from '../../utils/errors';

type DocAction = 'pdf' | 'pdfA4' | 'text' | 'rename' | 'move' | 'delete';
type PageAction = 'edit' | 'text' | 'earlier' | 'later' | 'delete';
/** Folder picker key for the library root (folder ids are UUIDs, so no clash). */
const ROOT_KEY = '__root__';

export function DocumentScreen({ navigation, route }: RootStackScreenProps<'Document'>) {
  const styles = useStyles();
  const { documentId } = route.params;
  const { t } = useTranslation();
  const folders = useLibraryStore((s) => s.folders);

  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [menu, setMenu] = useState(false);
  const [moveSheet, setMoveSheet] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [pageMenu, setPageMenu] = useState<Page | null>(null);
  const [pdfFailed, setPdfFailed] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [nextDoc, nextPages] = await Promise.all([
        documentsRepo.getDocument(documentId),
        pagesRepo.listPages(documentId),
      ]);
      setDoc(nextDoc);
      setPages(nextPages);
    } catch (e) {
      logError('document.load', e);
      showToast(userMessage(e), 'error');
    } finally {
      setLoaded(true);
    }
  }, [documentId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      void useLibraryStore.getState().refresh(); // folder names for the move picker
    }, [load]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: doc?.title ?? '' });
  }, [navigation, doc?.title]);

  /** Runs a change, reloads the document and the library, and reports errors. */
  const change = async (label: string, task: () => Promise<unknown>, successMessage?: string) => {
    try {
      await task();
      if (successMessage) {
        successFeedback();
        showToast(successMessage, 'success');
      }
    } catch (e) {
      logError(label, e);
      showToast(userMessage(e), 'error');
    } finally {
      await load();
      void useLibraryStore.getState().refresh();
    }
  };

  const confirmDelete = (current: DocumentRecord) => {
    Alert.alert(t('document.deleteTitle'), t('document.deleteBody', { name: current.title }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await documentsRepo.deleteDocument(current.id);
            successFeedback();
            showToast(t('document.deleted'), 'success');
            void useLibraryStore.getState().refresh();
            navigation.goBack();
          } catch (e) {
            logError('document.delete', e);
            showToast(userMessage(e), 'error');
          }
        },
      },
    ]);
  };

  /** Builds a PDF of all pages (imported PDFs are shared as they are) and opens the share sheet. */
  const sharePdf = async (current: DocumentRecord, pageSize: PdfPageSize) => {
    try {
      let uri = current.sourceUri;
      if (current.kind === 'scan') {
        setBusyMessage(t('document.buildingPdf', { done: 0, total: pages.length }));
        uri = await buildPdfFromPages(current.title, pages, {
          pageSize,
          onProgress: (done, total) => setBusyMessage(t('document.buildingPdf', { done, total })),
        });
      }
      setBusyMessage(null);
      if (!uri) throw new Error('document has no file');
      await shareFile(uri, MIME.pdf, current.title);
    } catch (e) {
      logError('document.sharePdf', e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  const onDocAction = (action: DocAction) => {
    if (!doc) return;
    if (action === 'pdf' || action === 'pdfA4') {
      void sharePdf(doc, action === 'pdfA4' ? 'a4' : 'fit');
      return;
    }
    if (action === 'text') navigation.navigate('ReadText', { documentId: doc.id });
    else if (action === 'rename') setRenaming(true);
    else if (action === 'move') setMoveSheet(true);
    else confirmDelete(doc);
  };

  const onPageAction = (page: Page, action: PageAction) => {
    if (action === 'edit') {
      navigation.navigate('PageEditor', { pageId: page.id });
      return;
    }
    if (action === 'text') {
      navigation.navigate('ReadText', { documentId, pageId: page.id });
      return;
    }
    if (action === 'delete') {
      void change('document.deletePage', () => deletePageAndFile(page), t('document.pageDeleted'));
      return;
    }
    const ids = pages.map((p) => p.id);
    const from = ids.indexOf(page.id);
    const to = action === 'earlier' ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(to, 0, page.id);
    void change('document.reorder', () => reorderDocumentPages(documentId, pages, ids));
  };

  if (loaded && !doc) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={t('errors.notFound')} body={t('library.emptyBody')} />
      </Screen>
    );
  }
  if (!doc) return <Screen edges={['bottom']}>{null}</Screen>;

  const isPdf = doc.kind === 'pdf';

  const docChoices: Choice<DocAction>[] = [
    ...(isPdf
      ? [{ key: 'pdf' as const, label: t('document.shareOriginalPdf'), icon: 'share' as const }]
      : pages.length > 0
        ? [
            { key: 'pdf' as const, label: t('document.sharePdf'), icon: 'share' as const },
            { key: 'pdfA4' as const, label: t('document.sharePdfA4'), icon: 'file' as const },
          ]
        : []),
    // Text reading needs page images, so imported PDFs do not get it (yet).
    ...(isPdf ? [] : [{ key: 'text' as const, label: t('document.readText'), icon: 'text' as const }]),
    { key: 'rename', label: t('document.rename'), icon: 'edit' },
    { key: 'move', label: t('document.move'), icon: 'library' },
    { key: 'delete', label: t('common.delete'), icon: 'trash', destructive: true },
  ];

  const folderChoices: Choice<string>[] = [
    { key: ROOT_KEY, label: t('review.noFolder'), icon: 'library', selected: doc.folderId === null },
    ...folders.map((f) => ({
      key: f.id,
      label: f.name,
      icon: 'library' as const,
      subtitle: t('common.documents', { count: f.documentCount }),
      selected: f.id === doc.folderId,
    })),
  ];

  const pageIndex = pageMenu ? pages.findIndex((p) => p.id === pageMenu.id) : -1;
  const pageChoices: Choice<PageAction>[] = [
    { key: 'edit', label: t('document.editPage'), icon: 'edit' },
    { key: 'text', label: t('document.readText'), icon: 'text' },
    ...(pageIndex > 0 ? [{ key: 'earlier' as const, label: t('document.movePageEarlier'), icon: 'chevron' as const }] : []),
    ...(pageIndex >= 0 && pageIndex < pages.length - 1
      ? [{ key: 'later' as const, label: t('document.movePageLater'), icon: 'chevron' as const }]
      : []),
    { key: 'delete', label: t('document.deletePage'), icon: 'trash', destructive: true },
  ];

  const header = (
    <View style={styles.header}>
      <AppText variant="caption" color={isPdf ? 'secondary' : 'textMuted'}>
        {isPdf ? `${t('document.pdfBadge')} · ` : ''}
        {t('common.pages', { count: doc.pageCount })} · {t('library.updated', { date: formatShortDate(doc.updatedAt) })}
      </AppText>
      <View style={styles.headerRow}>
        {!isPdf ? (
          <Button
            title={t('document.addPages')}
            icon="plus"
            variant="secondary"
            style={styles.flex}
            onPress={() => navigation.navigate('Scan', { documentId: doc.id, folderId: doc.folderId })}
          />
        ) : null}
        <Button title={t('document.more')} variant="ghost" onPress={() => setMenu(true)} />
      </View>
    </View>
  );

  return (
    <Screen edges={['bottom']} scroll={!isPdf}>
      {header}

      {isPdf ? (
        doc.sourceUri && !pdfFailed ? (
          <View style={styles.pdfBox}>
            <PdfViewer
              uri={doc.sourceUri}
              style={styles.pdf}
              onError={(e) => {
                logError('document.pdf', e);
                setPdfFailed(true);
              }}
            />
          </View>
        ) : (
          <Card>
            <AppText color="danger">{t('document.pdfLoadError')}</AppText>
          </Card>
        )
      ) : pages.length === 0 ? (
        <EmptyState
          title={t('document.noPages')}
          body={t('document.pageHint')}
          actionLabel={t('document.addPages')}
          onAction={() => navigation.navigate('Scan', { documentId: doc.id, folderId: doc.folderId })}
        />
      ) : (
        <>
          <AppText variant="caption" color="textFaint">
            {t('document.pageHint')}
          </AppText>
          <View style={styles.grid}>
            {pages.map((page, index) => (
              <Animated.View key={page.id} entering={FadeIn.duration(250)} layout={LinearTransition} style={styles.cell}>
                <PressableScale
                  onPress={() => navigation.navigate('PageViewer', { documentId: doc.id, initialIndex: index })}
                  onLongPress={() => setPageMenu(page)}
                  accessibilityLabel={t('document.pageLabel', { number: index + 1 })}
                  style={styles.thumbBox}
                >
                  <Image source={{ uri: page.imageUri }} style={styles.thumb} resizeMode="cover" />
                </PressableScale>
                <AppText variant="caption" color="textMuted" align="center">
                  {t('document.pageLabel', { number: index + 1 })}
                </AppText>
              </Animated.View>
            ))}
          </View>
        </>
      )}

      <ChoiceSheet visible={menu} title={doc.title} choices={docChoices} onSelect={onDocAction} onClose={() => setMenu(false)} />
      <ChoiceSheet
        visible={moveSheet}
        title={t('document.move')}
        choices={folderChoices}
        onSelect={(key) =>
          void change(
            'document.move',
            () => documentsRepo.moveDocument(doc.id, key === ROOT_KEY ? null : key),
            t('document.moved'),
          )
        }
        onClose={() => setMoveSheet(false)}
      />
      <ChoiceSheet
        visible={pageMenu !== null}
        title={pageIndex >= 0 ? t('document.pageLabel', { number: pageIndex + 1 }) : ''}
        choices={pageChoices}
        onSelect={(action) => {
          if (pageMenu) onPageAction(pageMenu, action);
        }}
        onClose={() => setPageMenu(null)}
      />
      <PromptModal
        visible={renaming}
        title={t('document.rename')}
        label={t('document.name')}
        initialValue={doc.title}
        confirmLabel={t('common.save')}
        onConfirm={(name) => {
          setRenaming(false);
          void change('document.rename', () => documentsRepo.renameDocument(doc.id, name), t('document.renamed'));
        }}
        onCancel={() => setRenaming(false)}
      />
      <BusyOverlay visible={busyMessage !== null} message={busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  header: { gap: spacing.sm },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cell: { width: '47%', gap: spacing.xs },
  thumbBox: {
    aspectRatio: 0.72,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  thumb: { width: '100%', height: '100%' },
  pdfBox: {
    flex: 1,
    borderRadius: radii.card,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  pdf: { flex: 1, backgroundColor: colors.surface },
}));
