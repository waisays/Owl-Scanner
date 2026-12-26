// pdf.tsx - PdfViewer for phones: react-native-pdf (scrollable pages, pinch zoom), loaded
// on demand. In Expo Go, where react-native-pdf's native view is missing, a friendly
// "needs the full app" card is shown together with an "open in another app" fallback
// (system share sheet, so any installed PDF viewer can show it). The browser preview uses pdf.web.tsx,
// because react-native-pdf cannot even be bundled for the web.
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button';
import { FullAppCard } from '../components/FullAppCard';
import { MIME, shareFile } from '../services/share';
import { showToast } from '../store/toastStore';
import { spacing } from '../theme';
import { logError, userMessage } from '../utils/errors';
import { lazyOptional } from './loadOptional';

export type PdfViewerProps = {
  /** file:// (phone) or http(s)/blob (web) URI of the PDF. */
  uri: string;
  style?: StyleProp<ViewStyle>;
  /** Show only this page (1-based), without scrolling. */
  page?: number;
  /** Called when the file cannot be opened or rendered. */
  onError?: (error: unknown) => void;
};

type PdfModule = typeof import('react-native-pdf');

const getPdf = lazyOptional<PdfModule['default']>(
  'react-native-pdf',
  // The native PDF view plus react-native-blob-util, which react-native-pdf imports.
  [{ view: 'RNPDFPdfView' }, { turbo: 'ReactNativeBlobUtil' }],
  () => (require('react-native-pdf') as PdfModule).default,
);

/** Expo Go fallback: explain, then let another installed app show the PDF. */
function ExternalPdfFallback({ uri }: { uri: string }) {
  const { t } = useTranslation();
  const open = async () => {
    try {
      await shareFile(uri, MIME.pdf);
    } catch (e) {
      logError('pdf.openExternally', e);
      showToast(userMessage(e), 'error');
    }
  };
  return (
    <View style={{ gap: spacing.md, padding: spacing.md }}>
      <FullAppCard compact />
      <Button title={t('document.openExternally')} icon="share" variant="secondary" onPress={() => void open()} />
    </View>
  );
}

export function PdfViewer({ uri, style, page, onError }: PdfViewerProps) {
  const Pdf = getPdf();
  // A page preview without the native viewer stays blank paper; the caller still works.
  if (!Pdf) return page ? null : <ExternalPdfFallback uri={uri} />;
  if (page) return <Pdf source={{ uri, cache: false }} style={style} page={page} singlePage scrollEnabled={false} onError={(e) => onError?.(e)} />;
  return <Pdf source={{ uri, cache: false }} style={style} onError={(e) => onError?.(e)} />;
}
