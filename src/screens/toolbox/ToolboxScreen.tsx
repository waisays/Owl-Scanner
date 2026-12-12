// ToolboxScreen.tsx - Toolbox tab: every tool as a card, grouped into Import, Convert,
// Edit and Smart (AI) sections, with a search field that filters tools by name and
// description. Working tools run right here (capture flow, PDF export) or ask for a
// document first (DocumentPickerSheet) and then open the matching screen. Tools that
// arrive in a later update show a "Soon" pill and explain that when tapped.
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { DocumentPickerSheet } from '../../components/DocumentPickerSheet';
import type { IconName } from '../../components/Icon';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { Grid } from '../../components/ui/Grid';
import { SearchPill } from '../../components/ui/SearchPill';
import { ToolCard, type ToolTint } from '../../components/ui/ToolCard';
import { useCaptureFlow } from '../../hooks/useCaptureFlow';
import type { PdfToolKind } from '../../navigation/types';
import { pdfForDocument } from '../../services/pdf';
import { MIME, shareFile } from '../../services/share';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord } from '../../types/models';
import { makeStyles, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

/** Tools that need a document chosen first. */
type DocTool = 'sharePdf' | 'editPages' | 'readText' | 'translate';
/** Tools that run straight away. */
type DirectTool = 'scan' | 'photos' | 'files';
/** Tools with their own screen (PdfToolScreen). */
type ScreenTool = PdfToolKind;
type ToolId = DocTool | DirectTool | ScreenTool | 'soon';

/** i18n base of each tool: toolbox.tool.<key>.title / .desc */
type ToolKey =
  | 'scan' | 'photos' | 'files'
  | 'sharePdf' | 'word' | 'excel' | 'slides'
  | 'editPages' | 'merge' | 'split' | 'numbers' | 'protect' | 'compress'
  | 'readText' | 'translate' | 'codes' | 'count' | 'solver';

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
      { id: 'photos', key: 'photos', icon: 'image' },
      { id: 'files', key: 'files', icon: 'file' },
    ],
  },
  {
    title: 'toolbox.sectionConvert',
    tint: 'teal',
    tools: [
      { id: 'sharePdf', key: 'sharePdf', icon: 'share' },
      { id: 'soon', key: 'word', icon: 'word' },
      { id: 'soon', key: 'excel', icon: 'sheet' },
      { id: 'soon', key: 'slides', icon: 'slides' },
    ],
  },
  {
    title: 'toolbox.sectionEdit',
    tint: 'violet',
    tools: [
      { id: 'editPages', key: 'editPages', icon: 'edit' },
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
      { id: 'soon', key: 'codes', icon: 'qr' },
      { id: 'soon', key: 'count', icon: 'count' },
      { id: 'soon', key: 'solver', icon: 'sparkle' },
    ],
  },
];

const isDocTool = (id: ToolId): id is DocTool =>
  id === 'sharePdf' || id === 'editPages' || id === 'readText' || id === 'translate';

export function ToolboxScreen() {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigation = useNavigation();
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

  const sharePdf = async (doc: DocumentRecord) => {
    try {
      setExporting(t('document.buildingPdf', { done: 0, total: doc.pageCount }));
      const uri = await pdfForDocument(doc, {
        onProgress: (done, total) => setExporting(t('document.buildingPdf', { done, total })),
      });
      setExporting(null);
      await shareFile(uri, MIME.pdf, doc.title);
    } catch (e) {
      logError('toolbox.sharePdf', e);
      showToast(userMessage(e), 'error');
    } finally {
      setExporting(null);
    }
  };

  const runDocTool = (tool: DocTool, doc: DocumentRecord) => {
    if (tool === 'sharePdf') void sharePdf(doc);
    else if (tool === 'editPages') navigation.navigate('Document', { documentId: doc.id });
    else navigation.navigate('ReadText', { documentId: doc.id });
  };

  const onTool = (tool: Tool) => {
    if (tool.id === 'soon') return showToast(t('toolbox.notReady'));
    if (tool.id === 'scan') return void capture.scan();
    if (tool.id === 'photos') return void capture.gallery();
    if (tool.id === 'files') return void capture.files();
    if (
      tool.id === 'merge' ||
      tool.id === 'split' ||
      tool.id === 'protect' ||
      tool.id === 'numbers' ||
      tool.id === 'compress'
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
                badge={tool.id === 'soon' ? t('common.soon') : undefined}
                onPress={() => onTool(tool)}
              />
            ))}
          </Grid>
        </Animated.View>
      ))}

      <DocumentPickerSheet
        visible={picking !== null}
        title={picking?.title ?? ''}
        // Text tools and page editing need page images; PDF sharing works with any document.
        kind={picking?.tool === 'sharePdf' ? undefined : 'scan'}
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
