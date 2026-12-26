// arrangePages.test.ts - PDF page tools on real pdf-lib output (generated 3-page PDF):
// "Arrange pages" (plan helpers, order, added rotation, pages left out) and
// "Watermark & text" (layout maths, Latin text as PDF text, other scripts as a picture).
import { degrees, PDFDocument } from '@cantoo/pdf-lib';
import { arrangePages, canUseStandardFont, rotatedAnchor, stampLayout, stampText } from '../src/services/pdfTools';
import { renderTextPng } from '../src/services/textImage';
import { initialPlan, isUnchanged, movePlanItem, removePlanItem, rotatePlanItem } from '../src/services/pagePlan';
import type { DocumentRecord } from '../src/types/models';

const mockFiles = new Map<string, Uint8Array>();

jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(dir: string | { uri: string }, name?: string) {
      const base = typeof dir === 'string' ? dir : dir.uri;
      this.uri = name ? `${base}/${name}` : base;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    async bytes() {
      const b = mockFiles.get(this.uri);
      if (!b) throw new Error('missing');
      return b;
    }
    create() {
      mockFiles.set(this.uri, new Uint8Array());
    }
    writeSync(b: Uint8Array) {
      mockFiles.set(this.uri, b);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  return { File };
});
jest.mock('../src/db/pages', () => ({}));
// A 1 x 1 transparent PNG stands in for the Skia text picture.
const mockPng = Uint8Array.from(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
);
jest.mock('../src/services/textImage', () => ({
  renderTextPng: jest.fn(() => ({ png: mockPng, width: 600, height: 150 })),
}));
jest.mock('../src/utils/paths', () => ({ ensureDir: (d: string) => d }));
jest.mock('../src/services/pdf', () => ({
  buildPdfFromPages: jest.fn(),
  exportDir: () => 'file:///export',
  pdfForDocument: jest.fn(async () => 'file:///source.pdf'),
  safeFileName: (name: string, ext: string) => `${name}.${ext}`,
}));

const doc = { id: 'd1', title: 'Doc', kind: 'pdf', pageCount: 3 } as unknown as DocumentRecord;

beforeAll(async () => {
  // Three pages with different widths so the output order can be checked; page 3 is already turned.
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 500]);
  pdf.addPage([200, 500]);
  pdf.addPage([300, 500]).setRotation(degrees(90));
  mockFiles.set('file:///source.pdf', await pdf.save());
});

describe('page plan', () => {
  it('starts with every page in order and detects changes', () => {
    const plan = initialPlan(3);
    expect(plan).toEqual([
      { source: 0, rotation: 0 },
      { source: 1, rotation: 0 },
      { source: 2, rotation: 0 },
    ]);
    expect(isUnchanged(plan, 3)).toBe(true);
    expect(isUnchanged(movePlanItem(plan, 0, 1), 3)).toBe(false);
    expect(isUnchanged(rotatePlanItem(plan, 1), 3)).toBe(false);
    expect(isUnchanged(removePlanItem(plan, 2), 3)).toBe(false);
  });

  it('ignores moves past either end and turns in quarter steps back to 0', () => {
    const plan = initialPlan(2);
    expect(movePlanItem(plan, 0, -1)).toBe(plan);
    expect(movePlanItem(plan, 1, 1)).toBe(plan);
    let turned = plan;
    for (let i = 0; i < 4; i++) turned = rotatePlanItem(turned, 0);
    expect(turned[0].rotation).toBe(0);
    expect(rotatePlanItem(plan, 0)[0].rotation).toBe(90);
  });
});

describe('arrangePages', () => {
  it('writes pages in the plan order, adds rotation and leaves out removed pages', async () => {
    // New order: page 3 (turned once more), then page 1 turned twice; page 2 left out.
    let plan = initialPlan(3);
    plan = removePlanItem(plan, 1); // [1, 3]
    plan = movePlanItem(plan, 1, -1); // [3, 1]
    plan = rotatePlanItem(plan, 0);
    plan = rotatePlanItem(rotatePlanItem(plan, 1), 1);
    const uri = await arrangePages(doc, plan, 'Doc (arranged)');

    const out = await PDFDocument.load(mockFiles.get(uri) as Uint8Array);
    const pages = out.getPages();
    expect(pages.map((p) => p.getWidth())).toEqual([300, 100]);
    expect(pages[0].getRotation().angle).toBe(180);
    expect(pages[1].getRotation().angle).toBe(180);
    expect(out.getTitle()).toBe('Doc (arranged)');
  });

  it('refuses an empty plan or pages that do not exist', async () => {
    await expect(arrangePages(doc, [], 'x')).rejects.toBeTruthy();
    await expect(arrangePages(doc, [{ source: 5, rotation: 0 }], 'x')).rejects.toBeTruthy();
  });
});

describe('stampText', () => {
  it('centres the turned watermark on the page and keeps lines inside the width', () => {
    const box = stampLayout('watermark', 600, 800, 5, 1);
    // Corner + half the turned box = page centre.
    const a = (box.angle * Math.PI) / 180;
    const cx = box.x + (box.width / 2) * Math.cos(a) - (box.height / 2) * Math.sin(a);
    const cy = box.y + (box.width / 2) * Math.sin(a) + (box.height / 2) * Math.cos(a);
    expect(cx).toBeCloseTo(300);
    expect(cy).toBeCloseTo(400);
    expect(rotatedAnchor(0, 0, 0, 0, 30)).toEqual({ x: 0, y: 0 });

    const footer = stampLayout('footer', 600, 800, 100, 1);
    expect(footer.width).toBeLessThanOrEqual(600 * 0.9 + 1e-6);
    expect(footer.x).toBeGreaterThanOrEqual(0);
    const header = stampLayout('header', 600, 800, 3, 1);
    expect(header.y).toBeGreaterThan(700);
  });

  it('writes Latin text as PDF text on every page', async () => {
    (renderTextPng as jest.Mock).mockClear();
    const uri = await stampText(doc, '  CONFIDENTIAL  ', 'watermark');
    const out = await PDFDocument.load(mockFiles.get(uri) as Uint8Array);
    expect(out.getPageCount()).toBe(3);
    expect(renderTextPng).not.toHaveBeenCalled();
  });

  it('draws other scripts as a picture made with the phone fonts', async () => {
    const uri = await stampText(doc, 'خفیہ', 'footer');
    expect(renderTextPng).toHaveBeenCalledWith('خفیہ', expect.any(Number), expect.any(String));
    const out = await PDFDocument.load(mockFiles.get(uri) as Uint8Array);
    expect(out.getPageCount()).toBe(3);
  });

  it('knows which text the built-in PDF font can write', () => {
    expect(canUseStandardFont('Vertraulich – Größe 5 € “Kopie”')).toBe(true);
    expect(canUseStandardFont('خفیہ')).toBe(false);
    expect(canUseStandardFont('机密')).toBe(false);
    expect(canUseStandardFont('Секрет')).toBe(false);
  });

  it('refuses empty text', async () => {
    await expect(stampText(doc, '   ', 'header')).rejects.toBeTruthy();
  });
});
