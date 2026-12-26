// scanModes.ts - Turns captured photos into finished pages for the special capture modes:
//   idCard  front and back (photo 1 + 2, 3 + 4 ...) at real size on one A4 sheet
//   book    a photo of an open book becomes two pages, cut at the fold
// Layout and fold search are pure functions (tested); drawing uses imageEditor (Skia).
// applyScanMode never loses a capture: on any problem the photos stay as normal pages.
import type { DraftPage, ScanMode } from '../types/models';
import type { Quad } from '../types/editor';
import { logError } from '../utils/errors';
import { originalOf, prepareDraftPages, takeIntoDraft } from './autoCrop';
import { drawOnSheet, readSmallRgba, straightenImage } from './imageEditor';
import { discardDraftFiles } from './storage';
import { createId } from '../utils/ids';

type Size = { width: number; height: number };
export type Box = Size & { x: number; y: number };

/** A4 at 10 pixels per millimetre (254 dpi), so millimetres convert without rounding. */
const PX_PER_MM = 10;
export const SHEET: Size = { width: 210 * PX_PER_MM, height: 297 * PX_PER_MM };
/** Bank / ID card (ISO ID-1) and passport page (ID-3), in mm. */
const CARD_MM: Size = { width: 85.6, height: 54 };
const PASSPORT_MM: Size = { width: 125, height: 88 };

/**
 * Where each photo goes on the sheet: stacked, every one centred in its own band and
 * scaled to the document's real size. Squarer shapes (below 1.5 : 1) are passport pages.
 */
export function idCardLayout(photos: Size[]): Box[] {
  const band = SHEET.height / Math.max(2, photos.length);
  return photos.map((photo, i) => {
    const upright = photo.height > photo.width;
    const long = Math.max(photo.width, photo.height);
    const short = Math.max(1, Math.min(photo.width, photo.height));
    const real = long / short < 1.5 ? PASSPORT_MM : CARD_MM;
    const maxWidth = (upright ? real.height : real.width) * PX_PER_MM;
    const maxHeight = (upright ? real.width : real.height) * PX_PER_MM;
    const scale = Math.min(maxWidth / photo.width, maxHeight / photo.height);
    const width = Math.round(photo.width * scale);
    const height = Math.round(photo.height * scale);
    return { x: Math.round((SHEET.width - width) / 2), y: Math.round(band * i + (band - height) / 2), width, height };
  });
}

/** Two facing pages are clearly wider than high; anything else is a single page. */
export const isSpread = ({ width, height }: Size): boolean => width > height * 1.1;

/**
 * Position of the fold as a share of the width (0..1). The fold is a dark vertical band,
 * so this looks for the darkest smoothed column between 40 % and 60 %; without a clear
 * band the middle is used. `data` is RGBA.
 */
export function findFold(data: Uint8Array, width: number, height: number): number {
  const from = Math.floor(width * 0.4);
  const to = Math.ceil(width * 0.6);
  // Skip the top and bottom edge, where the table can be visible.
  const top = Math.floor(height * 0.1);
  const bottom = Math.ceil(height * 0.9);
  const columns: number[] = [];
  for (let x = from; x < to; x++) {
    let sum = 0;
    for (let y = top; y < bottom; y++) {
      const i = (y * width + x) * 4;
      sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    }
    columns.push(sum / Math.max(1, bottom - top));
  }
  if (columns.length < 5) return 0.5;
  const smooth = columns.map((_, i) => {
    const near = columns.slice(Math.max(0, i - 2), i + 3);
    return near.reduce((a, b) => a + b, 0) / near.length;
  });
  const darkest = Math.min(...smooth);
  const average = smooth.reduce((a, b) => a + b, 0) / smooth.length;
  if (average - darkest < 8) return 0.5; // too even: no visible fold
  return (from + smooth.indexOf(darkest) + 0.5) / width;
}

const rect = (x0: number, x1: number, height: number): Quad => [
  { x: x0, y: 0 },
  { x: x1, y: 0 },
  { x: x1, y: height },
  { x: x0, y: height },
];

/** Draws two photos (or a single one) on an A4 sheet and frees the photo files. */
async function toCardSheet(photos: DraftPage[]): Promise<DraftPage> {
  const boxes = idCardLayout(photos);
  const sheet = await drawOnSheet(photos.map((p, i) => ({ uri: p.uri, box: boxes[i] })), SHEET);
  const page: DraftPage = { id: createId(), uri: takeIntoDraft(sheet.uri), width: sheet.width, height: sheet.height, mode: 'idCard' };
  discardDraftFiles(photos);
  return page;
}

/** Cuts a spread at its fold. `rtl` books (Urdu, Arabic) start with the right-hand page. */
async function toBookPages(page: DraftPage, rtl: boolean): Promise<DraftPage[]> {
  // Automatic cropping may have caught only one of the two pages: then use the whole photo.
  const source = isSpread(page) ? { uri: page.uri, width: page.width, height: page.height } : originalOf(page);
  if (!isSpread(source)) return [page];
  const small = await readSmallRgba(source.uri, 600);
  const fold = Math.round(findFold(small.data, small.width, small.height) * source.width);
  const halves: DraftPage[] = [];
  for (const quad of [rect(0, fold, source.height), rect(fold, source.width, source.height)]) {
    const cut = await straightenImage(source, quad);
    halves.push({ id: createId(), uri: takeIntoDraft(cut.uri), width: cut.width, height: cut.height, mode: 'book' });
  }
  discardDraftFiles([page]);
  return rtl ? halves.reverse() : halves;
}

/** Applies the capture mode to prepared draft pages. Failed groups stay normal pages. */
export async function applyScanMode(pages: DraftPage[], mode: ScanMode, rtl: boolean): Promise<DraftPage[]> {
  if (mode === 'document') return pages;
  const out: DraftPage[] = [];
  const step = mode === 'idCard' ? 2 : 1;
  for (let i = 0; i < pages.length; i += step) {
    const group = pages.slice(i, i + step);
    try {
      out.push(...(mode === 'idCard' ? [await toCardSheet(group)] : await toBookPages(group[0], rtl)));
    } catch (e) {
      logError(`scanMode.${mode}`, e);
      out.push(...group);
    }
  }
  return out;
}

/** Raw photos -> draft pages in the chosen mode (used by the capture flow and the camera). */
export async function prepareModePages(
  uris: string[],
  mode: ScanMode,
  rtl: boolean,
  autoCrop: boolean,
  onProgress?: (done: number, total: number) => void,
): Promise<DraftPage[]> {
  return applyScanMode(await prepareDraftPages(uris, autoCrop, onProgress), mode, rtl);
}
