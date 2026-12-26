// pdf.web.tsx - PdfViewer for the browser preview: the browser's own PDF viewer inside an
// <iframe>. Metro picks this file on web instead of pdf.tsx (react-native-pdf is
// native-only and cannot be bundled for the web).
import { createElement } from 'react';
import { View } from 'react-native';
import type { PdfViewerProps } from './pdf';
import { makeStyles } from '../theme';

export type { PdfViewerProps } from './pdf';

export function PdfViewer({ uri, style, page, onError }: PdfViewerProps) {
  const styles = useStyles();
  return (
    <View style={[styles.root, style]}>
      {/* react-native-web renders plain DOM elements made with createElement. */}
      {createElement('iframe', {
        src: page ? `${uri}#page=${page}&toolbar=0` : uri,
        title: 'PDF',
        style: { border: 'none', width: '100%', height: '100%' },
        onError: (e: unknown) => onError?.(e),
      })}
    </View>
  );
}

const useStyles = makeStyles(() => ({
  root: { flex: 1 },
}));
