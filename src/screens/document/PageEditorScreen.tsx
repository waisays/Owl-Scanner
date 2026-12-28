// PageEditorScreen.tsx - Edits one scanned page. Five tools:
//   - Crop: drag four corners or let "Find edges" place them (pageDetect); tilted pages
//     are straightened (Skia perspective warp)
//   - Turn & size: rotate 90 degrees left/right, shrink to large/medium/small
//   - Look: one-tap improvement, even light, crisp, grey ... with a quick preview; can be
//     used for all pages of the document
//   - Erase: brush over marks; they are filled from the paper around them (smartErase)
//   - Markup: pen (notes, signatures), correction white, text, watermark
// Each applied step writes a new temp image, so Undo can step back through them.
// Changes of the current tool are applied when switching tools and on Save. Saving
// stores the result as the page image; the original capture is kept for "Start over".
// The web preview shows a "needs the full app" card: Skia's browser build is not shipped.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { FullAppCard } from '../../components/FullAppCard';
import { Screen } from '../../components/Screen';
import { isWeb } from '../../utils/runtime';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { CropOverlay } from '../../components/editor/CropOverlay';
import { detectPageInImage } from '../../services/autoCrop';
import { FILL_SIZES, MarkupOverlay, textSize, type MarkTool } from '../../components/editor/MarkupOverlay';
import { EmptyState } from '../../components/EmptyState';
import { Icon, type IconName } from '../../components/Icon';
import { PressableScale } from '../../components/PressableScale';
import { PromptModal } from '../../components/PromptModal';
import * as pagesRepo from '../../db/pages';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import {
  applyLookToPages,
  clearEditFiles,
  drawMarkup,
  eraseMarks,
  filterImage,
  filterPreview,
  hasMarkup,
  measureImage,
  resizeImage,
  rotateImage,
  savePageEdit,
  straightenImage,
} from '../../services/imageEditor';
import { fitContain, fullQuad, isFullQuad, isValidQuad, PAGE_FILTERS } from '../../services/imageFilters';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { InkColor, Markup, Point, Quad, Stroke, WorkingImage } from '../../types/editor';
import type { Page, PageFilter } from '../../types/models';
import { colors, radii, shadows, spacing, makeStyles } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { createId } from '../../utils/ids';

type Tool = 'crop' | 'rotate' | 'filter' | 'erase' | 'markup';

const TOOLS: {
  key: Tool;
  icon: IconName;
  label: 'editor.toolCrop' | 'editor.toolRotate' | 'editor.toolFilter' | 'editor.toolErase' | 'editor.toolMarkup';
}[] = [
  { key: 'crop', icon: 'crop', label: 'editor.toolCrop' },
  { key: 'rotate', icon: 'rotate', label: 'editor.toolRotate' },
  { key: 'filter', icon: 'filter', label: 'editor.toolFilter' },
  { key: 'erase', icon: 'eraser', label: 'editor.toolErase' },
  { key: 'markup', icon: 'pen', label: 'editor.toolMarkup' },
];

const FILTER_LABELS = {
  original: 'editor.filterOriginal',
  auto: 'editor.filterAuto',
  evenLight: 'editor.filterEvenLight',
  receipt: 'toolbox.tool.receipt.title',
  whiteboard: 'toolbox.tool.whiteboard.title',
  enhance: 'editor.filterEnhance',
  grayscale: 'editor.filterGrayscale',
  blackWhite: 'editor.filterBlackWhite',
  vivid: 'editor.filterVivid',
} as const satisfies Record<PageFilter, string>;

const BRUSHES: { key: keyof typeof FILL_SIZES; label: 'editor.sizeSmall' | 'editor.sizeMedium' | 'editor.sizeLarge' }[] = [
  { key: 'small', label: 'editor.sizeSmall' },
  { key: 'medium', label: 'editor.sizeMedium' },
  { key: 'large', label: 'editor.sizeLarge' },
];

/** Long-edge sizes offered under "Image size". */
const SIZES: { edge: number; label: 'editor.sizeLarge' | 'editor.sizeMedium' | 'editor.sizeSmall' }[] = [
  { edge: 2000, label: 'editor.sizeLarge' },
  { edge: 1400, label: 'editor.sizeMedium' },
  { edge: 1000, label: 'editor.sizeSmall' },
];

const INKS: { key: InkColor; label: 'editor.colorDark' | 'editor.colorBlue' | 'editor.colorRed' }[] = [
  { key: 'inkDark', label: 'editor.colorDark' },
  { key: 'inkBlue', label: 'editor.colorBlue' },
  { key: 'inkRed', label: 'editor.colorRed' },
];

const EMPTY_MARKUP: Markup = { strokes: [], texts: [], watermark: null };

type PromptState = { kind: 'text'; at: Point } | { kind: 'watermark' } | null;

export function PageEditorScreen(props: RootStackScreenProps<'PageEditor'>) {
  if (isWeb) {
    return (
      <Screen edges={['bottom']}>
        <FullAppCard />
      </Screen>
    );
  }
  return <PageEditorContent {...props} />;
}

function PageEditorContent({ navigation, route }: RootStackScreenProps<'PageEditor'>) {
  const styles = useStyles();
  const { pageId } = route.params;
  const { t } = useTranslation();

  const [page, setPage] = useState<Page | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [working, setWorking] = useState<WorkingImage | null>(null);
  const [history, setHistory] = useState<{ image: WorkingImage; filter: PageFilter }[]>([]);
  const [appliedFilter, setAppliedFilter] = useState<PageFilter>('original');
  const [tool, setTool] = useState<Tool>('crop');
  const [box, setBox] = useState({ width: 0, height: 0 });
  /** Text of the busy overlay; null = not busy. */
  const [busy, setBusy] = useState<string | null>(null);
  const [siblings, setSiblings] = useState(0);
  const [done, setDone] = useState(false);

  // Pending (not yet applied) changes of each tool.
  const [quad, setQuad] = useState<Quad>(fullQuad(1, 1));
  const [filter, setFilter] = useState<PageFilter>('original');
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const previewRequest = useRef(0);
  const [markup, setMarkup] = useState<Markup>(EMPTY_MARKUP);
  const [markOrder, setMarkOrder] = useState<('stroke' | 'text')[]>([]);
  const [markTool, setMarkTool] = useState<MarkTool>('pen');
  const [ink, setInk] = useState<InkColor>('inkDark');
  const [erasing, setErasing] = useState<Stroke[]>([]);
  const [brush, setBrush] = useState<keyof typeof FILL_SIZES>('medium');
  const [prompt, setPrompt] = useState<PromptState>(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t('editor.title') });
  }, [navigation, t]);

  /** Clears pending changes for a (new) working image. */
  const resetPending = useCallback((image: WorkingImage) => {
    setQuad(fullQuad(image.width, image.height));
    setFilter('original');
    setPreviewUri(null);
    previewRequest.current++;
    setMarkup(EMPTY_MARKUP);
    setMarkOrder([]);
    setErasing([]);
  }, []);

  // Load the page and measure its current image.
  useEffect(() => {
    let active = true;
    clearEditFiles(); // leftovers from an editor session that was interrupted
    (async () => {
      try {
        const p = await pagesRepo.getPage(pageId);
        if (!active) return;
        setPage(p);
        if (p) {
          const image = await measureImage(p.imageUri);
          const all = await pagesRepo.listPages(p.documentId);
          if (!active) return;
          setSiblings(all.length - 1);
          setWorking(image);
          setAppliedFilter(p.filter);
          resetPending(image);
        }
      } catch (e) {
        logError('editor.load', e);
        showToast(userMessage(e), 'error');
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => {
      active = false;
      clearEditFiles();
    };
  }, [pageId, resetPending]);

  const pendingCrop = working !== null && !isFullQuad(quad, working.width, working.height);
  const pendingFilter = filter !== 'original';
  const pendingMarkup = hasMarkup(markup);
  const pendingErase = erasing.length > 0;
  const dirty = history.length > 0 || pendingCrop || pendingFilter || pendingErase || pendingMarkup;

  usePreventRemove(dirty && !done, ({ data }) => {
    Alert.alert(t('editor.discardTitle'), t('editor.discardBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('editor.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  // Leave after a successful save, once the guard above is switched off.
  useEffect(() => {
    if (done) navigation.goBack();
  }, [done, navigation]);

  /** Makes `next` the working image (the old one goes on the undo stack). */
  const pushWorking = (current: WorkingImage, next: WorkingImage) => {
    if (next.uri === current.uri) return;
    setHistory((h) => [...h, { image: current, filter: appliedFilter }]);
    setWorking(next);
    resetPending(next);
  };

  /** Runs an editing step with the busy overlay and error toast. Returns success. */
  const runBusy = async (label: string, task: () => Promise<void>): Promise<boolean> => {
    setBusy(t('editor.working'));
    try {
      await task();
      return true;
    } catch (e) {
      logError(label, e);
      showToast(userMessage(e), 'error');
      return false;
    } finally {
      setBusy(null);
    }
  };

  /**
   * Applies the pending change of the current tool. Returns the resulting image and
   * page look, or null when it could not be applied (the user stays on the tool).
   */
  const commitPending = async (): Promise<{ image: WorkingImage; filter: PageFilter } | null> => {
    if (!working) return null;
    if (tool === 'crop' && pendingCrop) {
      if (!isValidQuad(quad)) {
        showToast(t('editor.invalidCrop'), 'error');
        return null;
      }
      const image = await straightenImage(working, quad);
      pushWorking(working, image);
      return { image, filter: appliedFilter };
    }
    if (tool === 'filter' && pendingFilter) {
      const image = await filterImage(working, filter);
      pushWorking(working, image);
      setAppliedFilter(filter);
      return { image, filter };
    }
    if (tool === 'erase' && pendingErase) {
      const image = await eraseMarks(working, erasing);
      pushWorking(working, image);
      return { image, filter: appliedFilter };
    }
    if (tool === 'markup' && pendingMarkup) {
      const image = await drawMarkup(working, markup);
      pushWorking(working, image);
      return { image, filter: appliedFilter };
    }
    return { image: working, filter: appliedFilter };
  };

  const switchTool = (next: Tool) => {
    if (next === tool) return;
    void runBusy('editor.commit', async () => {
      if (await commitPending()) setTool(next);
    });
  };

  const save = () => {
    if (!page) return;
    void runBusy('editor.save', async () => {
      const result = await commitPending();
      if (!result) return;
      // Nothing changed at all: just leave.
      if (result.image.uri !== page.imageUri) {
        await savePageEdit(page, result.image, result.filter);
        successFeedback();
        showToast(t('editor.saved'), 'success');
        void useLibraryStore.getState().refresh();
      }
      setDone(true);
    });
  };

  /** Saves this page with the chosen look, then gives the other pages the same look. */
  const lookForAll = () => {
    if (!page) return;
    const look = filter;
    const run = () =>
      void runBusy('editor.lookForAll', async () => {
        const result = await commitPending();
        if (!result) return;
        if (result.image.uri !== page.imageUri) await savePageEdit(page, result.image, result.filter);
        const others = (await pagesRepo.listPages(page.documentId)).filter((p) => p.id !== page.id);
        const failed = await applyLookToPages(others, look, (done, total) => setBusy(t('pdfTool.progress', { done, total })));
        if (failed > 0) {
          showToast(t('editor.lookFailed', { number: failed }), 'error');
        } else {
          successFeedback();
          showToast(t('editor.lookDone'), 'success');
        }
        void useLibraryStore.getState().refresh();
        setDone(true);
      });
    Alert.alert(t('editor.lookAllTitle'), t('editor.lookAllBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('editor.apply'), onPress: run },
    ]);
  };

  const undo = () => {
    if (pendingErase) return setErasing((list) => list.slice(0, -1));
    if (pendingMarkup && markOrder.length > 0) {
      const last = markOrder[markOrder.length - 1];
      setMarkOrder((o) => o.slice(0, -1));
      setMarkup((m) =>
        last === 'stroke' ? { ...m, strokes: m.strokes.slice(0, -1) } : { ...m, texts: m.texts.slice(0, -1) },
      );
      return;
    }
    if (pendingCrop && working) return setQuad(fullQuad(working.width, working.height));
    if (pendingFilter) return selectFilter('original');
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory((h) => h.slice(0, -1));
    setWorking(previous.image);
    setAppliedFilter(previous.filter);
    resetPending(previous.image);
  };

  const startOver = () => {
    if (!page || !working) return;
    Alert.alert(t('editor.startOverTitle'), t('editor.startOverBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('editor.startOver'),
        style: 'destructive',
        onPress: () =>
          void runBusy('editor.startOver', async () => {
            const original = await measureImage(page.originalUri);
            pushWorking(working, original);
            setAppliedFilter('original');
          }),
      },
    ]);
  };

  const rotate = (degrees: number) => {
    if (!working) return;
    void runBusy('editor.rotate', async () => pushWorking(working, await rotateImage(working, degrees)));
  };

  const resize = (edge: number) => {
    if (!working) return;
    void runBusy('editor.resize', async () => pushWorking(working, await resizeImage(working, edge)));
  };

  const selectFilter = (next: PageFilter) => {
    setFilter(next);
    const request = ++previewRequest.current;
    if (next === 'original' || !working) {
      setPreviewUri(null);
      return;
    }
    filterPreview(working, next)
      .then((uri) => {
        if (previewRequest.current === request) setPreviewUri(uri); // ignore outdated taps
      })
      .catch((e: unknown) => {
        logError('editor.preview', e);
        showToast(userMessage(e), 'error');
      });
  };

  const addStroke = (stroke: Stroke) => {
    setMarkup((m) => ({ ...m, strokes: [...m.strokes, stroke] }));
    setMarkOrder((o) => [...o, 'stroke']);
  };

  const onPromptConfirm = (value: string) => {
    const current = prompt;
    setPrompt(null);
    if (!current || !working) return;
    if (current.kind === 'watermark') {
      setMarkup((m) => ({ ...m, watermark: value }));
      return;
    }
    const mark = { id: createId(), text: value, x: current.at.x, y: current.at.y, size: textSize(working.width), color: ink };
    setMarkup((m) => ({ ...m, texts: [...m.texts, mark] }));
    setMarkOrder((o) => [...o, 'text']);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({ width, height });
  };

  if (loaded && (!page || !working)) {
    return (
      <View style={styles.root}>
        <EmptyState title={t('errors.notFound')} body={t('document.pageHint')} />
      </View>
    );
  }

  const fit = working ? fitContain(working.width, working.height, box.width, box.height) : null;
  const frame = fit ? { left: fit.x, top: fit.y, width: fit.width, height: fit.height } : null;

  const renderToolPanel = () => {
    switch (tool) {
      case 'crop':
        return (
          <>
            <AppText variant="caption" color="textMuted">
              {t('editor.cropHint')}
            </AppText>
            <View style={styles.chips}>
              <Chip
                label={t('autocrop.detect')}
                icon="sparkle"
                color="accent"
                onPress={() =>
                  void runBusy('editor.detect', async () => {
                    if (!working) return;
                    const found = await detectPageInImage(working);
                    if (found.found) setQuad(found.quad);
                    else showToast(t('autocrop.notFound'), 'error');
                  })
                }
              />
              <Chip
                label={t('editor.cropFull')}
                icon="crop"
                onPress={() => working && setQuad(fullQuad(working.width, working.height))}
              />
              <Chip
                label={t('editor.apply')}
                icon="check"
                color="accent"
                disabled={!pendingCrop}
                onPress={() => void runBusy('editor.crop', async () => void (await commitPending()))}
              />
            </View>
          </>
        );
      case 'rotate':
        return (
          <>
            {/* Physical directions: "left" stays on the left even in Arabic/Urdu. */}
            <View style={[styles.chips, styles.physicalRow]}>
              <Chip label={t('editor.rotateLeft')} icon="rotateLeft" onPress={() => rotate(-90)} />
              <Chip label={t('editor.rotateRight')} icon="rotate" onPress={() => rotate(90)} />
            </View>
            <AppText variant="caption" color="textMuted">
              {t('editor.size')} · {working ? `${working.width} × ${working.height}` : ''} · {t('editor.sizeHint')}
            </AppText>
            <View style={styles.chips}>
              {SIZES.map((s) => (
                <Chip
                  key={s.edge}
                  label={`${t(s.label)} (${s.edge})`}
                  disabled={!working || Math.max(working.width, working.height) <= s.edge}
                  onPress={() => resize(s.edge)}
                />
              ))}
            </View>
          </>
        );
      case 'filter':
        return (
          <>
            <View style={styles.chips}>
              {PAGE_FILTERS.map((f) => (
                <Chip
                  key={f}
                  label={t(FILTER_LABELS[f])}
                  icon={f === filter ? 'check' : f === 'auto' ? 'sparkle' : undefined}
                  color={f === filter ? 'accent' : 'text'}
                  onPress={() => selectFilter(f)}
                />
              ))}
            </View>
            {siblings > 0 && pendingFilter ? (
              <View style={styles.chips}>
                <Chip label={t('editor.lookAll')} icon="library" color="accent" onPress={lookForAll} />
              </View>
            ) : null}
          </>
        );
      case 'erase':
        return (
          <>
            <AppText variant="caption" color="textMuted">
              {t('editor.eraseHint')}
            </AppText>
            <View style={styles.chips}>
              {BRUSHES.map((b) => (
                <Chip
                  key={b.key}
                  label={t(b.label)}
                  icon={b.key === brush ? 'check' : undefined}
                  color={b.key === brush ? 'accent' : 'text'}
                  onPress={() => setBrush(b.key)}
                />
              ))}
              <Chip
                label={t('editor.erase')}
                icon="eraser"
                color="accent"
                disabled={!pendingErase}
                onPress={() => void runBusy('editor.erase', async () => void (await commitPending()))}
              />
            </View>
          </>
        );
      case 'markup':
        return (
          <>
            <AppText variant="caption" color="textMuted">
              {markTool === 'text' ? t('editor.textHint') : t('editor.markupHint')}
            </AppText>
            <View style={styles.chips}>
              {(['pen', 'eraser', 'text'] as const).map((m) => (
                <Chip
                  key={m}
                  label={t(m === 'pen' ? 'editor.pen' : m === 'eraser' ? 'editor.eraser' : 'editor.text')}
                  icon={m === 'pen' ? 'pen' : m === 'eraser' ? 'eraser' : 'text'}
                  color={m === markTool ? 'accent' : 'text'}
                  onPress={() => setMarkTool(m)}
                />
              ))}
              {INKS.map((i) => (
                <PressableScale
                  key={i.key}
                  accessibilityLabel={t(i.label)}
                  accessibilityState={{ selected: i.key === ink }}
                  onPress={() => setInk(i.key)}
                  style={[styles.inkDot, { backgroundColor: colors[i.key] }, i.key === ink && styles.inkDotActive]}
                />
              ))}
            </View>
            <View style={styles.chips}>
              <Chip label={t('editor.watermark')} icon="text" onPress={() => setPrompt({ kind: 'watermark' })} />
              {markup.watermark ? (
                <Chip
                  label={t('editor.removeWatermark')}
                  color="danger"
                  onPress={() => setMarkup((m) => ({ ...m, watermark: null }))}
                />
              ) : null}
              <Chip
                label={t('editor.clearMarks')}
                disabled={!pendingMarkup}
                color="danger"
                onPress={() => {
                  setMarkup(EMPTY_MARKUP);
                  setMarkOrder([]);
                }}
              />
            </View>
          </>
        );
    }
  };

  const canUndo = dirty;

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      {/* LTR on purpose: overlays position by left/top in image space, also in Urdu. */}
      <View style={styles.canvas} onLayout={onLayout}>
        {working && frame ? (
          <View style={[styles.frame, frame]}>
            <Image source={{ uri: previewUri ?? working.uri }} style={styles.image} resizeMode="stretch" />
            {tool === 'crop' && fit ? (
              <CropOverlay
                quad={quad}
                imageWidth={working.width}
                imageHeight={working.height}
                scale={fit.scale}
                onChange={setQuad}
              />
            ) : null}
            {tool === 'erase' && fit ? (
              <MarkupOverlay
                markup={{ ...EMPTY_MARKUP, strokes: erasing }}
                imageWidth={working.width}
                imageHeight={working.height}
                scale={fit.scale}
                tool="fill"
                ink={ink}
                fillWidth={Math.max(6, Math.round(Math.min(working.width, working.height) * FILL_SIZES[brush]))}
                onStroke={(stroke) => setErasing((list) => [...list, stroke])}
              />
            ) : null}
            {tool === 'markup' && fit ? (
              <MarkupOverlay
                markup={markup}
                imageWidth={working.width}
                imageHeight={working.height}
                scale={fit.scale}
                tool={markTool}
                ink={ink}
                onStroke={addStroke}
                onTap={(at) => setPrompt({ kind: 'text', at })}
              />
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={styles.panel}>
        {/* Tool tabs: icon + label, the active one sits on an amber pill. */}
        <View style={styles.tabs} accessibilityRole="tablist">
          {TOOLS.map((item) => {
            const active = item.key === tool;
            return (
              <PressableScale
                key={item.key}
                onPress={() => switchTool(item.key)}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(item.label)}
                pressedScale={0.94}
              >
                <View style={[styles.tabIcon, active && styles.tabIconActive]}>
                  <Icon name={item.icon} size={22} color={active ? colors.onAccent : colors.textMuted} />
                </View>
                <AppText variant="label" color={active ? 'accentText' : 'textMuted'} numberOfLines={1}>
                  {t(item.label)}
                </AppText>
              </PressableScale>
            );
          })}
        </View>
        <View style={styles.toolPanel}>{renderToolPanel()}</View>
        <View style={styles.actions}>
          <PressableScale
            onPress={undo}
            disabled={!canUndo}
            style={[styles.roundAction, !canUndo && styles.disabled]}
            accessibilityRole="button"
            accessibilityLabel={t('editor.undo')}
            accessibilityState={{ disabled: !canUndo }}
          >
            <Icon name="undo" size={22} color={colors.text} />
          </PressableScale>
          <PressableScale
            onPress={startOver}
            disabled={!page || page.originalUri === working?.uri}
            style={[styles.roundAction, (!page || page.originalUri === working?.uri) && styles.disabled]}
            accessibilityRole="button"
            accessibilityLabel={t('editor.startOver')}
          >
            <Icon name="rotate" size={22} color={colors.text} />
          </PressableScale>
          <Button title={t('editor.save')} icon="check" style={styles.save} onPress={save} disabled={!working} />
        </View>
      </View>

      <PromptModal
        visible={prompt !== null}
        title={prompt?.kind === 'watermark' ? t('editor.watermarkTitle') : t('editor.addText')}
        label={t('editor.textLabel')}
        placeholder={prompt?.kind === 'watermark' ? t('editor.watermarkPlaceholder') : undefined}
        initialValue={prompt?.kind === 'watermark' ? (markup.watermark ?? '') : ''}
        confirmLabel={t('common.ok')}
        onConfirm={onPromptConfirm}
        onCancel={() => setPrompt(null)}
      />
      <BusyOverlay visible={busy !== null} message={busy ?? ''} />
    </SafeAreaView>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1, backgroundColor: colors.background },
  canvas: { flex: 1, margin: spacing.md, direction: 'ltr' },
  frame: { position: 'absolute' },
  image: { width: '100%', height: '100%' },
  panel: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tabs: { flexDirection: 'row', gap: spacing.xs },
  tab: { flex: 1, alignItems: 'center', gap: spacing.xxs },
  tabIcon: {
    width: 56,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconActive: { backgroundColor: colors.accent, ...shadows.glow },
  roundAction: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.4 },
  toolPanel: { gap: spacing.sm, minHeight: 72 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  physicalRow: { direction: 'ltr' },
  inkDot: {
    width: 30,
    height: 30,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: colors.border,
  },
  inkDotActive: { borderColor: colors.accent, borderWidth: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  save: { flex: 1, paddingHorizontal: spacing.md },
}));
