// PdfRenderHost.tsx - Invisible WebView that draws PDF pages for src/services/pdfRender.
// Mounted once in App; it only creates the WebView after the first request. The page
// (assets/pdf-engine.html) is part of the app, so this works offline and nothing is uploaded.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  attachPdfEngine,
  failAll,
  isPdfEngineWanted,
  isPdfRenderAvailable,
  onPdfEngineWanted,
  settlePdfJob,
  type PdfEngineMessage,
} from '../services/pdfRender';
import { makeStyles } from '../theme';
import { logError } from '../utils/errors';

// See TesseractHost: the package's class type needs an explicit object type.
const OwlWebView = WebView<object>;
type OwlWebViewRef = WebView<object>;

async function loadPage(): Promise<string> {
  const asset = Asset.fromModule(require('../../assets/pdf-engine.html') as number);
  await asset.downloadAsync(); // copies it out of the app package, no internet needed
  if (!asset.localUri) throw new Error('pdf engine missing');
  return new File(asset.localUri).text();
}

export function PdfRenderHost() {
  const styles = useStyles();
  const [html, setHtml] = useState<string | null>(null);
  /** A new key replaces a crashed or stuck WebView. */
  const [run, setRun] = useState(0);
  const webview = useRef<OwlWebViewRef>(null);

  useEffect(() => {
    if (!isPdfRenderAvailable()) return;
    let active = true;
    const start = () => {
      loadPage()
        .then((page) => {
          if (active) setHtml(page);
        })
        .catch((e: unknown) => {
          logError('pdfEngine.load', e);
          failAll(e instanceof Error ? e : new Error(String(e)));
        });
    };
    if (isPdfEngineWanted()) start();
    const stop = onPdfEngineWanted(start);
    return () => {
      active = false;
      stop();
      attachPdfEngine(null);
    };
  }, []);

  if (html === null) return null;

  const restart = () => {
    attachPdfEngine(null);
    setRun((n) => n + 1);
  };

  /** The next request loads the page again instead of waiting for one that never gets ready. */
  const stopWith = (reason: string) => {
    failAll(new Error(reason));
    setHtml(null);
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let message: PdfEngineMessage;
    try {
      message = JSON.parse(event.nativeEvent.data) as PdfEngineMessage;
    } catch {
      return;
    }
    if (message.ready) {
      attachPdfEngine({
        send: (job) => webview.current?.injectJavaScript(`window.owlPdf(${JSON.stringify(job)}); true;`),
        restart,
      });
    } else if (message.fatal) {
      stopWith(message.fatal);
    } else {
      settlePdfJob(message);
    }
  };

  return (
    <View style={styles.hidden} pointerEvents="none">
      <OwlWebView
        key={run}
        ref={webview}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://owl-scanner.local/' }}
        javaScriptEnabled
        onMessage={onMessage}
        onError={() => stopWith('page did not load')}
        // The system ends the page when memory runs out: report it and start fresh.
        onRenderProcessGone={restart}
        onContentProcessDidTerminate={restart}
      />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  // Kept 1x1 and transparent: some Android versions pause fully hidden WebViews.
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, start: 0, top: 0 },
}));
