// DraftCropScreen.tsx - Manual corner adjust for one page of the scan draft (the fallback
// when automatic page detection missed or picked the wrong edges). Shows the ORIGINAL
// photo with the four corners; "Find edges" runs detection again, "Whole photo" resets.
// Apply straightens the original with the chosen corners and swaps the draft page.
import { useLayoutEffect, useState } from 'react';
import { Image, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { BusyOverlay } from '../../components/BusyOverlay';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { CropOverlay } from '../../components/editor/CropOverlay';
import { EmptyState } from '../../components/EmptyState';
import type { RootStackScreenProps } from '../../navigation/types';
import { applyDraftCrop, detectPageInImage, originalOf } from '../../services/autoCrop';
import { successFeedback } from '../../services/haptics';
import { redoLook } from '../../services/scanModes';
import { fitContain, fullQuad, isFullQuad, isValidQuad } from '../../services/imageFilters';
import { useScanDraftStore } from '../../store/scanDraftStore';
import { showToast } from '../../store/toastStore';
import type { Quad } from '../../types/editor';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError, userMessage } from '../../utils/errors';

export function DraftCropScreen({ navigation, route }: RootStackScreenProps<'DraftCrop'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const page = useScanDraftStore((s) => s.pages.find((p) => p.id === route.params.pageId));
  const original = page ? originalOf(page) : null;
  const [quad, setQuad] = useState<Quad>(() =>
    page?.crop?.quad ?? (original ? fullQuad(original.width, original.height) : fullQuad(1, 1)),
  );
  // Corners the user moved by hand count as 'manual'; untouched detected corners stay 'auto'.
  const [source, setSource] = useState<'auto' | 'manual'>(page?.crop?.source === 'auto' ? 'auto' : 'manual');
  const [confidence, setConfidence] = useState(page?.crop?.confidence ?? 0);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({ title: t('autocrop.title') });
  }, [navigation, t]);

  // The page can vanish if the draft was cleared meanwhile; nothing to edit then.
  if (!page || !original) {
    return (
      <View style={styles.root}>
        <EmptyState title={t('errors.notFound')} body={t('autocrop.missing')} />
      </View>
    );
  }

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({ width, height });
  };

  const findEdges = async () => {
    setBusy(t('autocrop.detecting'));
    try {
      const found = await detectPageInImage(original);
      if (found.found) {
        setQuad(found.quad);
        setSource('auto');
        setConfidence(found.confidence);
      } else {
        showToast(t('autocrop.notFound'), 'error');
      }
    } catch (e) {
      logError('draftCrop.detect', e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!isValidQuad(quad)) {
      showToast(t('editor.invalidCrop'), 'error');
      return;
    }
    setBusy(t('scan.working'));
    try {
      const whole = isFullQuad(quad, original.width, original.height);
      const next = await redoLook(await applyDraftCrop(page, whole ? null : quad, source, source === 'auto' ? confidence : 0));
      useScanDraftStore.getState().update(page.id, next);
      successFeedback();
      navigation.goBack();
    } catch (e) {
      logError('draftCrop.apply', e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const fit = fitContain(original.width, original.height, box.width, box.height);

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      {/* LTR on purpose: the corner overlay positions by left/top in image space. */}
      <View style={styles.canvas} onLayout={onLayout}>
        {fit.width > 0 ? (
          <View style={[styles.frame, { left: fit.x, top: fit.y, width: fit.width, height: fit.height }]}>
            <Image source={{ uri: original.uri }} style={styles.image} resizeMode="stretch" />
            <CropOverlay
              quad={quad}
              imageWidth={original.width}
              imageHeight={original.height}
              scale={fit.scale}
              onChange={(next) => {
                setQuad(next);
                setSource('manual');
              }}
            />
          </View>
        ) : null}
      </View>
      <View style={styles.panel}>
        <AppText variant="caption" color="textMuted">
          {t('autocrop.hint')}
        </AppText>
        <View style={styles.chips}>
          <Chip label={t('autocrop.detect')} icon="sparkle" color="accent" onPress={() => void findEdges()} />
          <Chip
            label={t('autocrop.wholePhoto')}
            icon="crop"
            onPress={() => {
              setQuad(fullQuad(original.width, original.height));
              setSource('manual');
            }}
          />
        </View>
        <Button title={t('autocrop.apply')} icon="check" onPress={() => void apply()} />
      </View>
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
    paddingVertical: spacing.md,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
}));
