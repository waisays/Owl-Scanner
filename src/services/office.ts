// office.ts - Best-effort Office exports, made on the phone with open-source libraries:
//   Word (.docx, `docx`)        the recognized text of every page, one heading per page
//   Excel (.xlsx, SheetJS)      one sheet per page; lines become rows, and runs of 2+
//                               spaces or tabs split a line into cells (simple tables)
//   Text (.txt)                 the recognized text of every page
//   PowerPoint (.pptx, pptxgenjs) every page image as its own slide
// Text comes from the stored OCR result; pages without text are read first (src/services/ocr).
// Only scanned documents have page images, so imported PDFs are not supported here.
import { File } from 'expo-file-system';
import * as pagesRepo from '../db/pages';
import type { DocumentRecord, Page } from '../types/models';
import { AppError } from '../utils/errors';
import { ensureDir } from '../utils/paths';
import { recognizeText } from './ocr';
import { exportDir, safeFileName } from './pdf';

export type OfficeFormat = 'word' | 'excel' | 'slides' | 'textFile';

export const OFFICE_MIME: Record<OfficeFormat, string> = {
  word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  textFile: 'text/plain',
  slides: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const EXTENSION: Record<OfficeFormat, string> = { word: 'docx', excel: 'xlsx', slides: 'pptx', textFile: 'txt' };

export type OfficeProgress = (step: 'reading' | 'building', done: number, total: number) => void;

/** Pages of a scanned document with their text, reading (and storing) missing text. */
export async function pagesWithText(doc: DocumentRecord, onProgress?: OfficeProgress): Promise<Page[]> {
  const pages = await pagesRepo.listPages(doc.id);
  const todo = pages.filter((p) => p.ocrText === null);
  let done = 0;
  for (const page of todo) {
    onProgress?.('reading', done, todo.length);
    const text = await recognizeText(page.imageUri);
    await pagesRepo.setPageText(page.id, text);
    page.ocrText = text;
    done++;
  }
  return pages;
}

/** Writes the file (plain text, or base64 for Office formats) to the export folder. */
function writeOffice(title: string, format: OfficeFormat, content: string): string {
  try {
    const out = new File(ensureDir(exportDir()), safeFileName(title, EXTENSION[format]));
    if (out.exists) out.delete();
    out.create();
    if (format === 'textFile') out.writeSync(content);
    else out.writeSync(content, { encoding: 'base64' });
    return out.uri;
  } catch (e) {
    throw new AppError('errors.storage', e);
  }
}

/** Splits page text into rows and cells (2+ spaces or a tab separate cells). */
export function textToRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0)
    .map((line) => line.trim().split(/\t| {2,}/).map((cell) => cell.trim()));
}

async function buildWord(doc: DocumentRecord, pages: Page[]): Promise<string> {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const children = pages.flatMap((page, i) => {
    const lines = (page.ocrText ?? '').split(/\r?\n/);
    return [
      new Paragraph({ text: `${i + 1}`, heading: HeadingLevel.HEADING_2, pageBreakBefore: i > 0 }),
      ...lines.map((line) => new Paragraph({ children: [new TextRun(line)] })),
    ];
  });
  const file = new Document({
    creator: 'Owl Scanner',
    title: doc.title,
    sections: [{ children: [new Paragraph({ text: doc.title, heading: HeadingLevel.TITLE }), ...children] }],
  });
  return Packer.toBase64String(file);
}

async function buildExcel(pages: Page[]): Promise<string> {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  pages.forEach((page, i) => {
    const rows = textToRows(page.ocrText ?? '');
    const sheet = XLSX.utils.aoa_to_sheet(rows.length > 0 ? rows : [['']]);
    XLSX.utils.book_append_sheet(book, sheet, `${i + 1}`);
  });
  return XLSX.write(book, { type: 'base64', bookType: 'xlsx' }) as string;
}

async function buildSlides(doc: DocumentRecord, pages: Page[], onProgress?: OfficeProgress): Promise<string> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const deck = new PptxGenJS();
  deck.layout = 'LAYOUT_16x9'; // 10 x 5.625 inches
  deck.title = doc.title;
  deck.author = 'Owl Scanner';
  const slideW = 10;
  const slideH = 5.625;
  for (const [i, page] of pages.entries()) {
    onProgress?.('building', i, pages.length);
    const base64 = await new File(page.imageUri).base64();
    // Fit the page image inside the slide, centred, keeping its shape.
    const scale = Math.min(slideW / page.width, slideH / page.height);
    const w = page.width * scale;
    const h = page.height * scale;
    deck
      .addSlide()
      .addImage({ data: `image/jpeg;base64,${base64}`, x: (slideW - w) / 2, y: (slideH - h) / 2, w, h });
  }
  return (await deck.write({ outputType: 'base64' })) as string;
}

/** Creates the Office file for a scanned document and returns its file URI. */
export async function exportOffice(doc: DocumentRecord, format: OfficeFormat, onProgress?: OfficeProgress): Promise<string> {
  if (doc.kind !== 'scan') throw new AppError('errors.officeNeedsScan');
  try {
    if (format === 'slides') {
      const pages = await pagesRepo.listPages(doc.id);
      if (pages.length === 0) throw new AppError('errors.officeExport');
      return writeOffice(doc.title, format, await buildSlides(doc, pages, onProgress));
    }
    const pages = await pagesWithText(doc, onProgress);
    if (pages.length === 0) throw new AppError('errors.officeExport');
    onProgress?.('building', 0, 1);
    if (format === 'textFile') {
      // The byte order mark makes Windows programs read Urdu, Arabic or Chinese correctly.
      return writeOffice(doc.title, format, `\uFEFF${pages.map((p) => p.ocrText ?? '').join('\n\n')}\n`);
    }
    const base64 = format === 'word' ? await buildWord(doc, pages) : await buildExcel(pages);
    return writeOffice(doc.title, format, base64);
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.officeExport', e);
  }
}
