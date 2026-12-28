// autoCrop.ts - Finds the page in a photo and straightens it, for pages that did NOT come
// from the ML Kit scanner (our own camera, gallery and file imports). Flow per photo:
//   1. readSmallRgba (Skia) -> detectPageAsync (pageDetect.ts) -> corners in photo pixels
//   2. corners found: perspective crop with straightenImage, result moved into the draft
//      folder; the original photo is kept next to it so the corners can be changed later
//   3. nothing found or any error: the whole photo is used (never blocks a capture)
// applyDraftCrop re-crops a draft page with corners the user placed (manual fallback).
import { File } from 'expo-file-system';
import type { Quad, WorkingImage } from '../types/editor';
import type { DraftCrop, DraftPage } from '../types/models';
import { logError } from '../utils/errors';
import { createId } from '../utils/ids';
import { draftDir, ensureDir } from '../utils/paths';
import { readSmallRgba, straightenImage } from './imageEditor';
import { isFullQuad, isValidQuad } from './imageFilters';
import { DETECT_MAX_EDGE, detectPageAsync, LOW_CONFIDENCE, scaleQuad, type PageDetection } from './pageDetect';
import { normalizeImages } from './storage';

/** Runs page detection on an image file; corners come back in the image's own pixels. */
export async function detectPageInImage(image: WorkingImage): Promise<PageDetection> {
  const small = await readSmallRgba(image.uri, DETECT_MAX_EDGE);
  const result = await detectPageAsync(small);
  // Map from the small copy to the size the caller works with (the real photo size).
  return { ...result, quad: scaleQuad(result.quad, small.width, small.height, image.width, image.height) };
}

/** Moves an editor result into the draft folder (the editor folder is cleared often). */
export function takeIntoDraft(uri: string): string {
  const dest = new File(ensureDir(draftDir()), `${createId()}.jpg`);
  new File(uri).moveSync(dest);
  return dest.uri;
}

/** The photo a draft page started from (the page itself when it was never cropped). */
export function originalOf(page: DraftPage): DraftCrop['original'] {
  return page.crop?.original ?? { uri: page.uri, width: page.width, height: page.height };
}

/**
 * Crops a draft page from its original photo with `quad` (null or the full frame = whole
 * photo). Returns the new page; the caller swaps it in with scanDraftStore.update, which
 * deletes the previous cropped file but keeps the original.
 */
export async function applyDraftCrop(
  page: DraftPage,
  quad: Quad | null,
  source: DraftCrop['source'],
  confidence = 0,
): Promise<DraftPage> {
  const original = originalOf(page);
  const whole = quad === null || isFullQuad(quad, original.width, original.height);
  if (whole) {
    return { ...page, uri: original.uri, width: original.width, height: original.height, crop: { original, quad: null, source, confidence } };
  }
  if (!isValidQuad(quad)) throw new Error('applyDraftCrop: corners do not form a page');
  const result = await straightenImage(original, quad);
  const uri = takeIntoDraft(result.uri);
  return { ...page, uri, width: result.width, height: result.height, crop: { original, quad, source, confidence } };
}

/**
 * Finds and crops the page in a freshly imported draft page. Never throws: on any problem
 * the page comes back uncropped (marked 'none') so the capture is never lost.
 */
export async function autoCropDraftPage(page: DraftPage): Promise<DraftPage> {
  const original = originalOf(page);
  const uncropped: DraftPage = { ...page, crop: { original, quad: null, source: 'none', confidence: 0 } };
  try {
    const found = await detectPageInImage(original);
    if (!found.found) return uncropped;
    return await applyDraftCrop(page, found.quad, 'auto', found.confidence);
  } catch (e) {
    logError('autoCrop', e);
    return uncropped;
  }
}

/**
 * Normalizes picked / photographed images into draft pages and, when `autoCrop` is on,
 * straightens each one. `onProgress` reports pages done (normalizing and cropping share
 * one count so the progress text keeps moving).
 */
export async function prepareDraftPages(
  uris: string[],
  autoCrop: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<DraftPage[]> {
  if (!autoCrop) return normalizeImages(uris, onProgress);
  const total = uris.length * 2;
  const pages = await normalizeImages(uris, (done) => onProgress?.(done, total));
  const out: DraftPage[] = [];
  for (const page of pages) {
    out.push(await autoCropDraftPage(page));
    onProgress?.(uris.length + out.length, total);
  }
  return out;
}

export type CropBadge = 'found' | 'check' | 'none' | 'manual';

/** What the review screen says about a page's framing; null = nothing to say (ML Kit scan). */
export function cropBadge(page: DraftPage): CropBadge | null {
  const crop = page.crop;
  if (!crop || crop.source === 'scanner') return null;
  if (crop.source === 'manual') return 'manual';
  if (crop.source === 'none') return 'none';
  return crop.confidence >= LOW_CONFIDENCE ? 'found' : 'check';
}
