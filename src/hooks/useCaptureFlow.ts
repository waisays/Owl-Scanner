// useCaptureFlow.ts - One place for "get pages in, then review them". Used by the Scan
// sheet, the review screen (scan more / add photos), folders and documents.
//   - scan / gallery: images are normalized into the scan draft, then ScanReview opens
//   - target.mode (ID card, book, receipt ...) turns the photos into finished pages (services/scanModes)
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

export type CaptureTarget = { folderId?: string | null; documentId?: string | null; mode?: ScanMode; toPdf?: boolean };

type Options = {
  /** true = add to the current draft (review screen); false = start a new draft. */
  appendToDraft?: boolean;
};

export function useCaptureFlow({ appendToDraft = false }: Options = {}) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  /** The mode asked for; adding to a draft continues in the mode the draft was started with. */
  const modeOf = useCallback(
    (target: CaptureTarget): ScanMode => target.mode ?? (appendToDraft ? useScanDraftStore.getState().mode : 'document'),
    [appendToDraft],
  );

  /** Normalizes raw image URIs into the draft and opens the review screen. */
  const addToDraft = useCallback(
    async (uris: string[], target: CaptureTarget, fromScanner: boolean) => {
      const draft = useScanDraftStore.getState();
      const mode = modeOf(target);
      if (!appendToDraft) {
        draft.begin({ folderId: target.folderId ?? null, documentId: target.documentId ?? null, mode, toPdf: target.toPdf });
      }
      setBusyMessage(t('scan.working'));
      // ML Kit already found and straightened the page; everything else gets our detection.
      const autoCrop = !fromScanner && useSettingsStore.getState().autoCrop;
      const pages = await prepareModePages(uris, mode, isRtlLanguage(i18n.language), autoCrop, (done, total) =>
        setBusyMessage(t(autoCrop ? 'autocrop.progress' : 'scan.progress', { done, total })),
      );
      useScanDraftStore.getState().add(pages);
      if (!appendToDraft) navigation.navigate('ScanReview');
    },
    [appendToDraft, modeOf, navigation, t],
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
        const ownCamera = () =>
          navigation.navigate('CameraCapture', {
            folderId: target.folderId ?? null,
            documentId: target.documentId ?? null,
            mode: modeOf(target),
            append: appendToDraft,
          });
        // Without the ML Kit scanner (Expo Go, no Play services) use our own camera screen.
        if (!isScannerAvailable()) {
          ownCamera();
          return;
        }
        const card = modeOf(target) === 'idCard';
        let uris: string[] | null;
        try {
          uris = await scanWithCamera(card ? 2 : undefined);
        } catch (e) {
          // No Google Play services, too little memory, or offline at first use: our own
          // camera still works.
          logError('capture.scanner', e);
          ownCamera();
          return;
        }
        if (!uris) return;
        if (card && uris.length === 1) {
          // Only the front so far: open the scanner again for the back. Cancel = front only.
          showToast(t('scan.idCardBack'), 'info');
          try {
            uris.push(...((await scanWithCamera(1)) ?? []));
          } catch (e) {
            logError('capture.cardBack', e); // keep the front that is already scanned
          }
        }
        await addToDraft(uris, target, true);
      }),
    [addToDraft, appendToDraft, modeOf, navigation, run, t],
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
        let imported = 0;
        if (picked.pdfs.length > 0) {
          setBusyMessage(t('scan.working'));
          for (const pdf of picked.pdfs) {
            try {
              lastPdfId = await importPdf(pdf.uri, titleFromFileName(pdf.name), target.folderId ?? null);
              imported++;
            } catch (e) {
              // One unreadable file must not stop the others.
              logError('capture.importPdf', e);
              showToast(`${pdf.name}: ${userMessage(e)}`, 'error');
            }
          }
          if (imported > 0) {
            successFeedback();
            if (imported === picked.pdfs.length) showToast(t('scan.pdfImported', { count: imported }), 'success');
          }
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

  /** Scans one page again in its mode (for "retake"); null when cancelled. */
  const retakeOne = useCallback(
    async (mode: ScanMode = 'document'): Promise<DraftPage | null> => {
      // A holder object, because TypeScript does not track assignments made in closures.
      const box: { page: DraftPage | null } = { page: null };
      await run('capture.retake', async () => {
        const fromScanner = isScannerAvailable();
        const uris = fromScanner ? await scanWithCamera(1) : await takeOnePhoto().then((u) => (u ? [u] : null));
        if (!uris) return;
        setBusyMessage(t('scan.working'));
        const autoCrop = !fromScanner && useSettingsStore.getState().autoCrop;
        const [page] = await prepareModePages(uris.slice(0, 1), mode, isRtlLanguage(i18n.language), autoCrop);
        box.page = page ?? null;
      });
      return box.page;
    },
    [run, t],
  );

  return { busyMessage, scan, gallery, files, retakeOne };
}
