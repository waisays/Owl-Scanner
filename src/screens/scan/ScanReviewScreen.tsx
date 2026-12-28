// ScanReviewScreen.tsx - Shows the pages of the current scan draft before they are saved.
// Each page can be moved earlier/later, retaken (one-page scan) or removed; more pages can
// be scanned or picked from the gallery. Photos that went through automatic page detection
// show what happened (edges found / check the corners / no edges) and every page can open
// the corner adjust screen (DraftCrop). Saving creates a new document (name + target
// folder) or appends the pages to the document the draft was started from.
// Leaving with unsaved pages asks for confirmation (hardware back, swipe or header back).
import { useEffect, useState } from 'react';
import { Alert, Image, TextInput, View } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { Chip } from '../../components/Chip';
import { Icon, type IconName } from '../../components/Icon';
import { EmptyState } from '../../components/EmptyState';
import { ListItem } from '../../components/ListItem';
import { Screen } from '../../components/Screen';
import { useCaptureFlow } from '../../hooks/useCaptureFlow';
import type { RootStackScreenProps } from '../../navigation/types';
import { cropBadge, type CropBadge } from '../../services/autoCrop';
import { successFeedback } from '../../services/haptics';
import { canRetake } from '../../services/scanModes';
import { appendDraftToDocument, saveDraftAsDocument } from '../../services/storage';
import { useLibraryStore } from '../../store/libraryStore';
import { useScanDraftStore } from '../../store/scanDraftStore';
import { showToast } from '../../store/toastStore';
import type { DraftPage } from '../../types/models';
import { colors, radii, spacing, typography, makeStyles } from '../../theme';
import { formatDateTime } from '../../utils/dates';
import { logError, userMessage } from '../../utils/errors';
import { useUsageStore } from '../../store/usageStore';

/** Icon, colour and text of each framing badge. */
const BADGES: Record<CropBadge, { icon: IconName; color: 'secondary' | 'accent' | 'textMuted'; label: `autocrop.${CropBadge}` }> = {
  found: { icon: 'check', color: 'secondary', label: 'autocrop.found' },
  check: { icon: 'info', color: 'accent', label: 'autocrop.check' },
  none: { icon: 'crop', color: 'textMuted', label: 'autocrop.none' },
  manual: { icon: 'edit', color: 'secondary', label: 'autocrop.manual' },
};

/** Folder picker keys: a folder id, or ROOT_KEY for the library root. */
const ROOT_KEY = '__root__';

export function ScanReviewScreen({ navigation }: RootStackScreenProps<'ScanReview'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const pages = useScanDraftStore((s) => s.pages);
  const folderId = useScanDraftStore((s) => s.folderId);
  const targetDocumentId = useScanDraftStore((s) => s.documentId);
  const toPdf = useScanDraftStore((s) => s.toPdf);
  const folders = useLibraryStore((s) => s.folders);
  const capture = useCaptureFlow({ appendToDraft: true });

  // "Receipt 28 Dec 2026, 14:05" for the special modes, "Scan ..." for everything else.
  const mode = useScanDraftStore((s) => s.mode);
  const defaultTitle = () =>
    mode === 'document' ? t('scan.defaultTitle', { date: formatDateTime() }) : `${t(`toolbox.tool.${mode}.title`)} ${formatDateTime()}`;
  const [title, setTitle] = useState(defaultTitle);
  const [saving, setSaving] = useState(false);
  const [folderSheet, setFolderSheet] = useState(false);
  // Where to go once the draft is saved. Navigation runs in an effect after the draft
  // was cleared, so the "discard?" guard below is already off by then.
  const [done, setDone] = useState<{ documentId: string; appended: boolean; card: boolean; toPdf: boolean } | null>(null);

  // Folders are needed for the "Save to" picker.
  useEffect(() => {
    void useLibraryStore.getState().refresh();
  }, []);

  usePreventRemove(pages.length > 0, ({ data }) => {
    Alert.alert(t('review.discardTitle'), t('review.discardBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('review.discard'),
        style: 'destructive',
        onPress: () => {
          useScanDraftStore.getState().clear();
          navigation.dispatch(data.action);
        },
      },
    ]);
  });

  useEffect(() => {
    if (!done || pages.length > 0) return;
    if (done.appended) {
      // Back to the document we came from (it reloads on focus).
      navigation.popTo('Document', { documentId: done.documentId, offerContact: done.card });
    } else {
      // Close the capture screens, then open the new document above the tabs.
      navigation.popToTop();
      navigation.navigate('Document', { documentId: done.documentId, offerContact: done.card, sharePdf: done.toPdf });
    }
  }, [done, pages.length, navigation]);

  const retake = async (page: DraftPage) => {
    const next = await capture.retakeOne(page.mode);
    if (next) useScanDraftStore.getState().replace(page.id, next);
  };

  const save = async () => {
    if (pages.length === 0 || saving) return;
    const name = title.trim() || defaultTitle();
    const card = pages.some((p) => p.mode === 'businessCard');
    setSaving(true);
    try {
      if (targetDocumentId) {
        await appendDraftToDocument(targetDocumentId, pages);
        useScanDraftStore.getState().clear(false);
        setDone({ documentId: targetDocumentId, appended: true, card, toPdf: false });
        successFeedback();
        showToast(t('review.pagesAdded'), 'success');
      } else {
        const documentId = await saveDraftAsDocument(name, folderId, pages);
        useScanDraftStore.getState().clear(false);
        setDone({ documentId, appended: false, card, toPdf });
        successFeedback();
        showToast(t('review.saved'), 'success');
      }
      // Saving a scan counts as a task but is never blocked, so a capture is never lost.
      void useUsageStore.getState().record();
      void useLibraryStore.getState().refresh();
    } catch (e) {
      logError('review.save', e);
      showToast(userMessage(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const folderName =
    folderId === null ? t('review.noFolder') : (folders.find((f) => f.id === folderId)?.name ?? t('review.noFolder'));

  const folderChoices: Choice<string>[] = [
    { key: ROOT_KEY, label: t('review.noFolder'), icon: 'library', selected: folderId === null },
    ...folders.map((f) => ({
      key: f.id,
      label: f.name,
      icon: 'library' as const,
      subtitle: t('common.documents', { count: f.documentCount }),
      selected: f.id === folderId,
    })),
  ];

  const busyMessage = saving ? t('scan.working') : capture.busyMessage;

  return (
    <Screen edges={['bottom']}>
      {pages.length === 0 ? (
        <EmptyState title={t('review.title')} body={t('review.empty')} />
      ) : (
        pages.map((page, index) => {
          const badge = cropBadge(page);
          const info = badge ? BADGES[badge] : null;
          return (
          <Animated.View key={page.id} entering={FadeInDown.duration(300)} layout={LinearTransition}>
            <Card style={styles.pageCard}>
              <View style={styles.headerRow}>
                <AppText variant="caption" color="textMuted" style={styles.flexText}>
                  {t('review.pageOf', { current: index + 1, total: pages.length })}
                </AppText>
                {info ? (
                  <View style={styles.badge}>
                    <Icon name={info.icon} size={14} color={colors[info.color]} />
                    <AppText variant="caption" color={info.color}>
                      {t(info.label)}
                    </AppText>
                  </View>
                ) : null}
              </View>
              <Image
                source={{ uri: page.uri }}
                resizeMode="contain"
                style={[styles.preview, { aspectRatio: page.width > 0 && page.height > 0 ? page.width / page.height : 0.75 }]}
                accessibilityLabel={t('review.pageOf', { current: index + 1, total: pages.length })}
              />
              <View style={styles.actions}>
                <Chip
                  label={t('review.moveEarlier')}
                  icon="chevronBack"
                  disabled={index === 0}
                  onPress={() => useScanDraftStore.getState().move(page.id, -1)}
                />
                <Chip
                  label={t('review.moveLater')}
                  icon="chevron"
                  disabled={index === pages.length - 1}
                  onPress={() => useScanDraftStore.getState().move(page.id, 1)}
                />
                <Chip
                  label={t('autocrop.adjust')}
                  icon="crop"
                  color={badge === 'check' || badge === 'none' ? 'accent' : 'text'}
                  onPress={() => navigation.navigate('DraftCrop', { pageId: page.id })}
                />
                {canRetake(page) ? (
                  <Chip label={t('review.retake')} icon="scanFrame" color="accent" onPress={() => void retake(page)} />
                ) : null}
                <Chip
                  label={t('review.remove')}
                  icon="trash"
                  color="danger"
                  onPress={() => useScanDraftStore.getState().remove(page.id)}
                />
              </View>
            </Card>
          </Animated.View>
          );
        })
      )}

      <View style={styles.row}>
        <Button
          title={t('review.scanMore')}
          icon="scanFrame"
          variant="secondary"
          style={styles.flex}
          onPress={() => void capture.scan()}
        />
        <Button
          title={t('review.addPhotos')}
          icon="image"
          variant="secondary"
          style={styles.flex}
          onPress={() => void capture.gallery()}
        />
      </View>

      {pages.length > 0 && !targetDocumentId ? (
        <Card style={styles.form}>
          <AppText variant="caption" color="textMuted">
            {t('review.docTitle')}
          </AppText>
          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={80}
            selectionColor={colors.accent}
            placeholderTextColor={colors.textFaint}
            style={styles.input}
          />
          <ListItem
            icon="library"
            title={t('review.saveTo')}
            subtitle={folderName}
            showChevron
            onPress={() => setFolderSheet(true)}
          />
        </Card>
      ) : null}

      {pages.length > 0 ? (
        <Button
          title={t(targetDocumentId ? 'review.addToDocument' : toPdf ? 'review.createPdf' : 'review.save')}
          icon={toPdf ? 'share' : 'check'}
          loading={saving}
          onPress={() => void save()}
        />
      ) : null}

      <ChoiceSheet
        visible={folderSheet}
        title={t('review.saveTo')}
        choices={folderChoices}
        onSelect={(key) => useScanDraftStore.getState().setFolder(key === ROOT_KEY ? null : key)}
        onClose={() => setFolderSheet(false)}
      />
      <BusyOverlay visible={busyMessage !== null} message={busyMessage ?? ''} />
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  pageCard: { gap: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flexText: { flex: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
  },
  preview: {
    width: '100%',
    maxHeight: 420,
    borderRadius: radii.md,
    backgroundColor: colors.background,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1, paddingHorizontal: spacing.md },
  form: { gap: spacing.sm },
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
}));
