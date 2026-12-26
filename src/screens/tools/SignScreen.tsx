// SignScreen.tsx - Sign any document (scan or imported PDF): draw a signature once, keep it on
// the phone, choose page, ink and size, drag it into place. The result is a new PDF in the
// library; the original stays as it is. Works on the phone only, nothing is uploaded.
import { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Image, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { PressableScale } from '../../components/PressableScale';
import { Screen } from '../../components/Screen';
import { SignaturePad } from '../../components/sign/SignaturePad';
import { SignaturePlacer } from '../../components/sign/SignaturePlacer';
import { SignatureView } from '../../components/sign/SignatureView';
import * as documentsRepo from '../../db/documents';
import * as pagesRepo from '../../db/pages';
import { useTaskGate } from '../../hooks/useTaskGate';
import { PdfViewer } from '../../native/pdf';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { pdfPageBoxes, signDocument } from '../../services/pdfTools';
import { clampPlacement, displaySize, normalizeSignature, type Placement } from '../../services/signature';
import { importPdf } from '../../services/storage';
import { useLibraryStore } from '../../store/libraryStore';
import { useSignatureStore } from '../../store/signatureStore';
import { showToast } from '../../store/toastStore';
import type { InkColor, Point } from '../../types/editor';
import type { DocumentRecord } from '../../types/models';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { createId } from '../../utils/ids';

type PageView = { width: number; height: number; imageUri: string | null };

const INKS: { key: InkColor; label: 'editor.colorDark' | 'editor.colorBlue' | 'editor.colorRed' }[] = [
  { key: 'inkDark', label: 'editor.colorDark' },
  { key: 'inkBlue', label: 'editor.colorBlue' },
  { key: 'inkRed', label: 'editor.colorRed' },
];
const SIZES: { width: number; label: 'editor.sizeSmall' | 'editor.sizeMedium' | 'editor.sizeLarge' }[] = [
  { width: 0.2, label: 'editor.sizeSmall' },
  { width: 0.32, label: 'editor.sizeMedium' },
  { width: 0.48, label: 'editor.sizeLarge' },
];

export function SignScreen({ navigation, route }: RootStackScreenProps<'Sign'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const { ensureTask, taskDone } = useTaskGate();
  const signatures = useSignatureStore((s) => s.signatures);
  const [doc, setDoc] = useState<DocumentRecord | null>(null);
  const [pages, setPages] = useState<PageView[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [ink, setInk] = useState<InkColor>('inkBlue');
  const [placement, setPlacement] = useState<Placement>({ x: 0.55, y: 0.8, width: 0.32 });
  const [busy, setBusy] = useState<string | null>(t('pdfTool.working'));

  useLayoutEffect(() => {
    navigation.setOptions({ title: t('toolbox.tool.sign.title') });
  }, [navigation, t]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const next = await documentsRepo.getDocument(route.params.documentId);
        if (!next) return navigation.goBack();
        const views: PageView[] =
          next.kind === 'pdf' && next.sourceUri
            ? (await pdfPageBoxes(next.sourceUri)).map((box) => ({ ...displaySize(box), imageUri: null }))
            : (await pagesRepo.listPages(next.id)).map((p) => ({ width: p.width, height: p.height, imageUri: p.imageUri }));
        if (!active) return;
        setDoc(next);
        setPages(views);
        setPageIndex(Math.max(0, views.length - 1)); // signatures usually go on the last page
      } catch (e) {
        logError('sign.load', e);
        showToast(userMessage(e), 'error');
        if (active) navigation.goBack();
      } finally {
        if (active) setBusy(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [navigation, route.params.documentId]);

  const page = pages[pageIndex];
  const signature = signatures.find((s) => s.id === chosenId) ?? signatures[0] ?? null;
  const showPad = drawing || signatures.length === 0;
  const spot = signature && page ? clampPlacement(placement, signature.ratio, page) : placement;

  const saveDrawing = () => {
    const next = normalizeSignature(createId(), strokes);
    if (!next) return showToast(t('sign.empty'), 'info');
    useSignatureStore.getState().add(next);
    setChosenId(next.id);
    setStrokes([]);
    setDrawing(false);
    successFeedback();
  };

  const removeSignature = (id: string) =>
    Alert.alert(t('sign.removeTitle'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: () => useSignatureStore.getState().remove(id) },
    ]);

  const sign = async () => {
    if (!doc || !signature || !page || !ensureTask()) return;
    try {
      setBusy(t('pdfTool.working'));
      const title = `${doc.title} (${t('sign.suffix')})`;
      const uri = await signDocument(doc, { signature, placement: spot, pageIndex, color: colors[ink], title }, (done, total) =>
        setBusy(t('pdfTool.progress', { done, total })),
      );
      const id = await importPdf(uri, title, doc.folderId);
      taskDone();
      successFeedback();
      showToast(t('sign.done'), 'success');
      void useLibraryStore.getState().refresh();
      navigation.replace('Document', { documentId: id });
    } catch (e) {
      logError('sign.run', e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    // The pad needs the finger for itself: the screen does not scroll while it is open.
    <Screen edges={['bottom']} scroll={!showPad}>
      {showPad ? (
        <Card style={styles.block}>
          <AppText variant="bodyStrong">{t('sign.drawTitle')}</AppText>
          <SignaturePad strokes={strokes} onStroke={(s) => setStrokes((cur) => [...cur, s])} label={t('sign.drawTitle')} />
          <View style={styles.row}>
            <Button title={t('editor.undo')} variant="secondary" style={styles.flex} disabled={strokes.length === 0} onPress={() => setStrokes((cur) => cur.slice(0, -1))} />
            <Button title={t('common.save')} icon="check" style={styles.flex} disabled={strokes.length === 0} onPress={saveDrawing} />
          </View>
          {signatures.length > 0 ? (
            <Button
              title={t('common.cancel')}
              variant="ghost"
              onPress={() => {
                setStrokes([]);
                setDrawing(false);
              }}
            />
          ) : null}
          <AppText variant="caption" color="textFaint">
            {t('sign.privacy')}
          </AppText>
        </Card>
      ) : (
        <>
          <View style={styles.chips}>
            {signatures.map((s) => (
              <PressableScale
                key={s.id}
                onPress={() => setChosenId(s.id)}
                onLongPress={() => removeSignature(s.id)}
                accessibilityRole="button"
                accessibilityLabel={t('sign.saved')}
                accessibilityHint={t('sign.holdToDelete')}
                accessibilityState={{ selected: s.id === signature?.id }}
                style={[styles.saved, s.id === signature?.id ? styles.savedActive : null]}
              >
                <SignatureView signature={s} width={Math.min(72, 40 / s.ratio)} color={colors.inkDark} />
              </PressableScale>
            ))}
            <Chip label={t('sign.new')} icon="plus" color="accent" onPress={() => setDrawing(true)} />
          </View>
          <AppText variant="caption" color="textFaint">
            {t('sign.holdToDelete')}
          </AppText>

          {page ? (
            <SignaturePlacer page={page} signature={signature} placement={spot} color={colors[ink]} label={t('sign.dragHint')} onChange={setPlacement}>
              {page.imageUri ? (
                <Image source={{ uri: page.imageUri }} style={styles.fill} resizeMode="stretch" />
              ) : doc?.sourceUri ? (
                <PdfViewer key={pageIndex} uri={doc.sourceUri} page={pageIndex + 1} style={styles.fill} />
              ) : null}
            </SignaturePlacer>
          ) : null}
          <AppText variant="caption" color="textMuted" align="center">
            {t('sign.dragHint')}
          </AppText>

          {pages.length > 1 ? (
            <View style={styles.pager}>
              <Chip label={t('sign.previousPage')} icon="chevronBack" disabled={pageIndex === 0} onPress={() => setPageIndex((i) => i - 1)} />
              <AppText variant="caption" color="textMuted">
                {t('review.pageOf', { current: pageIndex + 1, total: pages.length })}
              </AppText>
              <Chip label={t('sign.nextPage')} icon="chevron" disabled={pageIndex === pages.length - 1} onPress={() => setPageIndex((i) => i + 1)} />
            </View>
          ) : null}
          <View style={styles.chips}>
            {SIZES.map((s) => (
              <Chip
                key={s.label}
                label={t(s.label)}
                icon={placement.width === s.width ? 'check' : undefined}
                color={placement.width === s.width ? 'accent' : 'text'}
                onPress={() => setPlacement({ ...spot, width: s.width })}
              />
            ))}
            {INKS.map((i) => (
              <Chip key={i.key} label={t(i.label)} icon={ink === i.key ? 'check' : undefined} color={ink === i.key ? 'accent' : 'text'} onPress={() => setInk(i.key)} />
            ))}
          </View>
          <Button title={t('sign.action')} icon="pen" disabled={!signature || !page} onPress={() => void sign()} />
          <AppText variant="caption" color="textFaint" align="center">
            {t('sign.legal')}
          </AppText>
        </>
      )}
      <BusyOverlay visible={busy !== null} message={busy ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  block: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  saved: {
    minWidth: 88,
    height: 56,
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.inkPaper,
  },
  savedActive: { borderColor: colors.accent },
}));
