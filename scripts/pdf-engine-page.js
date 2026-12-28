// pdf-engine-page.js - The code that runs inside the hidden PDF page (assets/pdf-engine.html,
// built by scripts/build-pdf-engine.mjs). It draws PDF pages to JPEG pictures with pdf.js.
//   app -> page: window.owlPdf({ id, op, ... })     op: begin | chunk | open | page | close
//   page -> app: { ready } | { id, result } | { id, error, locked? } | { fatal }
// Plain old-style JavaScript, because it is not compiled.
(function () {
  var parts = [];
  var pdf = null;
  // The app's WebView, or a list for the browser test.
  function post(message) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
    else (window.owlOut = window.owlOut || []).push(message);
  }
  function fromBase64(text) {
    var raw = atob(text);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  function joined() {
    var total = parts.reduce(function (sum, p) { return sum + p.length; }, 0);
    var all = new Uint8Array(total);
    var at = 0;
    parts.forEach(function (p) { all.set(p, at); at += p.length; });
    parts = [];
    return all;
  }
  async function close() {
    var old = pdf;
    pdf = null;
    parts = [];
    if (old) await old.loadingTask.destroy();
  }
  async function open() {
    var bytes = joined();
    await close();
    pdf = await window.pdfjsLib.getDocument({
      data: bytes,
      isEvalSupported: false,
      enableXfa: false,
      // Only asked for when a file uses Asian fonts without its own character table.
      cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + window.pdfjsLib.version + '/cmaps/',
      cMapPacked: true,
      // A page with a broken part must fail instead of being drawn incompletely.
      stopAtErrors: true,
    }).promise;
    return { pages: pdf.numPages };
  }
  async function draw(index, maxEdge) {
    var page = await pdf.getPage(index + 1);
    var natural = page.getViewport({ scale: 1 });
    var scale = maxEdge / Math.max(natural.width, natural.height);
    var view = page.getViewport({ scale: scale });
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(view.width));
    canvas.height = Math.max(1, Math.round(view.height));
    var context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: context, viewport: view, background: 'white' }).promise;
    var data = canvas.toDataURL('image/jpeg', 0.92);
    page.cleanup();
    var result = {
      image: data.slice(data.indexOf(',') + 1),
      width: canvas.width,
      height: canvas.height,
      pageWidth: natural.width,
      pageHeight: natural.height,
    };
    canvas.width = canvas.height = 0; // frees the memory at once on phones
    if (!/^data:image\/jpeg/.test(data)) throw new Error('no picture');
    return result;
  }
  window.owlPdf = async function (job) {
    try {
      if (job.op === 'begin') { parts = []; return; }
      if (job.op === 'chunk') { parts.push(fromBase64(job.data)); return; }
      var result = job.op === 'open' ? await open() : job.op === 'page' ? await draw(job.index, job.maxEdge) : await close();
      post({ id: job.id, result: result || {} });
    } catch (e) {
      post({ id: job.id, error: String((e && e.message) || e), locked: !!e && e.name === 'PasswordException' });
    }
  };
  window.addEventListener('load', function () {
    if (window.pdfjsLib && window.pdfjsWorker) post({ ready: true });
    else post({ fatal: 'engine not supported by this WebView' });
  });
})();
