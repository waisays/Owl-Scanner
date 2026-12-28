// pdfRender.ts - Turns pages of an imported PDF into pictures, on the phone and offline.
// pdf.js (bundled in assets/pdf-engine.html) runs in a hidden WebView; <PdfRenderHost /> in
// App owns that WebView, this module talks to it. One PDF is open at a time.
//   const pages = await openPdfPages(uri);  pages.count
//   const picture = await pages.draw(0, 2200);  // JPEG file, long edge in px
//   pages.close();                              // also deletes the pictures
import { Directory, File } from 'expo-file-system';
import { AppError } from '../utils/errors';
import { createId } from '../utils/ids';
import { ensureDir, tempDir } from '../utils/paths';
import { isWeb } from '../utils/runtime';

type Command =
  | { op: 'begin' }
  | { op: 'chunk'; data: string }
  | { op: 'open' }
  | { op: 'page'; index: number; maxEdge: number }
  | { op: 'close' };
export type PdfEngineJob = Command & { id: number };

type Answer = { pages?: number; image?: string; width?: number; height?: number; pageWidth?: number; pageHeight?: number };
export type PdfEngineMessage = {
  ready?: boolean;
  fatal?: string;
  id?: number;
  result?: Answer;
  error?: string;
  /** The PDF asks for a password. */
  locked?: boolean;
};

/** A drawn page: the picture and the page's own size in PDF points, as displayed. */
export type PdfPicture = { uri: string; width: number; height: number; pageWidth: number; pageHeight: number };

export type PdfPages = {
  count: number;
  draw: (index: number, maxEdge: number) => Promise<PdfPicture>;
  close: () => void;
};

const TIMEOUT_MS = 90000;
/** Large files go over in pieces; a multiple of 4 keeps every base64 piece valid. */
export const CHUNK = 512 * 1024;

/** react-native-webview has no browser version. */
export const isPdfRenderAvailable = (): boolean => !isWeb;

type Engine = { send: (job: PdfEngineJob) => void; restart: () => void };
let engine: Engine | null = null;
let wanted = false;
const wantedListeners = new Set<() => void>();
const waiting = new Set<{ resolve: (e: Engine) => void; reject: (e: unknown) => void }>();
const pending = new Map<number, { resolve: (a: Answer) => void; reject: (e: unknown) => void }>();
let nextId = 1;

/** The WebView is only created once a PDF has to be drawn (saves memory). */
export const isPdfEngineWanted = (): boolean => wanted;
export function onPdfEngineWanted(listener: () => void): () => void {
  wantedListeners.add(listener);
  return () => wantedListeners.delete(listener);
}

/** Called by the host when the page is ready, or with null when it is gone. */
export function attachPdfEngine(next: Engine | null): void {
  engine = next;
  if (next) {
    waiting.forEach((w) => w.resolve(next));
    waiting.clear();
  } else {
    failAll(new Error('PDF engine stopped'));
  }
}

/** Ends every open request, e.g. when the WebView crashed or cannot run the engine. */
export function failAll(reason: Error): void {
  const error = new AppError('errors.pdfRender', reason);
  waiting.forEach((w) => w.reject(error));
  waiting.clear();
  pending.forEach((p) => p.reject(error));
  pending.clear();
}

/** Called by the host with each answer of the page. */
export function settlePdfJob(message: PdfEngineMessage): void {
  const job = message.id === undefined ? undefined : pending.get(message.id);
  if (!job || message.id === undefined) return;
  pending.delete(message.id);
  if (message.error !== undefined) {
    job.reject(new AppError(message.locked ? 'errors.pdfLocked' : 'errors.pdfRender', new Error(message.error)));
  } else {
    job.resolve(message.result ?? {});
  }
}

/** Rejects after TIMEOUT_MS and restarts the page, which may be stuck on a broken file. */
function limited<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const stuck = engine;
      reject(new AppError('errors.pdfRender', new Error('timeout')));
      attachPdfEngine(null);
      stuck?.restart();
    }, TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

function getEngine(): Promise<Engine> {
  if (engine) return Promise.resolve(engine);
  const ready = new Promise<Engine>((resolve, reject) => waiting.add({ resolve, reject }));
  wanted = true;
  wantedListeners.forEach((l) => l());
  return ready;
}

async function ask(command: Command): Promise<Answer> {
  const target = await getEngine();
  const id = nextId++;
  return new Promise<Answer>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    target.send({ ...command, id });
  });
}

// Requests run one after another, so two screens can never mix their files.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

let openToken: string | null = null;

/** Opens a PDF for drawing. Password-protected and damaged files are refused with a clear error. */
export function openPdfPages(uri: string): Promise<PdfPages> {
  if (!isPdfRenderAvailable()) return Promise.reject(new AppError('errors.fullAppOnly'));
  return inOrder(async () => {
    let base64: string;
    try {
      base64 = await new File(uri).base64();
    } catch (e) {
      throw new AppError('errors.storage', e);
    }
    const token = createId();
    const folder = new Directory(tempDir(), 'render', token);
    openToken = null;
    const answer = await limited(
      (async () => {
        const target = await getEngine();
        target.send({ op: 'begin', id: 0 });
        for (let i = 0; i < base64.length; i += CHUNK) target.send({ op: 'chunk', id: 0, data: base64.slice(i, i + CHUNK) });
        return ask({ op: 'open' });
      })(),
    );
    if (!answer.pages) throw new AppError('errors.pdfRender');
    openToken = token;

    const draw = (index: number, maxEdge: number) =>
      inOrder(async (): Promise<PdfPicture> => {
        if (openToken !== token) throw new AppError('errors.pdfRender', new Error('PDF was closed'));
        const { image, width, height, pageWidth, pageHeight } = await limited(ask({ op: 'page', index, maxEdge }));
        if (!image || !width || !height || !pageWidth || !pageHeight) throw new AppError('errors.pdfRender');
        // Closed while drawing: do not leave a picture behind.
        if (openToken !== token) throw new AppError('errors.pdfRender', new Error('PDF was closed'));
        try {
          const file = new File(ensureDir(folder), `${index}-${maxEdge}.jpg`);
          if (file.exists) file.delete();
          file.create();
          file.writeSync(image, { encoding: 'base64' });
          return { uri: file.uri, width, height, pageWidth, pageHeight };
        } catch (e) {
          throw new AppError('errors.storage', e);
        }
      });

    const close = () => {
      if (openToken === token) {
        openToken = null;
        engine?.send({ op: 'close', id: 0 });
      }
      try {
        if (folder.exists) folder.delete();
      } catch {
        // Lives in the scratch folder, which "Clear temporary files" empties.
      }
    };
    return { count: answer.pages, draw, close };
  });
}
