// TesseractHost.tsx - Invisible WebView that runs tesseract.js for src/services/tesseract.
// Mounted once in App; it only creates the WebView after the first OCR request.
// Messages: app -> page via injectJavaScript(owlRecognize(job)); page -> app via
// ReactNativeWebView.postMessage({ id, text } | { id, error }).
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  attachTesseractSender,
  isTesseractAvailable,
  isTesseractWanted,
  onTesseractWanted,
  settleTesseractJob,
  type TesseractJob,
} from '../services/tesseract';
import { makeStyles } from '../theme';

// react-native-webview declares `class WebView<P = undefined>` with props `WebViewProps & P`;
// `& undefined` collapses to never under current TypeScript, so bind P to `object`.
const OwlWebView = WebView<object>;
type OwlWebViewRef = WebView<object>;

// tesseract.js v5 from jsDelivr. One worker is created per language set and reused.
const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8">
<script src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"></script>
</head><body><script>
var workers = {};
function post(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
async function workerFor(langs) {
  if (!workers[langs]) workers[langs] = Tesseract.createWorker(langs.split('+'));
  return workers[langs];
}
window.owlRecognize = async function (job) {
  try {
    if (typeof Tesseract === 'undefined') { post({ missing: true }); throw new Error('engine not loaded (offline?)'); }
    var worker = await workerFor(job.langs);
    var out = await worker.recognize(job.image);
    post({ id: job.id, text: out.data.text || '' });
  } catch (e) {
    delete workers[job.langs];
    post({ id: job.id, error: String(e && e.message ? e.message : e) });
  }
};
post({ ready: true });
</script></body></html>`;

type Message = { ready?: boolean; missing?: boolean; id?: number; text?: string; error?: string };

export function TesseractHost() {
  const styles = useStyles();
  const [active, setActive] = useState(isTesseractWanted());
  const webview = useRef<OwlWebViewRef>(null);

  useEffect(() => onTesseractWanted(() => setActive(true)), []);
  useEffect(() => () => attachTesseractSender(null), []);

  if (!active || !isTesseractAvailable()) return null;

  const onMessage = (event: WebViewMessageEvent) => {
    let msg: Message;
    try {
      msg = JSON.parse(event.nativeEvent.data) as Message;
    } catch {
      return;
    }
    if (msg.ready) {
      attachTesseractSender((job: TesseractJob) => {
        webview.current?.injectJavaScript(`window.owlRecognize(${JSON.stringify(job)}); true;`);
      });
    } else if (msg.missing) {
      // The phone was offline when the page loaded: load it again for the next try.
      attachTesseractSender(null);
      webview.current?.reload();
    } else if (typeof msg.id === 'number') {
      settleTesseractJob(msg.id, msg.text ?? null, msg.error ?? null);
    }
  };

  return (
    <View style={styles.hidden} pointerEvents="none">
      <OwlWebView
        ref={webview}
        originWhitelist={['*']}
        source={{ html: PAGE, baseUrl: 'https://owl-scanner.local/' }}
        javaScriptEnabled
        domStorageEnabled
        onMessage={onMessage}
        onError={() => attachTesseractSender(null)}
      />
    </View>
  );
}

const useStyles = makeStyles(() => ({
  // Kept 1x1 and transparent: some Android versions pause fully hidden WebViews.
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, start: 0, top: 0 },
}));
