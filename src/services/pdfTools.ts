// pdfTools.ts - On-device PDF tools built on pdf-lib (the @cantoo fork adds encryption).
// Everything runs in JavaScript on the phone: free, offline, and also in Expo Go.
//   mergeDocuments   join several documents (scans and imported PDFs) into one PDF
//   protectDocument  lock a document's PDF with a password (AES-256)
//   shrinkDocument   smaller PDF: scans are re-encoded at a lower resolution/quality,
//                    imported PDFs are re-saved with compressed object streams
// Results are written to <cache>/owl-tmp/export/; callers share them or import them.
import { File } from 'expo-file-system';
import { PDFDocument } from '@cantoo/pdf-lib';
import * as pagesRepo from '../db/pages';
import type { DocumentRecord } from '../types/models';
import { AppError } from '../utils/errors';
import { ensureDir } from '../utils/paths';
import { buildPdfFromPages, exportDir, pdfForDocument, safeFileName } from './pdf';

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
