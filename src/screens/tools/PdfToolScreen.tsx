// PdfToolScreen.tsx - One screen for the document-level PDF tools (src/services/pdfTools):
//   merge     choose two or more documents in order -> a new PDF document in the library
//   protect   choose one document, enter a password twice -> locked PDF to share
//   split     choose one document and pages ("1-3, 5") -> a new PDF document with them
//   numbers   choose one document -> copy with "n / N" page numbers, share or keep
//   compress  choose one document and a level or a size limit ("200 KB") -> smaller PDF,
//             sizes compared, share or keep
//   arrange   choose one document, reorder / turn / leave out pages -> a new PDF document
//   stamp     choose one document, type text, pick watermark / top / bottom -> share or keep
// Everything runs on the phone; nothing is uploaded.
import { useCallback, useLayoutEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import type { IconName } from '../../components/Icon';
import { PromptModal } from '../../components/PromptModal';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { PageArranger } from '../../components/tools/PageArranger';
import { DocumentCard } from '../../components/ui/DocumentCard';
import * as documentsRepo from '../../db/documents';
import type { PdfToolKind, RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { initialPlan, isUnchanged, type PlanItem } from '../../services/pagePlan';
import {
  addPageNumbers,
  arrangePages,
  extractPages,
  fileSize,
  mergeDocuments,
  parsePageRanges,
  protectDocument,
  shrinkDocument,
  shrinkToTarget,
  stampText,
  type ShrinkLevel,
  type StampStyle,
} from '../../services/pdfTools';
import { MIME, shareFile } from '../../services/share';
import { kbToBytes, MAX_TARGET_KB, MIN_TARGET_KB, parseTargetKb, TARGET_PRESETS_KB } from '../../services/targetSize';
import { importPdf } from '../../services/storage';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord } from '../../types/models';
import { colors, makeStyles, radii, spacing, typography } from '../../theme';
import { formatShortDate } from '../../utils/dates';
import { logError, userMessage } from '../../utils/errors';
import { formatBytes, formatNumber, formatPercentValue } from '../../utils/format';
import { useTaskGate } from '../../hooks/useTaskGate';

const MIN_PASSWORD = 4;

/** A finished file waiting to be shared or kept in the library. */
type Result = { uri: string; title: string; headline: string; caption: string };

const TOOL_ICON: Record<PdfToolKind, IconName> = {
  merge: 'merge',
  split: 'split',
  protect: 'lock',
  numbers: 'list',
  compress: 'compress',
  arrange: 'sort',
  stamp: 'text',
};

/** Shrink choices: a general level, a preset limit in KB, or a limit the user types. */
type ShrinkChoice = ShrinkLevel | number | 'custom';
const SHRINK_CHOICES: ShrinkChoice[] = ['balanced', 'smallest', ...TARGET_PRESETS_KB, 'custom'];
/** "200 KB" in the active language (a limit is shown as typed, never turned into MB). */
const kbLabel = (kb: number) => formatBytes(1024).replace(formatNumber(1), formatNumber(kb));

const STAMP_STYLES: StampStyle[] = ['watermark', 'header', 'footer'];
/** Long enough for "CONFIDENTIAL - Company name - 2026", short enough for one line. */
const STAMP_MAX = 60;

export function PdfToolScreen({ navigation, route }: RootStackScreenProps<'PdfTool'>) {
  const styles = useStyles();
  const { tool } = route.params;
  const { t } = useTranslation();
  const { ensureTask, taskDone } = useTaskGate();
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);
  /** Selected document ids in tap order (merge uses the order, others keep one id). */
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [level, setLevel] = useState<ShrinkChoice>('balanced');
  const [customKb, setCustomKb] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [ranges, setRanges] = useState('');
  /** Arrange: the new page order (reset whenever another document is chosen). */
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [stamp, setStamp] = useState('');
  const [stampStyle, setStampStyle] = useState<StampStyle>('watermark');

  useLayoutEffect(() => {
    navigation.setOptions({ title: t(`pdfTool.${tool}.title`) });
  }, [navigation, t, tool]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      documentsRepo
        .listAllDocuments('updated')
        .then((all) => {
          if (active) setDocs(all);
        })
        .catch((e: unknown) => {
          logError('pdfTool.load', e);
          showToast(userMessage(e), 'error');
          if (active) setDocs([]);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const multi = tool === 'merge';
  const chosen = selected.map((id) => docs?.find((d) => d.id === id)).filter((d): d is DocumentRecord => !!d);

  const toggle = (id: string) => {
    setResult(null);
    setSelected((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      return multi ? [...cur, id] : [id];
    });
    const doc = docs?.find((d) => d.id === id);
    setPlan(doc && !selected.includes(id) ? initialPlan(doc.pageCount) : []);
  };

  /**
   * Runs a tool step with the busy overlay and error toast. `counts`: the step is a daily
   * task (it builds a new PDF); a task that returns false produced nothing and costs nothing.
   */
  const run = async (label: string, task: () => Promise<void | boolean>, counts = true) => {
    if (counts && !ensureTask()) return;
    try {
      setBusy(t('pdfTool.working'));
      const produced = await task();
      if (counts && produced !== false) taskDone();
    } catch (e) {
      logError(label, e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const progress = (done: number, total: number) => setBusy(t('pdfTool.progress', { done, total }));

  const doMerge = (title: string) =>
    run('pdfTool.merge', async () => {
      const uri = await mergeDocuments(chosen, title, progress);
      const id = await importPdf(uri, title, null);
      successFeedback();
      showToast(t('pdfTool.merge.done'), 'success');
      void useLibraryStore.getState().refresh();
      navigation.replace('Document', { documentId: id });
    });

  const passwordError =
    password.length > 0 && password.length < MIN_PASSWORD
      ? t('pdfTool.protect.tooShort', { count: MIN_PASSWORD })
      : repeat.length > 0 && repeat !== password
        ? t('pdfTool.protect.mismatch')
        : null;
  const passwordOk = password.length >= MIN_PASSWORD && repeat === password;

  const doProtect = () =>
    run('pdfTool.protect', async () => {
      const doc = chosen[0];
      const uri = await protectDocument(doc, password, progress);
      setBusy(null);
      successFeedback();
      await shareFile(uri, MIME.pdf, doc.title);
    });

  /** The size limit in KB: undefined = a general level, null = typed size not valid yet. */
  const targetKb = level === 'custom' ? parseTargetKb(customKb) : typeof level === 'number' ? level : undefined;

  const doShrink = () =>
    run('pdfTool.compress', async () => {
      const doc = chosen[0];
      if (targetKb === null) return false;
      if (targetKb !== undefined) {
        const target = await shrinkToTarget(doc, kbToBytes(targetKb), progress);
        const size = kbLabel(targetKb);
        if (target.fits) successFeedback();
        setResult({
          uri: target.uri,
          title: `${doc.title} (${t('pdfTool.compress.smallSuffix')})`,
          headline: `${formatBytes(target.before)} → ${formatBytes(target.after)}`,
          caption: target.fits
            ? t('pdfTool.compress.fits', { size })
            : t(doc.kind === 'pdf' ? 'pdfTool.compress.tooBigPdf' : 'pdfTool.compress.tooBig', { size }),
        });
        return target.fits; // a missed limit does not use up a daily task
      }
      if (level !== 'balanced' && level !== 'smallest') return false;
      const r = await shrinkDocument(doc, level, progress);
      successFeedback();
      setResult({
        uri: r.uri,
        title: `${doc.title} (${t('pdfTool.compress.smallSuffix')})`,
        headline: `${formatBytes(r.before)} → ${formatBytes(r.after)}`,
        caption:
          r.after < r.before
            ? t('pdfTool.compress.saved', { percent: formatPercentValue(1 - r.after / Math.max(r.before, 1)) })
            : t('pdfTool.compress.noGain'),
      });
      return undefined;
    });

  const pickedIndices = chosen.length === 1 ? parsePageRanges(ranges, chosen[0].pageCount) : null;

  const doSplit = () =>
    run('pdfTool.split', async () => {
      const doc = chosen[0];
      if (!pickedIndices) return false;
      const title = `${doc.title} (${t('pdfTool.split.pagesSuffix', { pages: ranges.trim() })})`;
      const uri = await extractPages(doc, pickedIndices, title, progress);
      const id = await importPdf(uri, title, doc.folderId);
      successFeedback();
      showToast(t('pdfTool.split.done'), 'success');
      void useLibraryStore.getState().refresh();
      navigation.replace('Document', { documentId: id });
    });

  const doNumbers = () =>
    run('pdfTool.numbers', async () => {
      const doc = chosen[0];
      const uri = await addPageNumbers(doc, progress);
      successFeedback();
      setResult({
        uri,
        title: `${doc.title} (${t('pdfTool.numbers.suffix')})`,
        headline: t('common.pages', { count: doc.pageCount }),
        caption: `${t('pdfTool.numbers.ready')} · ${formatBytes(fileSize(uri))}`,
      });
    });

  const doArrange = () =>
    run('pdfTool.arrange', async () => {
      const doc = chosen[0];
      if (plan.length === 0) return false;
      const title = `${doc.title} (${t('pdfTool.arrange.suffix')})`;
      const uri = await arrangePages(doc, plan, title, progress);
      const id = await importPdf(uri, title, doc.folderId);
      successFeedback();
      showToast(t('pdfTool.arrange.done'), 'success');
      void useLibraryStore.getState().refresh();
      navigation.replace('Document', { documentId: id });
    });

  const doStamp = () =>
    run('pdfTool.stamp', async () => {
      const doc = chosen[0];
      const uri = await stampText(doc, stamp, stampStyle, progress);
      successFeedback();
      setResult({
        uri,
        title: `${doc.title} (${t(`pdfTool.stamp.suffix.${stampStyle}`)})`,
        headline: t(`pdfTool.stamp.style.${stampStyle}`),
        caption: `${t('pdfTool.stamp.ready')} · ${formatBytes(fileSize(uri))}`,
      });
    });

  const keepResult = () =>
    run('pdfTool.keep', async () => {
      if (!result) return;
      const id = await importPdf(result.uri, result.title, null);
      void useLibraryStore.getState().refresh();
      showToast(t('pdfTool.kept'), 'success');
      navigation.replace('Document', { documentId: id });
    }, false);

  if (docs && docs.length < (multi ? 2 : 1)) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          title={t(`pdfTool.${tool}.title`)}
          body={multi ? t('pdfTool.merge.needTwo') : t('toolbox.noDocuments')}
          actionLabel={t('home.scanCta')}
          onAction={() => navigation.navigate('Scan')}
        />
      </Screen>
    );
  }

  const canRun =
    tool === 'merge'
      ? chosen.length >= 2
      : tool === 'protect'
        ? chosen.length === 1 && passwordOk
        : tool === 'split'
          ? pickedIndices !== null
          : tool === 'compress'
            ? chosen.length === 1 && targetKb !== null
            : tool === 'stamp'
            ? chosen.length === 1 && stamp.trim().length > 0
            : tool === 'arrange'
            ? chosen.length === 1 && plan.length > 0 && !isUnchanged(plan, chosen[0].pageCount)
            : chosen.length === 1;

  return (
    <Screen edges={['bottom']}>
      <AppText color="textMuted">{t(`pdfTool.${tool}.intro`)}</AppText>

      {/* Tool options and the main action stay above the long document list. */}
      {tool === 'merge' && chosen.length > 0 ? (
        <Card>
          <AppText variant="label" color="textMuted">
            {t('pdfTool.merge.order').toUpperCase()}
          </AppText>
          {chosen.map((d, i) => (
            <AppText key={d.id} numberOfLines={1}>
              {i + 1}. {d.title}
            </AppText>
          ))}
        </Card>
      ) : null}

      {tool === 'protect' && chosen.length === 1 ? (
        <Card style={styles.form}>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder={t('pdfTool.protect.password')}
            placeholderTextColor={colors.textFaint}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
            accessibilityLabel={t('pdfTool.protect.password')}
          />
          <TextInput
            value={repeat}
            onChangeText={setRepeat}
            placeholder={t('pdfTool.protect.repeat')}
            placeholderTextColor={colors.textFaint}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, passwordError ? styles.inputError : null]}
            accessibilityLabel={t('pdfTool.protect.repeat')}
          />
          <AppText variant="caption" color={passwordError ? 'danger' : 'textFaint'}>
            {passwordError ?? t('pdfTool.protect.note')}
          </AppText>
        </Card>
      ) : null}

      {tool === 'split' && chosen.length === 1 ? (
        <Card style={styles.form}>
          <TextInput
            value={ranges}
            onChangeText={setRanges}
            placeholder={t('pdfTool.split.placeholder')}
            placeholderTextColor={colors.textFaint}
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
            style={[styles.input, ranges.trim().length > 0 && !pickedIndices ? styles.inputError : null]}
            accessibilityLabel={t('pdfTool.split.label')}
          />
          <AppText variant="caption" color={ranges.trim().length > 0 && !pickedIndices ? 'danger' : 'textFaint'}>
            {ranges.trim().length > 0 && !pickedIndices
              ? t('pdfTool.split.invalid', { count: chosen[0].pageCount })
              : pickedIndices
                ? t('pdfTool.split.willTake', { count: pickedIndices.length })
                : t('pdfTool.split.hint', { count: chosen[0].pageCount })}
          </AppText>
        </Card>
      ) : null}

      {tool === 'compress' && chosen.length === 1 ? (
        <Card style={styles.form}>
          <View style={styles.chips}>
            {SHRINK_CHOICES.map((c) => (
              <Chip
                key={c}
                label={typeof c === 'number' ? kbLabel(c) : t(`pdfTool.compress.${c}`)}
                icon={c === level ? 'check' : undefined}
                color={c === level ? 'accent' : 'text'}
                onPress={() => {
                  setLevel(c);
                  setResult(null);
                }}
              />
            ))}
          </View>
          {level === 'custom' ? (
            <TextInput
              value={customKb}
              onChangeText={(v) => {
                setCustomKb(v);
                setResult(null);
              }}
              placeholder={t('pdfTool.compress.customPlaceholder')}
              placeholderTextColor={colors.textFaint}
              keyboardType="number-pad"
              maxLength={6}
              style={[styles.input, customKb.length > 0 && targetKb === null ? styles.inputError : null]}
              accessibilityLabel={t('pdfTool.compress.customPlaceholder')}
            />
          ) : null}
          {targetKb !== undefined ? (
            <AppText variant="caption" color={customKb.length > 0 && targetKb === null ? 'danger' : 'textFaint'}>
              {targetKb === null
                ? t('pdfTool.compress.customRange', { min: formatNumber(MIN_TARGET_KB), max: formatNumber(MAX_TARGET_KB) })
                : t('pdfTool.compress.targetHint', { size: kbLabel(targetKb) })}
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {tool === 'stamp' && chosen.length === 1 ? (
        <Card style={styles.form}>
          <TextInput
            value={stamp}
            onChangeText={(v) => {
              setStamp(v);
              setResult(null);
            }}
            placeholder={t('pdfTool.stamp.placeholder')}
            placeholderTextColor={colors.textFaint}
            maxLength={STAMP_MAX}
            style={styles.input}
            accessibilityLabel={t('pdfTool.stamp.label')}
          />
          <View style={styles.chips}>
            {STAMP_STYLES.map((s) => (
              <Chip
                key={s}
                label={t(`pdfTool.stamp.style.${s}`)}
                icon={s === stampStyle ? 'check' : undefined}
                color={s === stampStyle ? 'accent' : 'text'}
                onPress={() => {
                  setStampStyle(s);
                  setResult(null);
                }}
              />
            ))}
          </View>
          <AppText variant="caption" color="textFaint">
            {t('pdfTool.stamp.note')}
          </AppText>
        </Card>
      ) : null}

      {tool === 'arrange' && chosen.length === 1 && plan.length > 0 ? (
        <>
          <View style={styles.chips}>
            <AppText variant="caption" color="textFaint" style={styles.flex}>
              {t('pdfTool.arrange.willMake', { count: plan.length })}
            </AppText>
            <Chip
              label={t('pdfTool.arrange.reset')}
              icon="undo"
              disabled={isUnchanged(plan, chosen[0].pageCount)}
              onPress={() => setPlan(initialPlan(chosen[0].pageCount))}
            />
          </View>
          <PageArranger document={chosen[0]} plan={plan} onChange={setPlan} />
        </>
      ) : null}

      {result ? (
        <Animated.View entering={FadeInDown.duration(300)}>
          <Card glow style={styles.result}>
            <AppText variant="heading">{result.headline}</AppText>
            <AppText variant="caption" color="textMuted">
              {result.caption}
            </AppText>
            <View style={styles.row}>
              <Button
                title={t('ocr.share')}
                icon="share"
                style={styles.flex}
                onPress={() =>
                  void shareFile(result.uri, MIME.pdf, result.title).catch((e: unknown) => showToast(userMessage(e), 'error'))
                }
              />
              <Button title={t('pdfTool.keep')} variant="secondary" style={styles.flex} onPress={() => void keepResult()} />
            </View>
          </Card>
        </Animated.View>
      ) : (
        <Button
          title={t(`pdfTool.${tool}.action`)}
          icon={TOOL_ICON[tool]}
          disabled={!canRun}
          onPress={() => {
            if (tool === 'merge') setNaming(true);
            else if (tool === 'protect') void doProtect();
            else if (tool === 'split') void doSplit();
            else if (tool === 'numbers') void doNumbers();
            else if (tool === 'arrange') void doArrange();
            else if (tool === 'stamp') void doStamp();
            else void doShrink();
          }}
        />
      )}

      <SectionHeader title={multi ? t('pdfTool.pickMany') : t('pdfTool.pickOne')} />
      <Card>
        {(docs ?? []).map((doc) => (
          <DocumentCard
            key={doc.id}
            variant="list"
            document={doc}
            selected={selected.includes(doc.id)}
            onPress={() => toggle(doc.id)}
          />
        ))}
      </Card>

      <PromptModal
        visible={naming}
        title={t('pdfTool.merge.nameTitle')}
        label={t('document.name')}
        initialValue={t('pdfTool.merge.defaultName', { date: formatShortDate(new Date().toISOString()) })}
        confirmLabel={t('pdfTool.merge.action')}
        onConfirm={(name) => {
          setNaming(false);
          void doMerge(name);
        }}
        onCancel={() => setNaming(false)}
      />
      <BusyOverlay visible={busy !== null} message={busy ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  form: { gap: spacing.md },
  input: {
    ...typography.body,
    color: colors.text,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    textAlign: 'auto',
  },
  inputError: { borderColor: colors.danger },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  result: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  flex: { flex: 1 },
}));
