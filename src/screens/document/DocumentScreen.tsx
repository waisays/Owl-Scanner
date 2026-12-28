// DocumentScreen.tsx - One document. Scans show a grid of their pages (tap = open the
// page viewer, long-press = edit, move earlier/later or delete); imported PDFs are shown with
// PdfViewer (react-native-pdf on phones, the browser viewer on web). The action row adds
// pages (scans) and opens a menu to share as PDF, rename, move to another folder or delete the document. Data reloads every time the screen gains
// focus, so pages added through the scan flow appear right away.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Image, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Icon, type IconName } from '../../components/Icon';
import { Card } from '../../components/Card';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { PdfViewer } from '../../native/pdf';
import { EmptyState } from '../../components/EmptyState';
import { PressableScale } from '../../components/PressableScale';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import { Grid } from '../../components/ui/Grid';
import { Skeleton } from '../../components/ui/Skeleton';
import * as documentsRepo from '../../db/documents';
import * as pagesRepo from '../../db/pages';
import type { RootStackScreenProps } from '../../navigation/types';
import { canAuthenticate } from '../../services/biometrics';
import { applyLookToPages } from '../../services/imageEditor';
import { successFeedback, tapFeedback } from '../../services/haptics';
import { buildPdfFromPages, type PdfPageSize } from '../../services/pdf';
import { MIME, printPdf, shareFile } from '../../services/share';
import { deletePageAndFile, reorderDocumentPages } from '../../services/storage';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord, Page } from '../../types/models';
import { colors, radii, shadows, spacing, makeStyles } from '../../theme';
import { formatShortDate } from '../../utils/dates';
import { isWeb } from '../../utils/runtime';
import { logError, userMessage } from '../../utils/errors';
import { useTaskGate } from '../../hooks/useTaskGate';

type DocAction = 'pdf' | 'pdfA4' | 'sign' | 'print' | 'text' | 'contact' | 'redact' | 'improve' | 'rename' | 'move' | 'vault' | 'delete';
type PageAction = 'edit' | 'text' | 'earlier' | 'later' | 'delete';
/** Folder picker key for the library root (folder ids are UUIDs, so no clash). */
const ROOT_KEY = '__root__';

export function DocumentScreen({ navigation, route }: RootStackScreenProps<'Document'>) {
  const styles = useStyles();
  const { documentId, offerContact, sharePdf: shareNow } = route.params;
  const { t } = useTranslation();
  const { ensureTask, taskDone } = useTaskGate();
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

  // Straight after a business card scan: offer the contact once. Reading the card is a
  // task, so it only starts when the user says yes.
  useEffect(() => {
    if (!offerContact) return;
    navigation.setParams({ offerContact: false });
    Alert.alert(t('contact.askTitle'), t('contact.askBody'), [
      { text: t('common.notNow'), style: 'cancel' },
      { text: t('contact.make'), onPress: () => navigation.navigate('Contact', { documentId }) },
    ]);
  }, [documentId, navigation, offerContact, t]);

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
    Alert.alert(t('document.deleteTitle'), t('document.deleteBody', { name: current.title, days: documentsRepo.TRASH_DAYS }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await documentsRepo.trashDocuments([current.id]);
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
  const sharePdf = async (current: DocumentRecord, pageSize: PdfPageSize, print = false) => {
    // Building a PDF from scans is a task; an imported PDF is shared as it is.
    const builds = current.kind === 'scan';
    if (builds && !ensureTask()) return;
    try {
      let uri = current.sourceUri;
      if (current.kind === 'scan') {
        setBusyMessage(t('document.buildingPdf', { done: 0, total: pages.length }));
        uri = await buildPdfFromPages(current.title, pages, {
          pageSize,
          onProgress: (done, total) => setBusyMessage(t('document.buildingPdf', { done, total })),
        });
        taskDone();
      }
      setBusyMessage(null);
      if (!uri) throw new Error('document has no file');
      await (print ? printPdf(uri) : shareFile(uri, MIME.pdf, current.title));
    } catch (e) {
      logError('document.sharePdf', e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusyMessage(null);
    }
  };

  // "Pictures to PDF": the document is saved, now make its PDF and open the share sheet once.
  useEffect(() => {
    if (!shareNow || !doc || pages.length === 0) return;
    navigation.setParams({ sharePdf: false });
    void sharePdf(doc, 'fit');
    // Runs when the pages have arrived; sharePdf only uses values of this render.
  }, [shareNow, doc, pages.length]);

  /** One-tap improvement of every page (the captures stay for "Start over"). */
  const improvePages = () => {
    const run = async () => {
      setBusyMessage(t('editor.working'));
      try {
        const failed = await applyLookToPages(pages, 'auto', (done, total) => setBusyMessage(t('pdfTool.progress', { done, total })));
        if (failed > 0) {
          showToast(t('editor.lookFailed', { number: failed }), 'error');
        } else {
          successFeedback();
          showToast(t('editor.lookDone'), 'success');
        }
      } finally {
        setBusyMessage(null);
        await load();
        void useLibraryStore.getState().refresh();
      }
    };
    Alert.alert(t('editor.improveAll'), t('editor.lookAllBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('editor.apply'), onPress: () => void run() },
    ]);
  };

  /** Moving into the Vault needs a working screen lock, otherwise it could never be opened. */
  const toggleVault = async (current: DocumentRecord) => {
    const locking = !current.isLocked;
    if (locking && !(await canAuthenticate())) {
      showToast(t('lock.noScreenLock'), 'error');
      return;
    }
    await change(
      'document.vault',
      () => documentsRepo.setLocked(current.id, locking),
      locking ? t('vault.added') : t('vault.removed'),
    );
  };

  const onDocAction = (action: DocAction) => {
    if (!doc) return;
    if (action === 'pdf' || action === 'pdfA4') {
      void sharePdf(doc, action === 'pdfA4' ? 'a4' : 'fit');
      return;
    }
    if (action === 'improve') return improvePages();
    if (action === 'sign') return navigation.navigate('Sign', { documentId: doc.id });
    if (action === 'redact') return navigation.navigate('Redact', { documentId: doc.id });
    if (action === 'contact') return navigation.navigate('Contact', { documentId: doc.id });
    if (action === 'print') return void sharePdf(doc, 'a4', true);
    if (action === 'text') navigation.navigate('ReadText', { documentId: doc.id });
    else if (action === 'rename') setRenaming(true);
    else if (action === 'move') setMoveSheet(true);
    else if (action === 'vault') void toggleVault(doc);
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
  if (!doc) {
    // First load: placeholder blocks in the shape of the quick actions and page grid.
    return (
      <Screen edges={['bottom']}>
        <Skeleton width="55%" height={14} />
        <Skeleton height={72} radius={radii.card} />
        <Grid gap={spacing.md}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} aspectRatio={0.72} radius={radii.lg} />
          ))}
        </Grid>
      </Screen>
    );
  }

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
    ...(isPdf || pages.length > 0
      ? [
          { key: 'sign' as const, label: t('toolbox.tool.sign.title'), icon: 'pen' as const },
          { key: 'redact' as const, label: t('toolbox.tool.redact.title'), icon: 'redact' as const },
          { key: 'print' as const, label: t('toolbox.tool.print.title'), icon: 'print' as const },
        ]
      : []),
    // Text reading needs page images, so imported PDFs do not get it (yet).
    ...(isPdf ? [] : [{ key: 'text' as const, label: t('document.readText'), icon: 'text' as const }]),
    ...(!isPdf && pages.length > 0
      ? [{ key: 'contact' as const, label: t('contact.make'), subtitle: t('toolbox.tool.businessCard.title'), icon: 'contactCard' as const }]
      : []),
    // The browser preview has no graphics engine (see PageEditorScreen).
    ...(!isPdf && !isWeb && pages.length > 0
      ? [{ key: 'improve' as const, label: t('editor.improveAll'), subtitle: t('editor.improveAbout'), icon: 'sparkle' as const }]
      : []),
    { key: 'rename', label: t('document.rename'), icon: 'edit' },
    { key: 'move', label: t('document.move'), icon: 'library' },
    {
      key: 'vault',
      label: doc.isLocked ? t('vault.remove') : t('vault.add'),
      icon: 'lock',
      subtitle: doc.isLocked ? undefined : t('vault.addHint'),
    },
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
    ...(pageIndex > 0 ? [{ key: 'earlier' as const, label: t('document.movePageEarlier'), icon: 'chevronBack' as const }] : []),
    ...(pageIndex >= 0 && pageIndex < pages.length - 1
      ? [{ key: 'later' as const, label: t('document.movePageLater'), icon: 'chevron' as const }]
      : []),
    { key: 'delete', label: t('document.deletePage'), icon: 'trash', destructive: true },
  ];

  const toggleFavorite = async () => {
    const next = !doc.isFavorite;
    tapFeedback();
    if (await useLibraryStore.getState().setFavorite(doc.id, next)) {
      setDoc({ ...doc, isFavorite: next });
    }
  };

  // Round quick actions under the title; everything else lives in the "More" sheet.
  const quickActions: QuickActionProps[] = [
    ...(!isPdf
      ? [
          {
            icon: 'plus' as const,
            label: t('document.addPages'),
            onPress: () => navigation.navigate('Scan', { documentId: doc.id, folderId: doc.folderId }),
          },
        ]
      : []),
    ...(isPdf || pages.length > 0
      ? [{ icon: 'share' as const, label: t('document.pdfShort'), onPress: () => void sharePdf(doc, 'fit') }]
      : []),
    ...(!isPdf && pages.length > 0
      ? [
          {
            icon: 'text' as const,
            label: t('document.readText'),
            onPress: () => navigation.navigate('ReadText', { documentId: doc.id }),
          },
        ]
      : []),
    {
      icon: 'heart' as const,
      label: doc.isFavorite ? t('ui.unfavorite') : t('ui.favorite'),
      active: doc.isFavorite,
      onPress: () => void toggleFavorite(),
    },
    { icon: 'grid' as const, label: t('document.more'), onPress: () => setMenu(true) },
  ];

  const header = (
    <View style={styles.header}>
      <View style={styles.metaRow}>
        {isPdf ? (
          <View style={styles.pdfChip}>
            <AppText variant="label" color="secondaryText">
              {t('document.pdfBadge')}
            </AppText>
          </View>
        ) : null}
        <AppText variant="caption" color="textMuted" style={styles.flex}>
          {t('common.pages', { count: doc.pageCount })} · {t('library.updated', { date: formatShortDate(doc.updatedAt) })}
        </AppText>
      </View>
      <View style={styles.quickRow}>
        {quickActions.map((a) => (
          <QuickAction key={a.label} {...a} />
        ))}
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
                  <View style={styles.pageBadge}>
                    <AppText variant="label" color="onAccent">
                      {index + 1}
                    </AppText>
                  </View>
                </PressableScale>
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

type QuickActionProps = { icon: IconName; label: string; onPress: () => void; active?: boolean };

/** Round icon button with a small label below (document quick actions). */
function QuickAction({ icon, label, onPress, active }: QuickActionProps) {
  const styles = useStyles();
  return (
    <PressableScale
      onPress={onPress}
      style={styles.quick}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? undefined : { selected: active }}
      pressedScale={0.92}
    >
      <View style={[styles.quickIcon, active && styles.quickIconActive]}>
        <Icon
          name={icon}
          size={22}
          color={active ? colors.onAccent : colors.accentText}
          fill={active ? colors.onAccent : 'none'}
        />
      </View>
      <AppText variant="label" color="textMuted" align="center" numberOfLines={1}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  header: { gap: spacing.md },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pdfChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.secondarySoft,
  },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  quick: { flex: 1, alignItems: 'center', gap: spacing.xs },
  quickIcon: {
    width: 52,
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIconActive: { backgroundColor: colors.accent, ...shadows.glow },
  pageBadge: {
    position: 'absolute',
    top: spacing.sm,
    start: spacing.sm,
    minWidth: 26,
    height: 26,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cell: { width: '47%', gap: spacing.xs },
  thumbBox: {
    aspectRatio: 0.72,
    borderRadius: radii.lg,
    ...shadows.card,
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
