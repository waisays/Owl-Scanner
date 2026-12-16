// pdfTools.ts - On-device PDF tools built on pdf-lib (the @cantoo fork adds encryption).
// Everything runs in JavaScript on the phone: free, offline, and also in Expo Go.
//   mergeDocuments   join several documents (scans and imported PDFs) into one PDF
//   protectDocument  lock a document's PDF with a password (AES-256)
//   extractPages     copy chosen pages ("1-3, 5") into a new PDF (split / extract)
//   addPageNumbers   stamp "n / N" at the bottom of every page
//   arrangePages     new PDF with pages reordered, turned and/or left out (pagePlan.ts)
//   shrinkDocument   smaller PDF: scans are re-encoded at a lower resolution/quality,
//                    imported PDFs are re-saved with compressed object streams
// Results are written to <cache>/owl-tmp/export/; callers share them or import them.
import { File } from 'expo-file-system';
import { degrees, PDFDocument, rgb, StandardFonts } from '@cantoo/pdf-lib';
import * as pagesRepo from '../db/pages';
import type { DocumentRecord } from '../types/models';
import { AppError } from '../utils/errors';
import { ensureDir } from '../utils/paths';
import { buildPdfFromPages, exportDir, pdfForDocument, safeFileName } from './pdf';
import type { PlanItem } from './pagePlan';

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
    out.write(bytes);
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

export type ShrinkResult = { uri: string; before: number; after: number };

/** Smaller PDF of the document. `before` is the size of its normal PDF, for comparison. */
export async function shrinkDocument(doc: DocumentRecord, level: ShrinkLevel, onProgress?: Progress): Promise<ShrinkResult> {
  try {
    if (doc.kind === 'pdf') {
      if (!doc.sourceUri) throw new AppError('errors.notFound');
      const pdf = await loadEditable(doc.sourceUri);
      const uri = writeExport(doc.title, await pdf.save({ useObjectStreams: true }), ' (small)');
      onProgress?.(1, 1);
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

/** A new PDF with only the given pages (zero-based, in that order). Returns its file URI. */
export async function extractPages(doc: DocumentRecord, indices: number[], title: string, onProgress?: Progress): Promise<string> {
  if (indices.length === 0) throw new AppError('errors.pdfExport');
  try {
    const source = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const out = await PDFDocument.create();
    out.setTitle(title);
    out.setCreator('Owl Scanner');
    out.setProducer('Owl Scanner');
    (await out.copyPages(source, indices)).forEach((p) => out.addPage(p));
    return writeExport(title, await out.save());
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.pdfExport', e);
  }
}

/** A copy of the document's PDF with "n / N" centred at the bottom of every page. */
export async function addPageNumbers(doc: DocumentRecord, onProgress?: Progress): Promise<string> {
  try {
    const pdf = await loadEditable(await pdfForDocument(doc, { onProgress }));
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pages = pdf.getPages();
    pages.forEach((page, i) => {
      const { width } = page.getSize();
      const label = `${i + 1} / ${pages.length}`;
      // Scale with the page so numbers look the same on small and large sheets.
      const size = Math.max(8, Math.min(14, width / 50));
      const textWidth = font.widthOfTextAtSize(label, size);
      const pad = size * 0.5;
      const x = (width - textWidth) / 2;
      const y = size * 1.6;
      // A white label behind the number keeps it readable on dark scans.
      page.drawRectangle({
        x: x - pad,
        y: y - pad * 0.8,
        width: textWidth + pad * 2,
        height: size + pad * 1.4,
        color: rgb(1, 1, 1),
        opacity: 0.85,
      });
      page.drawText(label, { x, y, size, font, color: rgb(0.1, 0.12, 0.16) });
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
    const copied = await out.copyPages(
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
