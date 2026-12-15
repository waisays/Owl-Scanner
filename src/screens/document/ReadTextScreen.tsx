// ReadTextScreen.tsx - Shows the text the owl read from a page or a whole document.
// Pages that were never read are run through on-device OCR first (one after another,
// with progress), and the result is stored in SQLite so the Library search finds it.
//   - one page (pageId given): the text is editable; Save stores the corrections
//   - whole document: all pages are shown together, read-only, with page headings
// Copy puts the text on the clipboard, Share opens the system share sheet, Translate
// opens the on-device translator with the current text.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Share, StyleSheet, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { usePreventRemove } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { FullAppCard } from '../../components/FullAppCard';
import { Screen } from '../../components/Screen';
import * as documentsRepo from '../../db/documents';
import * as pagesRepo from '../../db/pages';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { defaultOcrLanguages, isOcrAvailable, ocrEngineFor, recognizeText } from '../../services/ocr';
import { showToast } from '../../store/toastStore';
import type { Page } from '../../types/models';
import { colors, radii, spacing, typography, makeStyles } from '../../theme';
import { logError, userMessage } from '../../utils/errors';
import { useTaskGate } from '../../hooks/useTaskGate';

type Status = 'loading' | 'ready' | 'pdf' | 'missing';

export function ReadTextScreen({ navigation, route }: RootStackScreenProps<'ReadText'>) {
  const styles = useStyles();
  const { documentId, pageId } = route.params;
  const singlePage = pageId !== undefined;
  const { t } = useTranslation();
  const { ensureTask, taskDone } = useTaskGate();
  const [status, setStatus] = useState<Status>('loading');
  const [pages, setPages] = useState<Page[]>([]);
  // Page number (1-based) of each listed page inside the whole document.
  const [numbers, setNumbers] = useState<number[]>([]);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  // Guards against state updates after leaving the screen mid-OCR.
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: singlePage ? t('ocr.title') : t('ocr.documentTitle') });
  }, [navigation, singlePage, t]);

  /** Runs OCR on the given pages (all, or only the unread ones) and stores the text. */
  const readPages = useCallback(async (list: Page[], onlyUnread: boolean): Promise<Page[]> => {
    const todo = list.filter((p) => !onlyUnread || p.ocrText === null);
    const updated = new Map<string, string>();
    // Reading text is one task per run (already read pages are shown for free).
    if (todo.length > 0 && !ensureTask()) return list;
    try {
      for (let i = 0; i < todo.length; i += 1) {
        if (!mounted.current) break;
        setProgress({ current: i + 1, total: todo.length });
        const text = await recognizeText(todo[i].imageUri);
        await pagesRepo.setPageText(todo[i].id, text);
        updated.set(todo[i].id, text);
      }
    } catch (e) {
      logError('ocr.read', e);
      showToast(userMessage(e), 'error');
    } finally {
      if (mounted.current) setProgress(null);
    }
    if (updated.size > 0) taskDone();
    return list.map((p) => (updated.has(p.id) ? { ...p, ocrText: updated.get(p.id) ?? '' } : p));
  }, [ensureTask, taskDone]);

  // Load the document's pages once, then read any page that has no text yet.
  useEffect(() => {
    void (async () => {
      try {
        const doc = await documentsRepo.getDocument(documentId);
        if (!doc) {
          setStatus('missing');
          return;
        }
        if (doc.kind === 'pdf') {
          setStatus('pdf');
          return;
        }
        const all = await pagesRepo.listPages(documentId);
        const chosen = singlePage ? all.filter((p) => p.id === pageId) : all;
        if (chosen.length === 0) {
          setStatus('missing');
          return;
        }
        setNumbers(chosen.map((p) => all.indexOf(p) + 1));
        setPages(chosen);
        setStatus('ready');
        // Without the OCR module (Expo Go / web) stored text is shown but nothing is read.
        const read = isOcrAvailable() ? await readPages(chosen, true) : chosen;
        if (!mounted.current) return;
        setPages(read);
        if (singlePage) setDraft(read[0].ocrText ?? '');
      } catch (e) {
        logError('ocr.load', e);
        showToast(userMessage(e), 'error');
        if (mounted.current) setStatus('missing');
      }
    })();
  }, [documentId, pageId, singlePage, readPages]);

  const storedText = singlePage ? (pages[0]?.ocrText ?? '') : '';
  const dirty = singlePage && draft !== storedText;

  // Combined text for copy/share. Document mode adds a heading line per page.
  const fullText = useMemo(() => {
    if (singlePage) return draft.trim();
    return pages
      .map((p, i) => ({ heading: t('document.pageLabel', { number: numbers[i] ?? i + 1 }), text: p.ocrText ?? '' }))
      .filter((entry) => entry.text.trim().length > 0)
      .map((entry) => (pages.length > 1 ? `${entry.heading}\n${entry.text}` : entry.text))
      .join('\n\n');
  }, [singlePage, draft, pages, numbers, t]);

  usePreventRemove(dirty && !saving, ({ data }) => {
    Alert.alert(t('ocr.unsavedTitle'), t('ocr.unsavedBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('review.discard'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const readAgain = async () => {
    const run = async () => {
      const read = await readPages(pages, false);
      if (!mounted.current) return;
      setPages(read);
      if (singlePage) setDraft(read[0]?.ocrText ?? '');
    };
    if (dirty) {
      Alert.alert(t('ocr.replaceTitle'), t('ocr.replaceBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('ocr.replace'), style: 'destructive', onPress: () => void run() },
      ]);
    } else {
      await run();
    }
  };

  const save = async () => {
    const page = pages[0];
    if (!page) return;
    setSaving(true);
    try {
      await pagesRepo.setPageText(page.id, draft);
      setPages([{ ...page, ocrText: draft }]);
      successFeedback();
      showToast(t('ocr.saved'), 'success');
    } catch (e) {
      logError('ocr.save', e);
      showToast(userMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(fullText);
      successFeedback();
      showToast(t('ocr.copied'), 'success');
    } catch (e) {
      logError('ocr.copy', e);
      showToast(userMessage(e), 'error');
    }
  };

  const share = async () => {
    try {
      await Share.share({ message: fullText });
    } catch (e) {
      logError('ocr.share', e);
      showToast(userMessage(e), 'error');
    }
  };

  if (status === 'missing' || status === 'pdf') {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          title={status === 'pdf' ? t('ocr.documentTitle') : t('errors.notFound')}
          body={status === 'pdf' ? t('ocr.pdfNotSupported') : t('library.emptyBody')}
        />
      </Screen>
    );
  }

  const ocrReady = isOcrAvailable();
  const busy = progress !== null;
  const hasText = fullText.length > 0 || (singlePage && draft.length > 0);
  const nothingFound =
    ocrReady && status === 'ready' && !busy && !hasText && pages.every((p) => p.ocrText !== null);

  return (
    <Screen edges={['bottom']}>
      {!ocrReady ? <FullAppCard feature={t('document.readText')} /> : null}
      <View style={styles.actions}>
        <Chip label={t('ocr.copy')} icon="copy" disabled={!hasText || busy} onPress={() => void copy()} />
        <Chip label={t('ocr.share')} icon="share" disabled={!hasText || busy} onPress={() => void share()} />
        <Chip
          label={t('ocr.translate')}
          icon="translate"
          disabled={!hasText || busy}
          onPress={() => navigation.navigate('Translate', { text: fullText })}
        />
        <Chip label={t('ocr.readAgain')} icon="text" disabled={busy || !ocrReady} onPress={() => void readAgain()} />
      </View>

      {nothingFound && !singlePage ? (
        <EmptyState title={t('ocr.emptyTitle')} body={t('ocr.emptyBody')} />
      ) : null}

      {singlePage && status === 'ready' && !busy ? (
        <Animated.View entering={FadeIn.duration(250)} style={styles.block}>
          {nothingFound ? (
            <AppText variant="caption" color="textMuted">
              {t('ocr.emptyBody')}
            </AppText>
          ) : (
            <AppText variant="caption" color="textMuted">
              {t('ocr.editHint')}
            </AppText>
          )}
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            selectionColor={colors.accent}
            placeholder={t('ocr.emptyTitle')}
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            accessibilityLabel={t('ocr.title')}
          />
          <Button title={t('common.save')} disabled={!dirty} loading={saving} onPress={() => void save()} />
        </Animated.View>
      ) : null}

      {!singlePage && status === 'ready' && !nothingFound
        ? pages.map((p, i) =>
            p.ocrText ? (
              <Animated.View key={p.id} entering={FadeIn.duration(250)}>
                <Card style={styles.pageCard}>
                  <AppText variant="label" color="accent">
                    {t('document.pageLabel', { number: numbers[i] ?? i + 1 })}
                  </AppText>
                  <AppText variant="body" selectable>
                    {p.ocrText}
                  </AppText>
                </Card>
              </Animated.View>
            ) : null,
          )
        : null}

      <AppText variant="caption" color="textFaint" align="center">
        {ocrEngineFor(defaultOcrLanguages()) === 'tesseract' ? t('ocr.tesseractNote') : t('ocr.scriptNote')}
      </AppText>

      <BusyOverlay
        visible={busy}
        message={progress ? t('ocr.reading', { current: progress.current, total: progress.total }) : ''}
      />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  block: { gap: spacing.md },
  pageCard: { gap: spacing.sm },
  input: {
    ...typography.body,
    color: colors.text,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    minHeight: 240,
    textAlign: 'auto',
  },
}));
