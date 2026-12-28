// pdfTools.ts - On-device PDF tools built on pdf-lib (the @cantoo fork adds encryption).
// Everything runs in JavaScript on the phone: free, offline, and also in Expo Go.
//   mergeDocuments   join several documents (scans and imported PDFs) into one PDF
//   protectDocument  lock a document's PDF with a password (AES-256)
//   extractPages     copy chosen pages ("1-3, 5") into a new PDF (split / extract)
//   addPageNumbers   stamp "n / N" at the bottom of every page
//   arrangePages     new PDF with pages reordered, turned and/or left out (pagePlan.ts)
//   stampText        a diagonal watermark or a header / footer line on every page
//   shrinkDocument   smaller PDF: scans are re-encoded at a lower resolution/quality,
//                    imported PDFs keep their text, only the photos inside are re-encoded
//   signDocument     a copy with a hand-drawn signature on one page (signature.ts)
//   shrinkToTarget   the sharpest PDF that stays under a size limit ("200 KB")
// Results are written to <cache>/owl-tmp/export/; callers share them or import them.
import { File } from 'expo-file-system';
import {
  degrees,
  LineCapStyle,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  rgb,
  StandardFonts,
  type PDFPage,
} from '@cantoo/pdf-lib';
import * as pagesRepo from '../db/pages';
import type { DocumentRecord } from '../types/models';
import { AppError } from '../utils/errors';
import { ensureDir } from '../utils/paths';
import { createId } from '../utils/ids';
import { buildPdfFromPages, exportDir, pdfForDocument, reencode, safeFileName } from './pdf';
import type { PlanItem } from './pagePlan';
import { displaySize, signaturePath, toPdfPoint, type PageBox, type Placement, type Signature } from './signature';
import { fitToSize, type SizeStep } from './targetSize';
import { renderTextPng } from './textImage';

export type Progress = (done: number, total: number) => void;

/** Loads a PDF for editing; password-protected files cannot be changed. */
async function loadEditable(uri: string): Promise<PDFDocument> {
  const bytes = await new File(uri).bytes();
  let pdf: PDFDocument;
  try {
    pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch (e) {
    throw new AppError('errors.pdfRead', e);
  }
  if (pdf.isEncrypted) throw new AppError('errors.pdfLocked');
  return pdf;
}

/** Writes PDF bytes to the export folder under a readable name; returns the file URI. */
function writeExport(title: string, bytes: Uint8Array, suffix = ''): string {
  try {
    const out = new File(ensureDir(exportDir()), safeFileName(`${title}${suffix}`, 'pdf'));
    if (out.exists) out.delete();
    out.create();
    out.writeSync(bytes);
    return out.uri;
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
}

/** File size in bytes (0 when unknown). */
export function fileSize(uri: string): number {
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

/** Joins the documents in the given order into one PDF. Returns its file URI. */
export async function mergeDocuments(docs: DocumentRecord[], title: string, onProgress?: Progress): Promise<string> {
  if (docs.length < 2) throw new AppError('errors.pdfExport');
  try {
    const merged = await PDFDocument.create();
    merged.setTitle(title);
    merged.setCreator('Owl Scanner');
    merged.setProducer('Owl Scanner');
    for (const [index, doc] of docs.entries()) {
      const source = await loadEditable(await pdfForDocument(doc));
      const pages = await merged.copyPages(source, source.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
      onProgress?.(index + 1, docs.length);
    }
    return writeExport(title, await merged.save());
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/** A copy of the document's PDF that opens only with `password`. Returns its file URI. */
export async function protectDocument(doc: DocumentRecord, password: string, onProgress?: Progress): Promise<string> {
  if (password.length === 0) throw new AppError('errors.pdfExport');
  try {
    const pdf = await loadEditable(await pdfForDocument(doc, { onProgress }));
    // Same password for opening and for owner rights: the user knows only one.
    pdf.encrypt({ userPassword: password, ownerPassword: password });
    return writeExport(doc.title, await pdf.save(), ' (locked)');
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

export type ShrinkLevel = 'balanced' | 'smallest';

/** Long image edge and JPEG quality per level (scans only). */
const SHRINK: Record<ShrinkLevel, { maxEdge: number; quality: number }> = {
  balanced: { maxEdge: 1600, quality: 0.6 },
  smallest: { maxEdge: 1100, quality: 0.42 },
};

/** Pixel size and colour channels from a JPEG's frame header. */
export function readJpegHeader(bytes: Uint8Array): { width: number; height: number; channels: number } {
  let i = 2; // after the start marker FF D8
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error('not a JPEG');
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    // C0..CF are frame headers, except C4 (Huffman), C8 (reserved) and CC (arithmetic).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8], channels: bytes[i + 9] };
    }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  throw new Error('no JPEG frame');
}

/**
 * Re-encodes the photos (plain RGB / grey JPEGs) inside a PDF; text, vector graphics and
 * special images (CMYK, masks with matte, other formats) stay untouched. A picture is only
 * replaced when it gets smaller, and a picture that cannot be read is left as it is.
 */
async function shrinkPicturesInPdf(pdf: PDFDocument, step: SizeStep, onProgress?: Progress): Promise<void> {
  const { context } = pdf;
  const name = (s: string) => PDFName.of(s);
  const pictures = context.enumerateIndirectObjects().filter(([, object]) => {
    if (!(object instanceof PDFRawStream)) return false;
    const { dict } = object;
    if (dict.lookup(name('Subtype')) !== name('Image') || dict.has(name('Decode')) || dict.has(name('ImageMask'))) return false;
    const filter = dict.lookup(name('Filter'));
    const jpeg = filter === name('DCTDecode') || (filter instanceof PDFArray && filter.size() === 1 && filter.lookup(0) === name('DCTDecode'));
    if (!jpeg) return false;
    let space = dict.lookup(name('ColorSpace'));
    if (space instanceof PDFArray && space.lookup(0) === name('ICCBased')) {
      const profile = space.lookup(1);
      const channels = profile instanceof PDFRawStream ? profile.dict.lookup(name('N')) : undefined;
      space = channels instanceof PDFNumber && channels.asNumber() !== 4 ? name('DeviceRGB') : undefined;
    }
    return space === name('DeviceRGB') || space === name('DeviceGray');
  });
  for (const [index, [ref, object]] of pictures.entries()) {
    const stream = object as PDFRawStream;
    const source = new File(ensureDir(exportDir()), `picture-${createId()}.jpg`);
    try {
      source.create();
      source.writeSync(stream.contents);
      const bytes = await reencode(source.uri, step.maxEdge, step.quality);
      if (bytes.length < stream.contents.length) {
        const { width, height, channels } = readJpegHeader(bytes);
        const dict = stream.dict.clone(context);
        dict.set(name('Width'), PDFNumber.of(width));
        dict.set(name('Height'), PDFNumber.of(height));
        dict.set(name('ColorSpace'), name(channels === 1 ? 'DeviceGray' : 'DeviceRGB'));
        dict.set(name('BitsPerComponent'), PDFNumber.of(8));
        dict.set(name('Filter'), name('DCTDecode'));
        dict.delete(name('DecodeParms'));
        dict.set(name('Length'), PDFNumber.of(bytes.length));
        context.assign(ref, PDFRawStream.of(dict, bytes));
      }
    } catch {
      // Unusual picture: keep the original.
    } finally {
      if (source.exists) source.delete();
    }
    onProgress?.(index + 1, pictures.length);
  }
}

/** Smaller copy of an imported PDF at one quality step. */
async function shrinkImportedPdf(doc: DocumentRecord, sourceUri: string, step: SizeStep, onProgress?: Progress): Promise<string> {
  const pdf = await loadEditable(sourceUri);
  await shrinkPicturesInPdf(pdf, step, onProgress);
  return writeExport(doc.title, await pdf.save({ useObjectStreams: true }), ' (small)');
}

export type ShrinkResult = { uri: string; before: number; after: number };

/** Smaller PDF of the document. `before` is the size of its normal PDF, for comparison. */
export async function shrinkDocument(doc: DocumentRecord, level: ShrinkLevel, onProgress?: Progress): Promise<ShrinkResult> {
  try {
    if (doc.kind === 'pdf') {
      if (!doc.sourceUri) throw new AppError('errors.notFound');
      const uri = await shrinkImportedPdf(doc, doc.sourceUri, SHRINK[level], onProgress);
      return { uri, before: fileSize(doc.sourceUri), after: fileSize(uri) };
    }
    const pages = await pagesRepo.listPages(doc.id);
    const before = fileSize(await buildPdfFromPages(doc.title, pages));
    const small = await buildPdfFromPages(`${doc.title} (small)`, pages, { ...SHRINK[level], onProgress });
    return { uri: small, before, after: fileSize(small) };
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

export type TargetResult = ShrinkResult & { fits: boolean };

/**
 * A PDF of the document that is not larger than `limit` bytes, as sharp as possible.
 * `fits: false` = even the smallest readable version is larger (its file is returned).
 * In imported PDFs only the photos get smaller, so a PDF of pure text may not reach it.
 */
export async function shrinkToTarget(doc: DocumentRecord, limit: number, onProgress?: Progress): Promise<TargetResult> {
  try {
    if (doc.kind === 'pdf') {
      if (!doc.sourceUri) throw new AppError('errors.notFound');
      const before = fileSize(doc.sourceUri);
      if (before > 0 && before <= limit) return { uri: doc.sourceUri, before, after: before, fits: true };
      const source = doc.sourceUri;
      const best = await fitToSize(limit, async (step) => {
        const uri = await shrinkImportedPdf(doc, source, step, onProgress);
        const size = fileSize(uri);
        if (size === 0) throw new AppError('errors.storage');
        return { size, output: uri };
      });
      return { uri: best.output, before, after: best.size, fits: best.fits };
    }
    const pages = await pagesRepo.listPages(doc.id);
    const original = await buildPdfFromPages(doc.title, pages);
    const before = fileSize(original);
    if (before > 0 && before <= limit) return { uri: original, before, after: before, fits: true };
    const best = await fitToSize(limit, async (step) => {
      const uri = await buildPdfFromPages(`${doc.title} (small)`, pages, { ...step, onProgress });
      const size = fileSize(uri);
      // An unknown size must never be reported as "fits".
      if (size === 0) throw new AppError('errors.storage');
      return { size, output: uri };
    });
    return { uri: best.output, before, after: best.size, fits: best.fits };
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/**
 * Parses a page selection like "1-3, 5, 8-" into zero-based page indices (in the typed
 * order, duplicates removed). Returns null when the text is not valid for `pageCount`.
 * "8-" means "page 8 to the end"; "-3" means "pages 1 to 3".
 */
export function parsePageRanges(input: string, pageCount: number): number[] | null {
  const parts = input
    .replace(/\s*[-–]\s*/g, '-') // "3 - 4" -> "3-4" before splitting on spaces
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (parts.length === 0 || pageCount < 1) return null;
  const out: number[] = [];
  for (const part of parts) {
    const m = /^(\d*)-(\d*)$/.exec(part);
    let from: number;
    let to: number;
    if (m) {
      if (!m[1] && !m[2]) return null;
      from = m[1] ? Number(m[1]) : 1;
      to = m[2] ? Number(m[2]) : pageCount;
    } else if (/^\d+$/.test(part)) {
      from = to = Number(part);
    } else {
      return null;
    }
    if (from < 1 || to > pageCount || from > to) return null;
    for (let p = from; p <= to; p++) if (!out.includes(p - 1)) out.push(p - 1);
  }
  return out;
}

/**
 * Copies pages into `out`. Copying follows references, so a link on a kept page would bring
 * the page it points to along, invisible but readable in the file. The left-out pages are
 * therefore emptied first (only in memory, the source file stays as it is).
 */
async function copyOnly(out: PDFDocument, source: PDFDocument, indices: number[]): Promise<PDFPage[]> {
  source.getPages().forEach((page, i) => {
    if (indices.includes(i)) return;
    for (const key of page.node.keys()) if (key !== PDFName.Type && key !== PDFName.Parent) page.node.delete(key);
  });
  return out.copyPages(source, indices);
}

/** A new PDF with only the given pages (zero-based, in that order). Returns its file URI. */
export async function extractPages(doc: DocumentRecord, indices: number[], title: string, onProgress?: Progress): Promise<string> {
  if (indices.length === 0) throw new AppError('errors.pdfExport');
  try {
    const source = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const out = await PDFDocument.create();
    out.setTitle(title);
    out.setCreator('Owl Scanner');
    out.setProducer('Owl Scanner');
    (await copyOnly(out, source, indices)).forEach((p) => out.addPage(p));
    return writeExport(title, await out.save());
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/**
 * The page as a reader sees it. Imported (and arranged) pages can be turned or show only a
 * part of their sheet; text placed by plain page coordinates would end up on the side or
 * outside the visible part. `at` maps a point of the visible page (from its bottom left) to
 * page coordinates, `turn` is the angle that makes drawn things upright there.
 */
export function visibleFrame(page: PDFPage) {
  const box: PageBox = { ...page.getCropBox(), rotation: page.getRotation().angle };
  const { width, height } = displaySize(box);
  return { width, height, turn: ((box.rotation % 360) + 360) % 360, at: (x: number, y: number) => toPdfPoint(box, x, height - y) };
}
type Frame = ReturnType<typeof visibleFrame>;

/** A copy of the document's PDF with "n / N" centred at the bottom of every page. */
export async function addPageNumbers(doc: DocumentRecord, onProgress?: Progress): Promise<string> {
  try {
    const pdf = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pages = pdf.getPages();
    pages.forEach((page, i) => {
      const frame = visibleFrame(page);
      const { width } = frame;
      const label = `${i + 1} / ${pages.length}`;
      // Scale with the page so numbers look the same on small and large sheets.
      const size = Math.max(8, Math.min(14, width / 50));
      const textWidth = font.widthOfTextAtSize(label, size);
      const pad = size * 0.5;
      const x = (width - textWidth) / 2;
      const y = size * 1.6;
      // A white label behind the number keeps it readable on dark scans.
      page.drawRectangle({
        ...frame.at(x - pad, y - pad * 0.8),
        width: textWidth + pad * 2,
        height: size + pad * 1.4,
        color: rgb(1, 1, 1),
        opacity: 0.85,
        rotate: degrees(frame.turn),
      });
      page.drawText(label, { ...frame.at(x, y), size, font, color: rgb(0.1, 0.12, 0.16), rotate: degrees(frame.turn) });
    });
    return writeExport(doc.title, await pdf.save(), ' (numbered)');
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/**
 * A new PDF that follows `plan`: pages in the plan's order, each turned by its extra
 * rotation (added to any rotation the page already has). Returns its file URI.
 */
export async function arrangePages(doc: DocumentRecord, plan: PlanItem[], title: string, onProgress?: Progress): Promise<string> {
  if (plan.length === 0) throw new AppError('errors.pdfExport');
  try {
    const source = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const count = source.getPageCount();
    if (plan.some((item) => item.source < 0 || item.source >= count)) throw new AppError('errors.pdfExport');
    const out = await PDFDocument.create();
    out.setTitle(title);
    out.setCreator('Owl Scanner');
    out.setProducer('Owl Scanner');
    const copied = await copyOnly(
      out,
      source,
      plan.map((item) => item.source),
    );
    copied.forEach((page, i) => {
      const extra = plan[i].rotation;
      if (extra !== 0) page.setRotation(degrees((page.getRotation().angle + extra) % 360));
      out.addPage(page);
    });
    return writeExport(title, await out.save());
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/** Visible area and rotation of every page of a PDF file. */
export async function pdfPageBoxes(uri: string): Promise<PageBox[]> {
  return (await loadEditable(uri)).getPages().map((page) => ({ ...page.getCropBox(), rotation: page.getRotation().angle }));
}

export type SignOptions = {
  signature: Signature;
  placement: Placement;
  /** Zero-based page. */
  pageIndex: number;
  /** Ink as #RRGGBB. */
  color: string;
  title: string;
};

/** A copy of the document's PDF with the signature drawn on one page. Returns its file URI. */
export async function signDocument(doc: DocumentRecord, options: SignOptions, onProgress?: Progress): Promise<string> {
  try {
    const pdf = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const page = pdf.getPages()[options.pageIndex];
    if (!page) throw new AppError('errors.pdfExport');
    const { path, lineWidth } = signaturePath(options.signature, options.placement, {
      ...page.getCropBox(),
      rotation: page.getRotation().angle,
    });
    const part = (from: number) => parseInt(options.color.slice(from, from + 2), 16) / 255;
    page.drawSvgPath(path, {
      x: 0,
      y: 0,
      borderColor: rgb(part(1), part(3), part(5)),
      borderWidth: lineWidth,
      borderLineCap: LineCapStyle.Round,
    });
    return writeExport(options.title, await pdf.save());
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

export type StampStyle = 'watermark' | 'header' | 'footer';

const WATERMARK_ANGLE = 35; // degrees, counter-clockwise (PDF coordinates)
const WATERMARK_OPACITY = 0.22;
const WATERMARK_RGB = { r: 0.45, g: 0.5, b: 0.58, hex: '#737F94' };
const LINE_RGB = { r: 0.1, g: 0.12, b: 0.16, hex: '#1A1F29' };
/** Pixel size the text image is rendered at (non-Latin text); drawn scaled to fit. */
const TEXT_IMAGE_PX = 120;

/** Characters of Windows-1252 above Latin-1 (curly quotes, dashes, euro ...). */
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';

/**
 * True when the built-in PDF fonts can write every character of `text` (WinAnsi:
 * Western European letters). The pdf-lib fork does not throw for other scripts, it
 * silently drops them, so this check decides between PDF text and a text picture.
 */
export function canUseStandardFont(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) continue;
    if (!WIN_ANSI_EXTRA.includes(ch)) return false;
  }
  return true;
}

/**
 * Where a box of `w` x `h` must start (its bottom-left corner) so that, turned by
 * `angle` degrees around that corner, its centre lands on (cx, cy).
 */
export function rotatedAnchor(cx: number, cy: number, w: number, h: number, angle: number): { x: number; y: number } {
  const a = (angle * Math.PI) / 180;
  const dx = (w / 2) * Math.cos(a) - (h / 2) * Math.sin(a);
  const dy = (w / 2) * Math.sin(a) + (h / 2) * Math.cos(a);
  return { x: cx - dx, y: cy - dy };
}

/** Text size and box for one page and style; `widthAt1` = text width at size 1. */
export function stampLayout(
  style: StampStyle,
  pageWidth: number,
  pageHeight: number,
  widthAt1: number,
  heightAt1: number,
): { size: number; x: number; y: number; width: number; height: number; angle: number } {
  if (style === 'watermark') {
    // About 70 % of the diagonal, never taller than a fifth of the short side.
    const diagonal = Math.hypot(pageWidth, pageHeight);
    const size = Math.min((diagonal * 0.7) / Math.max(widthAt1, 0.01), Math.min(pageWidth, pageHeight) / 5 / heightAt1);
    const width = widthAt1 * size;
    const height = heightAt1 * size;
    const { x, y } = rotatedAnchor(pageWidth / 2, pageHeight / 2, width, height, WATERMARK_ANGLE);
    return { size, x, y, width, height, angle: WATERMARK_ANGLE };
  }
  // Header / footer: small centred line; shrinks to fit 90 % of the page width.
  let size = Math.max(8, Math.min(14, pageWidth / 45));
  size = Math.min(size, (pageWidth * 0.9) / Math.max(widthAt1, 0.01));
  const width = widthAt1 * size;
  const height = heightAt1 * size;
  // The footer sits above where "Page numbers" puts its label, so both can be used.
  const y = style === 'header' ? pageHeight - size * 2.6 : size * 3.4;
  return { size, x: (pageWidth - width) / 2, y, width, height, angle: 0 };
}

/** A white label behind a header / footer line keeps it readable on dark scans. */
function drawBackdrop(page: PDFPage, frame: Frame, box: { x: number; y: number; width: number; height: number; size: number }) {
  const pad = box.size * 0.5;
  page.drawRectangle({
    ...frame.at(box.x - pad, box.y - pad * 0.8),
    width: box.width + pad * 2,
    height: box.height + pad * 1.2,
    color: rgb(1, 1, 1),
    opacity: 0.85,
    rotate: degrees(frame.turn),
  });
}

/**
 * A copy of the document's PDF with `text` on every page: a large light diagonal
 * watermark, or a small line at the top / bottom. Latin text is written as real PDF
 * text; other scripts (Urdu, Arabic, Hindi, Chinese ...) are drawn as a sharp picture of
 * the text made with the phone's fonts. Returns the file URI.
 */
export async function stampText(doc: DocumentRecord, text: string, style: StampStyle, onProgress?: Progress): Promise<string> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) throw new AppError('errors.pdfExport');
  try {
    const pdf = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const font = await pdf.embedFont(StandardFonts.HelveticaBold);
    const tint = style === 'watermark' ? WATERMARK_RGB : LINE_RGB;
    const opacity = style === 'watermark' ? WATERMARK_OPACITY : 1;

    if (canUseStandardFont(clean)) {
      const widthAt1 = font.widthOfTextAtSize(clean, 1);
      const heightAt1 = font.heightAtSize(1, { descender: false });
      for (const page of pdf.getPages()) {
        const frame = visibleFrame(page);
        const box = stampLayout(style, frame.width, frame.height, widthAt1, heightAt1);
        if (style !== 'watermark') drawBackdrop(page, frame, box);
        page.drawText(clean, {
          ...frame.at(box.x, box.y),
          size: box.size,
          font,
          color: rgb(tint.r, tint.g, tint.b),
          opacity,
          rotate: degrees(box.angle + frame.turn),
        });
      }
    } else {
      const picture = renderTextPng(clean, TEXT_IMAGE_PX, tint.hex);
      const image = await pdf.embedPng(picture.png);
      // The picture's size at "font size 1", so the same layout rules apply.
      const widthAt1 = picture.width / TEXT_IMAGE_PX;
      const heightAt1 = picture.height / TEXT_IMAGE_PX;
      for (const page of pdf.getPages()) {
        const frame = visibleFrame(page);
        const box = stampLayout(style, frame.width, frame.height, widthAt1, heightAt1);
        if (style !== 'watermark') drawBackdrop(page, frame, box);
        page.drawImage(image, {
          ...frame.at(box.x, box.y),
          width: box.width,
          height: box.height,
          opacity,
          rotate: degrees(box.angle + frame.turn),
        });
      }
    }
    return writeExport(doc.title, await pdf.save(), style === 'watermark' ? ' (watermark)' : ' (text)');
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}
