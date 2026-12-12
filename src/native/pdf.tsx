// pdf.tsx - PdfViewer for phones: react-native-pdf (scrollable pages, pinch zoom), loaded
// on demand. In Expo Go, where react-native-pdf's native view is missing, a friendly
// "needs the full app" card is shown instead. The browser preview uses pdf.web.tsx,
// because react-native-pdf cannot even be bundled for the web.
import type { StyleProp, ViewStyle } from 'react-native';
import { FullAppCard } from '../components/FullAppCard';
import { lazyOptional } from './loadOptional';

export type PdfViewerProps = {
  /** file:// (phone) or http(s)/blob (web) URI of the PDF. */
  uri: string;
  style?: StyleProp<ViewStyle>;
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

export function PdfViewer({ uri, style, onError }: PdfViewerProps) {
  const Pdf = getPdf();
  if (!Pdf) return <FullAppCard />;
  return <Pdf source={{ uri, cache: false }} style={style} onError={(e) => onError?.(e)} />;
}
