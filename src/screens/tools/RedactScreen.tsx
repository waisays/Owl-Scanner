// RedactScreen.tsx - Cover private parts of a scan or an imported PDF and save a new PDF in
// which they no longer exist (services/redact.ts). What is shown is exactly the picture that
// goes into the new file. The original document stays in the library, unredacted; the screen
// says so before and after.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { CoverLayer } from '../../components/tools/CoverLayer';
import * as documentsRepo from '../../db/documents';
import * as pagesRepo from '../../db/pages';
import { useTaskGate } from '../../hooks/useTaskGate';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { fitContain } from '../../services/imageFilters';
import { openPdfPages, type PdfPages } from '../../services/pdfRender';
import { buildRedactedPdf, type Cover, type RedactPage } from '../../services/redact';
import { importPdf } from '../../services/storage';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord } from '../../types/models';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { formatDateTime } from '../../utils/dates';
import { logError, userMessage } from '../../utils/errors';

/** Long edge of drawn PDF pages: about 200 dpi on A4, sharp enough to read and print. */
const PAGE_EDGE = 2340;
/** Short edge of A4 in points: the page size of scans, as in every PDF we make of them. */
const SCAN_SHORT_EDGE = 595.28;
const ZOOMS = [1, 2, 4];

type Source = { doc: DocumentRecord; count: number; getPage: (index: number) => Promise<RedactPage> };

export function RedactScreen({ navigation, route }: RootStackScreenProps<'Redact'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { ensureTask, taskDone } = useTaskGate();
  const [source, setSource] = useState<Source | null>(null);
  const [index, setIndex] = useState(0);
  const [page, setPage] = useState<RedactPage | null>(null);
  const [covers, setCovers] = useState<Record<number, Cover[]>>({});
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState<string | null>(t('pdfTool.working'));
  const [savedId, setSavedId] = useState<string | null>(null);
  const opened = useRef<PdfPages | null>(null);

  const fail = useCallback(
    (label: string, e: unknown) => {
      logError(label, e);
      showToast(userMessage(e), 'error');
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const doc = await documentsRepo.getDocument(route.params.documentId);
        if (!doc) return navigation.goBack();
        let next: Source;
        if (doc.kind === 'pdf') {
          const pdf = await openPdfPages(doc.sourceUri ?? '');
          if (!active) return pdf.close();
          opened.current = pdf;
          const drawn = new Map<number, RedactPage>();
          next = {
            doc,
            count: pdf.count,
            getPage: async (i) => {
              const picture = drawn.get(i) ?? (await pdf.draw(i, PAGE_EDGE));
              drawn.set(i, picture);
              return picture;
            },
          };
        } else {
          const pages = await pagesRepo.listPages(doc.id);
          if (pages.length === 0) return navigation.goBack();
          next = {
            doc,
            count: pages.length,
            getPage: async (i) => {
              const { imageUri, width, height } = pages[i];
              const scale = SCAN_SHORT_EDGE / Math.min(width, height);
              return { uri: imageUri, width, height, pageWidth: width * scale, pageHeight: height * scale };
            },
          };
        }
        if (active) setSource(next);
      } catch (e) {
        if (!active) return;
        // Locked, damaged or impossible to draw: say why and make nothing.
        fail('redact.open', e);
        navigation.goBack();
      } finally {
        if (active) setBusy(null);
      }
    })();
    return () => {
      active = false;
      // The drawn pages show the uncovered document: remove them.
      opened.current?.close();
      opened.current = null;
    };
  }, [fail, navigation, route.params.documentId]);

  useEffect(() => {
    if (!source) return;
    let active = true;
    setPage(null);
    source
      .getPage(index)
      .then((next) => {
        if (active) setPage(next);
      })
      .catch((e: unknown) => {
        if (active) fail('redact.page', e);
      });
    return () => {
      active = false;
    };
  }, [fail, index, source]);

  const marked = Object.values(covers).some((c) => c.length > 0);
  usePreventRemove(marked && savedId === null, ({ data }) => {
    Alert.alert(t('editor.discardTitle'), t('redact.discardBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('editor.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => {
    if (savedId) navigation.replace('Document', { documentId: savedId });
  }, [navigation, savedId]);

  const current = covers[index] ?? [];
  const change = (next: Cover[]) => setCovers((all) => ({ ...all, [index]: next }));

  const create = async () => {
    if (!source || !ensureTask()) return;
    setBusy(t('pdfTool.working'));
    try {
      // A neutral name: the old title or file name may contain what was just covered.
      const title = t('redact.defaultName', { date: formatDateTime() });
      const uri = await buildRedactedPdf(source.count, source.getPage, covers, title, (done, total) =>
        setBusy(t('pdfTool.progress', { done, total })),
      );
      const id = await importPdf(uri, title, source.doc.folderId);
      taskDone();
      successFeedback();
      showToast(t('redact.done'), 'success');
      void useLibraryStore.getState().refresh();
      setSavedId(id);
    } catch (e) {
      fail('redact.create', e);
    } finally {
      setBusy(null);
    }
  };

  const confirm = () =>
    Alert.alert(t('redact.confirmTitle'), t('redact.confirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('redact.action'), onPress: () => void create() },
    ]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({ width, height });
  };
  const fit = page ? fitContain(page.width, page.height, box.width, box.height) : null;
  const shown = fit ? { width: fit.width * zoom, height: fit.height * zoom } : null;
  const count = source?.count ?? 0;

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <AppText variant="caption" color="textMuted" style={styles.intro}>
        {t('redact.intro')} {t('redact.original')}
      </AppText>

      {/* LTR on purpose: covers are positioned by left / top on the page. */}
      <View style={styles.canvas} onLayout={onLayout}>
        {page && shown && shown.width > 0 ? (
          <ScrollView scrollEnabled={moving && zoom > 1} contentContainerStyle={styles.center} nestedScrollEnabled>
            <ScrollView horizontal scrollEnabled={moving && zoom > 1} contentContainerStyle={styles.center}>
              <View style={[styles.page, shown]}>
                <Image source={{ uri: page.uri }} style={styles.fill} resizeMode="stretch" />
                <CoverLayer
                  covers={current}
                  width={shown.width}
                  height={shown.height}
                  active={!(moving && zoom > 1)}
                  label={t('redact.intro')}
                  onChange={change}
                />
              </View>
            </ScrollView>
          </ScrollView>
        ) : source ? (
          <ActivityIndicator color={colors.accent} />
        ) : null}
      </View>

      <View style={styles.panel}>
        {count > 1 ? (
          <View style={styles.pager}>
            <Chip label={t('sign.previousPage')} icon="chevronBack" disabled={index === 0} onPress={() => setIndex(index - 1)} />
            <AppText variant="caption" color="textMuted">
              {t('review.pageOf', { current: index + 1, total: count })}
            </AppText>
            <Chip label={t('sign.nextPage')} icon="chevron" disabled={index === count - 1} onPress={() => setIndex(index + 1)} />
          </View>
        ) : null}
        <View style={styles.chips}>
          <Chip label={t('editor.undo')} icon="undo" disabled={current.length === 0} onPress={() => change(current.slice(0, -1))} />
          <Chip label={t('redact.wholePage')} icon="redact" disabled={!page} onPress={() => change([{ x: 0, y: 0, width: 1, height: 1 }])} />
          <Chip
            label={`${t('redact.zoom')} ${zoom}x`}
            icon="search"
            onPress={() => {
              const next = ZOOMS[(ZOOMS.indexOf(zoom) + 1) % ZOOMS.length];
              setZoom(next);
              if (next === 1) setMoving(false);
            }}
          />
          {zoom > 1 ? (
            <Chip label={t('redact.move')} icon={moving ? 'check' : 'move'} color={moving ? 'accent' : 'text'} onPress={() => setMoving(!moving)} />
          ) : null}
        </View>
        <Button title={t('redact.action')} icon="redact" disabled={!marked || !page} onPress={confirm} />
      </View>
      <BusyOverlay visible={busy !== null} message={busy ?? ''} />
    </SafeAreaView>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background },
  intro: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  canvas: { flex: 1, margin: spacing.md, justifyContent: 'center', direction: 'ltr' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  page: { backgroundColor: colors.inkPaper },
  fill: { width: '100%', height: '100%' },
  panel: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
}));
