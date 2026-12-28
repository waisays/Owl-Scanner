// PageArranger.tsx - The page list of the "Arrange pages" PDF tool. Each row is one page
// of the new PDF: a preview (the page photo for scans, a small drawn picture for imported
// PDFs, the page number until it is ready), then turn, earlier, later and remove. The list order
// is the new page order. State lives in the caller as a pagePlan.ts plan.
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { LinearTransition } from 'react-native-reanimated';
import * as pagesRepo from '../../db/pages';
import { openPdfPages, type PdfPages } from '../../services/pdfRender';
import { movePlanItem, removePlanItem, rotatePlanItem, type PlanItem } from '../../services/pagePlan';
import type { DocumentRecord } from '../../types/models';
import { colors, makeStyles, radii, spacing } from '../../theme';
import { logError } from '../../utils/errors';
import { AppText } from '../AppText';
import { Card } from '../Card';
import { Chip } from '../Chip';

type Props = {
  document: DocumentRecord;
  plan: PlanItem[];
  onChange: (plan: PlanItem[]) => void;
};

const THUMB = 64;
/** Drawn previews of imported PDFs: size in px, and a limit so long files stay quick. */
const PREVIEW_EDGE = 200;
const MAX_PREVIEWS = 60;

export function PageArranger({ document, plan, onChange }: Props) {
  const styles = useStyles();
  const { t } = useTranslation();
  /** Page pictures by original page index. */
  const [photos, setPhotos] = useState<(string | undefined)[]>([]);

  useEffect(() => {
    let active = true;
    setPhotos([]);
    if (document.kind === 'pdf') {
      let pdf: PdfPages | null = null;
      void (async () => {
        try {
          pdf = await openPdfPages(document.sourceUri ?? '');
          for (let i = 0; active && i < Math.min(pdf.count, MAX_PREVIEWS); i++) {
            const { uri } = await pdf.draw(i, PREVIEW_EDGE);
            if (active) setPhotos((all) => Object.assign([...all], { [i]: uri }));
          }
        } catch (e) {
          if (active) logError('pageArranger.draw', e); // the page numbers stay
        } finally {
          if (!active) pdf?.close();
        }
      })();
      return () => {
        active = false;
        pdf?.close();
      };
    }
    pagesRepo
      .listPages(document.id)
      .then((pages) => {
        if (active) setPhotos(pages.map((p) => p.imageUri));
      })
      .catch((e: unknown) => logError('pageArranger.load', e)); // previews are optional
    return () => {
      active = false;
    };
  }, [document.id, document.kind, document.sourceUri]);

  return (
    <Card style={styles.card}>
      {plan.map((item, index) => {
        const photo = photos[item.source];
        const label = t('pdfTool.arrange.pageFrom', { current: index + 1, source: item.source + 1 });
        return (
          <Animated.View key={`${item.source}`} layout={LinearTransition} style={styles.row}>
            <View style={styles.thumb} accessible accessibilityLabel={label}>
              {photo ? (
                <Image
                  source={{ uri: photo }}
                  resizeMode="contain"
                  style={[styles.photo, { transform: [{ rotate: `${item.rotation}deg` }] }]}
                />
              ) : (
                <AppText variant="heading" color="textMuted" style={{ transform: [{ rotate: `${item.rotation}deg` }] }}>
                  {item.source + 1}
                </AppText>
              )}
            </View>
            <View style={styles.body}>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>
                {label}
                {item.rotation !== 0 ? ` · ${item.rotation}°` : ''}
              </AppText>
              <View style={styles.actions}>
                <Chip label={t('pdfTool.arrange.turn')} icon="rotate" color="accent" onPress={() => onChange(rotatePlanItem(plan, index))} />
                <Chip
                  label={t('review.moveEarlier')}
                  icon="chevronBack"
                  disabled={index === 0}
                  onPress={() => onChange(movePlanItem(plan, index, -1))}
                />
                <Chip
                  label={t('review.moveLater')}
                  icon="chevron"
                  disabled={index === plan.length - 1}
                  onPress={() => onChange(movePlanItem(plan, index, 1))}
                />
                <Chip
                  label={t('review.remove')}
                  icon="trash"
                  color="danger"
                  disabled={plan.length === 1}
                  onPress={() => onChange(removePlanItem(plan, index))}
                />
              </View>
            </View>
          </Animated.View>
        );
      })}
    </Card>
  );
}

const useStyles = makeStyles(() => ({
  card: { gap: spacing.md },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: { width: THUMB, height: THUMB },
  body: { flex: 1, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
}));
