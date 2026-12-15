// tesseract.ts - Second OCR engine: tesseract.js (open source, Apache-2.0) running inside a
// hidden WebView. It works in Expo Go and reads every app language, including Urdu,
// Arabic and Hindi, which ML Kit's on-device Latin model cannot. The recognition itself
// runs on the phone; the engine script and each language's data (a few MB) are downloaded
// once from the jsDelivr CDN and then cached by the WebView, so the first use needs internet.
// The WebView lives in <TesseractHost /> (mounted in App); this module queues jobs for it.
import { File } from 'expo-file-system';
import { AppError } from '../utils/errors';
import { isWeb } from '../utils/runtime';
import type { OcrLanguageCode } from './languageDefaults';

/** Tesseract traineddata name per reading language (each downloaded on first use). */
export const TESSERACT_LANG = {
  en: 'eng',
  de: 'deu',
  ur: 'urd',
  ar: 'ara',
  hi: 'hin',
  tr: 'tur',
  ro: 'ron',
  id: 'ind',
  es: 'spa',
  fr: 'fra',
  pt: 'por',
  ru: 'rus',
  zh: 'chi_sim',
} as const satisfies Record<OcrLanguageCode, string>;

export type OcrLanguage = keyof typeof TESSERACT_LANG;

export type TesseractJob = { id: number; image: string; langs: string };

type Pending = { resolve: (text: string) => void; reject: (e: unknown) => void; timer: ReturnType<typeof setTimeout> };

// The first job downloads the engine and language data, so allow plenty of time.
const JOB_TIMEOUT_MS = 180000;

let nextId = 1;
const pending = new Map<number, Pending>();
const queued: TesseractJob[] = [];
let sender: ((job: TesseractJob) => void) | null = null;
const activationListeners = new Set<() => void>();
let wanted = false;

/** The WebView host is only mounted once something asked for OCR (saves memory). */
export const isTesseractWanted = (): boolean => wanted;

export function onTesseractWanted(listener: () => void): () => void {
  activationListeners.add(listener);
  return () => activationListeners.delete(listener);
}

/** Called by TesseractHost when its WebView is ready (or gone: null). */
export function attachTesseractSender(send: ((job: TesseractJob) => void) | null): void {
  sender = send;
  if (send) while (queued.length > 0) send(queued.shift() as TesseractJob);
}

/** Called by TesseractHost with each answer from the WebView. */
export function settleTesseractJob(id: number, text: string | null, error: string | null): void {
  const job = pending.get(id);
  if (!job) return;
  clearTimeout(job.timer);
  pending.delete(id);
  if (error !== null) job.reject(new AppError('errors.ocr', new Error(error)));
  else job.resolve(text ?? '');
}

/** react-native-webview has no browser version, so this engine is phone-only. */
export const isTesseractAvailable = (): boolean => !isWeb;

/** Reads the text of one image file in the given languages (e.g. ['de', 'en']). */
export async function recognizeWithTesseract(imageUri: string, languages: OcrLanguage[]): Promise<string> {
  if (!isTesseractAvailable()) throw new AppError('errors.fullAppOnly');
  let image: string;
  try {
    image = `data:image/jpeg;base64,${await new File(imageUri).base64()}`;
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
  const langs = [...new Set(languages)].map((l) => TESSERACT_LANG[l]).join('+') || 'eng';
  const id = nextId++;
  const job: TesseractJob = { id, image, langs };
  const result = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => settleTesseractJob(id, null, 'timeout'), JOB_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
  });
  if (!wanted) {
    wanted = true;
    activationListeners.forEach((l) => l());
  }
  if (sender) sender(job);
  else queued.push(job);
  return result;
}
