// scanner.ts - On-demand access to react-native-document-scanner-plugin (ML Kit document
// scanner). null in Expo Go and on the web, where its native code does not exist.
import { lazyOptional } from './loadOptional';

export type DocumentScannerModule = typeof import('react-native-document-scanner-plugin');

// require() (not import) so the package only initialises when it is first needed.
export const getDocumentScanner = lazyOptional<DocumentScannerModule>(
  'react-native-document-scanner-plugin',
  // Registered name from the package's NativeDocumentScanner spec.
  [{ turbo: 'DocumentScanner' }],
  () => require('react-native-document-scanner-plugin') as DocumentScannerModule,
);

export const isScannerAvailable = (): boolean => getDocumentScanner() !== null;
