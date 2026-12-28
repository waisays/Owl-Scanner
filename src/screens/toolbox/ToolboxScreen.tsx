// ToolboxScreen.tsx - Toolbox tab: every tool as a card, grouped into Import, Convert,
// Edit and Smart (AI) sections, with a search field that filters tools by name and
// description. Working tools run right here (capture flow, PDF export) or ask for a
// document first (DocumentPickerSheet) and then open the matching screen.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { AdBanner } from '../../components/AdBanner';
import { BusyOverlay } from '../../components/BusyOverlay';
import { DocumentPickerSheet } from '../../components/DocumentPickerSheet';
import type { IconName } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { Grid } from '../../components/ui/Grid';
import { SearchPill } from '../../components/ui/SearchPill';
import { ToolCard, type ToolTint } from '../../components/ui/ToolCard';
import { CAPTURE_MODES, isSpecialMode, SPECIAL_MODES, type SpecialMode } from '../../config/captureModes';
import { useCaptureFlow } from '../../hooks/useCaptureFlow';
import type { PdfToolKind } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { buildLongImage, savePagesToGallery } from '../../services/imageExport';
import { exportOffice, OFFICE_MIME, type OfficeFormat } from '../../services/office';
import { pdfForDocument } from '../../services/pdf';
import { MIME, printPdf, shareFile } from '../../services/share';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord } from '../../types/models';
import { makeStyles, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { useTaskGate } from '../../hooks/useTaskGate';

/** Tools that need a document chosen first. */
type DocTool = 'sharePdf' | 'editPages' | 'readText' | 'translate' | 'images' | 'longImage' | 'sign' | 'redact' | 'print' | OfficeFormat;
/** Tools that run straight away. */
type DirectTool = 'scan' | 'picturesPdf' | SpecialMode | 'photos' | 'files' | 'codes';
/** Tools with their own screen (PdfToolScreen). */
type ScreenTool = PdfToolKind;
type ToolId = DocTool | DirectTool | ScreenTool;

/** i18n base of each tool: toolbox.tool.<key>.title / .desc */
type ToolKey =
  | 'scan' | SpecialMode | 'photos' | 'files'
  | 'picturesPdf' | 'sharePdf' | 'images' | 'longImage' | 'word' | 'excel' | 'slides' | 'textFile' | 'print'
  | 'sign' | 'redact' | 'editPages' | 'arrange' | 'stamp' | 'merge' | 'split' | 'numbers' | 'protect' | 'compress'
  | 'readText' | 'translate' | 'codes';

type Tool = { id: ToolId; key: ToolKey; icon: IconName };

type Section = {
  title: 'toolbox.sectionImport' | 'toolbox.sectionConvert' | 'toolbox.sectionEdit' | 'toolbox.sectionSmart';
  tint: ToolTint;
  tools: Tool[];
};

const SECTIONS: Section[] = [
  {
    title: 'toolbox.sectionImport',
    tint: 'amber',
    tools: [
      { id: 'scan', key: 'scan', icon: 'scanFrame' },
      ...SPECIAL_MODES.map((mode) => ({ id: mode, key: mode, icon: CAPTURE_MODES[mode].icon })),
      { id: 'photos', key: 'photos', icon: 'image' },
      { id: 'files', key: 'files', icon: 'file' },
    ],
  },
  {
    title: 'toolbox.sectionConvert',
    tint: 'teal',
    tools: [
      { id: 'picturesPdf', key: 'picturesPdf', icon: 'image' },
      { id: 'sharePdf', key: 'sharePdf', icon: 'share' },
      { id: 'images', key: 'images', icon: 'image' },
      { id: 'longImage', key: 'longImage', icon: 'list' },
      { id: 'word', key: 'word', icon: 'word' },
      { id: 'excel', key: 'excel', icon: 'sheet' },
      { id: 'slides', key: 'slides', icon: 'slides' },
      { id: 'textFile', key: 'textFile', icon: 'text' },
      { id: 'print', key: 'print', icon: 'print' },
    ],
  },
  {
    title: 'toolbox.sectionEdit',
    tint: 'violet',
    tools: [
      { id: 'sign', key: 'sign', icon: 'pen' },
      { id: 'redact', key: 'redact', icon: 'redact' },
      { id: 'editPages', key: 'editPages', icon: 'edit' },
      { id: 'arrange', key: 'arrange', icon: 'sort' },
      { id: 'stamp', key: 'stamp', icon: 'text' },
      { id: 'merge', key: 'merge', icon: 'merge' },
      { id: 'split', key: 'split', icon: 'split' },
      { id: 'numbers', key: 'numbers', icon: 'list' },
      { id: 'protect', key: 'protect', icon: 'lock' },
      { id: 'compress', key: 'compress', icon: 'compress' },
    ],
  },
  {
    title: 'toolbox.sectionSmart',
    tint: 'blue',
    tools: [
      { id: 'readText', key: 'readText', icon: 'text' },
      { id: 'translate', key: 'translate', icon: 'translate' },
      { id: 'codes', key: 'codes', icon: 'qr' },
    ],
  },
];

const DOC_TOOLS: readonly ToolId[] = [
  'sharePdf', 'editPages', 'readText', 'translate', 'images', 'longImage', 'word', 'excel', 'slides', 'textFile',
  'sign', 'redact', 'print',
];
const isDocTool = (id: ToolId): id is DocTool => DOC_TOOLS.includes(id);
const isOffice = (id: DocTool): id is OfficeFormat => id === 'word' || id === 'excel' || id === 'slides' || id === 'textFile';
/** Tools that work with any document; the others need the page photos of a scan. */
const ANY_KIND: readonly ToolId[] = ['sharePdf', 'sign', 'redact', 'print'];

export function ToolboxScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { ensureTask, taskDone } = useTaskGate();
  const capture = useCaptureFlow();
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState<{ tool: DocTool; title: string } | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const title = (tool: Tool): string => t(`toolbox.tool.${tool.key}.title`);
  const desc = (tool: Tool): string => t(`toolbox.tool.${tool.key}.desc`);

  // Case-insensitive match on the translated name and description.
  const sections = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return SECTIONS;
    return SECTIONS.map((s) => ({
      ...s,
      tools: s.tools.filter((tool) => `${title(tool)} ${desc(tool)}`.toLocaleLowerCase().includes(q)),
    })).filter((s) => s.tools.length > 0);
    // title/desc only depend on the language, which re-renders the screen anyway.
  }, [query, t]);

  const sharePdf = async (doc: DocumentRecord, print = false) => {
    // Building a PDF from scans is a task; an imported PDF is shared as it is.
    const builds = doc.kind === 'scan';
    if (builds && !ensureTask()) return;
    try {
      setExporting(t('document.buildingPdf', { done: 0, total: doc.pageCount }));
      const uri = await pdfForDocument(doc, {
        onProgress: (done, total) => setExporting(t('document.buildingPdf', { done, total })),
      });
      setExporting(null);
      if (builds) taskDone();
      await (print ? printPdf(uri) : shareFile(uri, MIME.pdf, doc.title));
    } catch (e) {
      logError('toolbox.sharePdf', e);
      showToast(userMessage(e), 'error');
    } finally {
      setExporting(null);
    }
  };

  /** Builds a Word / Excel / PowerPoint file on the phone and opens the share sheet. */
  const shareOffice = async (doc: DocumentRecord, format: OfficeFormat) => {
    if (!ensureTask()) return;
    try {
      setExporting(t('pdfTool.working'));
      const uri = await exportOffice(doc, format, (step, done, total) =>
        setExporting(
          step === 'reading'
            ? t('office.reading', { done: done + 1, total })
            : t('office.building', { done: done + 1, total }),
        ),
      );
      setExporting(null);
      taskDone();
      successFeedback();
      await shareFile(uri, OFFICE_MIME[format], doc.title);
    } catch (e) {
      logError('toolbox.office', e);
      showToast(userMessage(e), 'error');
    } finally {
      setExporting(null);
    }
  };

  /** Pages to the photo library, or one long picture to share. */
  const exportImages = async (doc: DocumentRecord, long: boolean) => {
    const progress = (done: number, total: number) => setExporting(t('pdfTool.progress', { done, total }));
    if (!ensureTask()) return;
    try {
      setExporting(t('pdfTool.working'));
      if (long) {
        const uri = await buildLongImage(doc, progress);
        setExporting(null);
        taskDone();
        successFeedback();
        await shareFile(uri, MIME.jpeg, doc.title);
      } else {
        const saved = await savePagesToGallery(doc, progress);
        if (saved !== null) {
          taskDone();
          successFeedback();
          showToast(t('toolbox.imagesSaved', { count: saved }), 'success');
        }
      }
    } catch (e) {
      logError('toolbox.images', e);
      showToast(userMessage(e), 'error');
    } finally {
      setExporting(null);
    }
  };

  const runDocTool = (tool: DocTool, doc: DocumentRecord) => {
    if (isOffice(tool)) void shareOffice(doc, tool);
    else if (tool === 'images' || tool === 'longImage') void exportImages(doc, tool === 'longImage');
    else if (tool === 'sharePdf' || tool === 'print') void sharePdf(doc, tool === 'print');
    else if (tool === 'sign') navigation.navigate('Sign', { documentId: doc.id });
    else if (tool === 'redact') navigation.navigate('Redact', { documentId: doc.id });
    else if (tool === 'editPages') navigation.navigate('Document', { documentId: doc.id });
    else navigation.navigate('ReadText', { documentId: doc.id });
  };

  const onTool = (tool: Tool) => {
    if (tool.id === 'scan') return void capture.scan();
    if (isSpecialMode(tool.id)) return navigation.navigate('Scan', { mode: tool.id });
    if (tool.id === 'photos') return void capture.gallery();
    if (tool.id === 'picturesPdf') return void capture.gallery({ toPdf: true });
    if (tool.id === 'files') return void capture.files();
    if (tool.id === 'codes') return navigation.navigate('CodeScanner');
    if (
      tool.id === 'merge' ||
      tool.id === 'split' ||
      tool.id === 'protect' ||
      tool.id === 'numbers' ||
      tool.id === 'compress' ||
      tool.id === 'arrange' ||
      tool.id === 'stamp'
    ) {
      return navigation.navigate('PdfTool', { tool: tool.id });
    }
    if (isDocTool(tool.id)) {
      if (tool.id === 'translate') showToast(t('toolbox.translateHint'));
      setPicking({ tool: tool.id, title: title(tool) });
    }
  };

  return (
    <Screen title={t('toolbox.title')} subtitle={t('toolbox.subtitle')}>
      <SearchPill
        placeholder={t('toolbox.search')}
        value={query}
        onChangeText={setQuery}
        clearLabel={t('library.clearSearch')}
      />

      {sections.length === 0 ? (
        <AppText color="textMuted" align="center" style={styles.empty}>
          {t('toolbox.noMatch')}
        </AppText>
      ) : null}

      {sections.map((section, i) => (
        <Animated.View key={section.title} entering={FadeInDown.delay(i * 60).duration(350)} style={styles.section}>
          <SectionHeader title={t(section.title)} />
          <Grid gap={spacing.md}>
            {section.tools.map((tool) => (
              <ToolCard
                key={tool.key}
                icon={tool.icon}
                tint={section.tint}
                title={title(tool)}
                description={desc(tool)}
                onPress={() => onTool(tool)}
              />
            ))}
          </Grid>
        </Animated.View>
      ))}

      {/* Free plan only; the ads switch (src/config/ads.ts) decides. */}
      <AdBanner placement="toolbox" onRemoveAds={() => navigation.navigate('Paywall')} />

      <DocumentPickerSheet
        visible={picking !== null}
        title={picking?.title ?? ''}
        kind={picking && ANY_KIND.includes(picking.tool) ? undefined : 'scan'}
        onPick={(doc) => {
          if (picking) runDocTool(picking.tool, doc);
        }}
        onClose={() => setPicking(null)}
        onEmpty={() => {
          setPicking(null);
          showToast(t('toolbox.noDocuments'));
        }}
      />
      <BusyOverlay visible={exporting !== null || capture.busyMessage !== null} message={exporting ?? capture.busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  section: { gap: spacing.sm },
  empty: { marginTop: spacing.xl },
}));
