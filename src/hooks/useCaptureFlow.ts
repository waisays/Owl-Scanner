// useCaptureFlow.ts - One place for "get pages in, then review them". Used by the Scan
// sheet, the review screen (scan more / add photos), folders and documents.
//   - scan / gallery: images are normalized into the scan draft, then ScanReview opens
//   - target.mode (ID card, book) turns the photos into finished pages (services/scanModes)
//   - files: images go to the draft as well; PDFs are imported directly as documents
// Photos that did not come from the ML Kit scanner (gallery, files, system camera) get
// automatic page detection + perspective crop when the setting is on (services/autoCrop).
// `busyMessage` is non-null while work is running (render it with <BusyOverlay />).
import { useCallback, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import {
  isScannerAvailable,
  pickFiles,
  pickImagesFromGallery,
  scanWithCamera,
  takeOnePhoto,
  titleFromFileName,
} from '../services/scanner';
import { prepareDraftPages } from '../services/autoCrop';
import { prepareModePages } from '../services/scanModes';
import i18n, { isRtlLanguage } from '../i18n';
import { importPdf } from '../services/storage';
import { successFeedback } from '../services/haptics';
import { useLibraryStore } from '../store/libraryStore';
import { useScanDraftStore } from '../store/scanDraftStore';
import { useSettingsStore } from '../store/settingsStore';
import { showToast } from '../store/toastStore';
import type { DraftPage, ScanMode } from '../types/models';
import { logError, userMessage } from '../utils/errors';

export type CaptureTarget = { folderId?: string | null; documentId?: string | null; mode?: ScanMode };

type Options = {
  /** true = add to the current draft (review screen); false = start a new draft. */
  appendToDraft?: boolean;
};

export function useCaptureFlow({ appendToDraft = false }: Options = {}) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  /** Normalizes raw image URIs into the draft and opens the review screen. */
  const addToDraft = useCallback(
    async (uris: string[], target: CaptureTarget, fromScanner: boolean) => {
      const draft = useScanDraftStore.getState();
      if (!appendToDraft) draft.begin({ folderId: target.folderId ?? null, documentId: target.documentId ?? null });
      setBusyMessage(t('scan.working'));
      // ML Kit already found and straightened the page; everything else gets our detection.
      const autoCrop = !fromScanner && useSettingsStore.getState().autoCrop;
      const pages = await prepareModePages(uris, target.mode ?? 'document', isRtlLanguage(i18n.language), autoCrop, (done, total) =>
        setBusyMessage(t(autoCrop ? 'autocrop.progress' : 'scan.progress', { done, total })),
      );
      useScanDraftStore.getState().add(pages);
      if (!appendToDraft) navigation.navigate('ScanReview');
    },
    [appendToDraft, navigation, t],
  );

  /** Runs a capture step with busy state and error toasts. */
  const run = useCallback(async (label: string, task: () => Promise<void>) => {
    try {
      await task();
    } catch (e) {
      logError(label, e);
      showToast(userMessage(e), 'error');
    } finally {
      setBusyMessage(null);
    }
  }, []);

  const scan = useCallback(
    (target: CaptureTarget = {}) =>
      run('capture.scan', async () => {
        // Without the ML Kit scanner (Expo Go, no Play services) use our own camera screen.
        if (!isScannerAvailable()) {
          navigation.navigate('CameraCapture', {
            folderId: target.folderId ?? null,
            documentId: target.documentId ?? null,
            mode: target.mode,
          });
          return;
        }
        const card = target.mode === 'idCard';
        const uris = await scanWithCamera(card ? 2 : undefined);
        if (!uris) return;
        if (card && uris.length === 1) {
          // Only the front so far: open the scanner again for the back. Cancel = front only.
          showToast(t('scan.idCardBack'), 'info');
          uris.push(...((await scanWithCamera(1)) ?? []));
        }
        await addToDraft(uris, target, true);
      }),
    [addToDraft, navigation, run],
  );

  const gallery = useCallback(
    (target: CaptureTarget = {}) =>
      run('capture.gallery', async () => {
        const uris = await pickImagesFromGallery();
        if (uris) await addToDraft(uris, target, false);
      }),
    [addToDraft, run],
  );

  const files = useCallback(
    (target: CaptureTarget = {}) =>
      run('capture.files', async () => {
        const picked = await pickFiles();
        if (!picked) return;
        if (picked.skipped.length > 0) {
          showToast(t('scan.skippedFiles', { names: picked.skipped.join(', ') }), 'error');
        }
        let lastPdfId: string | null = null;
        if (picked.pdfs.length > 0) {
          setBusyMessage(t('scan.working'));
          for (const pdf of picked.pdfs) {
            lastPdfId = await importPdf(pdf.uri, titleFromFileName(pdf.name), target.folderId ?? null);
          }
          successFeedback();
          showToast(t('scan.pdfImported', { count: picked.pdfs.length }), 'success');
          void useLibraryStore.getState().refresh();
        }
        if (picked.images.length > 0) {
          await addToDraft(picked.images, target, false);
        } else if (lastPdfId && picked.pdfs.length === 1 && !appendToDraft) {
          navigation.navigate('Document', { documentId: lastPdfId });
        }
      }),
    [addToDraft, appendToDraft, navigation, run, t],
  );

  /** Scans one page and returns it normalized (for "retake"); null when cancelled. */
  const retakeOne = useCallback(
    async (): Promise<DraftPage | null> => {
      // A holder object, because TypeScript does not track assignments made in closures.
      const box: { page: DraftPage | null } = { page: null };
      await run('capture.retake', async () => {
        const fromScanner = isScannerAvailable();
        const uris = fromScanner ? await scanWithCamera(1) : await takeOnePhoto().then((u) => (u ? [u] : null));
        if (!uris) return;
        setBusyMessage(t('scan.working'));
        const autoCrop = !fromScanner && useSettingsStore.getState().autoCrop;
        const [page] = await prepareDraftPages(uris.slice(0, 1), autoCrop);
        box.page = page ?? null;
      });
      return box.page;
    },
    [run, t],
  );

  return { busyMessage, scan, gallery, files, retakeOne };
}
