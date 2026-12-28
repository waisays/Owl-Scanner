// arrangePages.test.ts - PDF page tools on real pdf-lib output (generated 3-page PDF):
// "Arrange pages" (plan helpers, order, added rotation, pages left out) and
// "Watermark & text" (layout maths, Latin text as PDF text, other scripts as a picture).
import { decodePDFRawStream, degrees, PDFDocument, PDFRawStream } from '@cantoo/pdf-lib';
import { addPageNumbers, arrangePages, canUseStandardFont, extractPages, rotatedAnchor, stampLayout, stampText } from '../src/services/pdfTools';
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

/** Places a drawn thing gets in a page: [cos, sin, x, y] of every text matrix (1 0 0 1 x y Tm). */
async function textPlaces(uri: string) {
  const pdf = await PDFDocument.load(mockFiles.get(uri) as Uint8Array);
  return pdf.context
    .enumerateIndirectObjects()
    .filter(([, o]) => o instanceof PDFRawStream)
    .flatMap(([, o]) => {
      const code = Buffer.from(decodePDFRawStream(o as PDFRawStream).decode()).toString('latin1');
      return [...code.matchAll(/([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) Tm/g)];
    })
    .map((m) => ({ cos: Number(m[1]), sin: Number(m[2]), x: Number(m[5]), y: Number(m[6]) }));
}

describe('turned and cropped pages', () => {
  // The sheet is 700 x 900, readers see only 600 x 800 of it, starting at (50, 50).
  const source = async (angle: number) => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([700, 900]);
    page.setCropBox(50, 50, 600, 800);
    page.setRotation(degrees(angle));
    mockFiles.set('file:///source.pdf', await pdf.save());
  };
  let original: Uint8Array;
  beforeAll(() => {
    original = mockFiles.get('file:///source.pdf') as Uint8Array;
  });
  afterAll(() => {
    mockFiles.set('file:///source.pdf', original);
  });

  /** Where a point of the sheet is on the page as displayed, from its bottom left. */
  const shown = (angle: number, x: number, y: number) => {
    const [dx, dy] = [x - 50, y - 50];
    if (angle === 90) return { x: dy, y: 600 - dx, width: 800 };
    if (angle === 180) return { x: 600 - dx, y: 800 - dy, width: 600 };
    if (angle === 270) return { x: 800 - dy, y: dx, width: 800 };
    return { x: dx, y: dy, width: 600 };
  };

  it.each([0, 90, 180, 270])('numbers and bottom lines are upright at the visible bottom (%i degrees)', async (angle) => {
    await source(angle);
    for (const uri of [await addPageNumbers(doc), await stampText(doc, 'COPY', 'footer')]) {
      const [place] = await textPlaces(uri);
      const at = shown(angle, place.x, place.y);
      expect(at.y).toBeGreaterThan(5);
      expect(at.y).toBeLessThan(60);
      expect(at.x).toBeGreaterThan(at.width * 0.35);
      expect(at.x).toBeLessThan(at.width * 0.5);
      expect(place.cos).toBeCloseTo(Math.cos((angle * Math.PI) / 180));
      expect(place.sin).toBeCloseTo(Math.sin((angle * Math.PI) / 180));
    }
  });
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

  it('does not carry a left-out page along through a link that points to it', async () => {
    const kept = mockFiles.get('file:///source.pdf') as Uint8Array;
    const pdf = await PDFDocument.create();
    const [first, second] = [pdf.addPage([100, 100]), pdf.addPage([100, 100])];
    second.drawText('SECRET', { x: 5, y: 5, size: 9 });
    const link = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [second.ref, 'Fit'] });
    first.node.addAnnot(pdf.context.register(link));
    mockFiles.set('file:///source.pdf', await pdf.save());
    try {
      for (const uri of [await arrangePages(doc, [{ source: 0, rotation: 0 }], 'a'), await extractPages(doc, [0], 'b')]) {
        const out = await PDFDocument.load(mockFiles.get(uri) as Uint8Array);
        const code = out.context
          .enumerateIndirectObjects()
          .filter(([, o]) => o instanceof PDFRawStream)
          .map(([, o]) => Buffer.from(decodePDFRawStream(o as PDFRawStream).decode()).toString('latin1'));
        expect(code.join('\n')).not.toContain('Tj'); // the only text was on the left-out page
      }
    } finally {
      mockFiles.set('file:///source.pdf', kept);
    }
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
