/**
 * @jest-environment node
 */
// signature.test.ts - Signing: clean-up of the drawing, placement on normal and turned pages,
// and a real signed PDF. Also the photo shrinking inside imported PDFs (real pdf-lib files,
// real JPEGs from CanvasKit; only the phone's image encoder is replaced).
import CanvasKitInit from 'canvaskit-wasm/bin/full/canvaskit';
import { decodePDFRawStream, degrees, PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';
import { pdfPageBoxes, readJpegHeader, shrinkToTarget, signDocument } from '../src/services/pdfTools';
import { clampPlacement, displaySize, normalizeSignature, signaturePath, toPdfPoint } from '../src/services/signature';
import type { DocumentRecord } from '../src/types/models';

const mockFiles = new Map<string, Uint8Array>();
let mockEncode: (maxEdge: number, quality: number) => Uint8Array = () => new Uint8Array();

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(dir: string, name?: string) {
      this.uri = name ? `${dir}/${name}` : dir;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      return mockFiles.get(this.uri)?.length ?? 0;
    }
    async bytes() {
      return mockFiles.get(this.uri)!;
    }
    create() {}
    writeSync(b: Uint8Array) {
      mockFiles.set(this.uri, b);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  },
}));
jest.mock('../src/db/pages', () => ({}));
jest.mock('../src/services/textImage', () => ({}));
jest.mock('../src/utils/paths', () => ({ ensureDir: (d: string) => d }));
jest.mock('../src/services/pdf', () => ({
  exportDir: () => 'export:/',
  pdfForDocument: async (d: { sourceUri: string }) => d.sourceUri,
  safeFileName: (name: string, ext: string) => `${name}.${ext}`,
  reencode: async (_uri: string, maxEdge: number, quality: number) => mockEncode(maxEdge, quality),
}));

const doc = { id: 'd', title: 'Contract', kind: 'pdf', pageCount: 2, sourceUri: 'in.pdf' } as unknown as DocumentRecord;
const signature = normalizeSignature('s', [[{ x: 10, y: 20 }, { x: 110, y: 70 }], [{ x: 60, y: 45 }]])!;

describe('signature', () => {
  it('crops to the lines and keeps the proportions; ignores taps', () => {
    expect(signature.ratio).toBe(0.5);
    expect(signature.strokes[0]).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0.5 }]);
    expect(normalizeSignature('x', [[{ x: 5, y: 5 }, { x: 7, y: 6 }]])).toBeNull();
    expect(normalizeSignature('x', [])).toBeNull();
  });

  it('stays on the page', () => {
    const page = { width: 600, height: 800 };
    const p = clampPlacement({ x: 0.9, y: 2, width: 0.4 }, 0.5, page);
    expect(p.x).toBeCloseTo(0.6);
    expect(p.y + (p.width * 0.5 * page.width) / page.height).toBeCloseTo(1);
  });

  it.each([
    [0, 0, 800],
    [90, 0, 0],
    [180, 600, 0],
    [270, 600, 800],
  ])('finds the displayed top left corner of a page turned by %i degrees', (rotation, x, y) => {
    const box = { x: 0, y: 0, width: 600, height: 800, rotation };
    expect(toPdfPoint(box, 0, 0)).toEqual({ x, y });
    const shown = displaySize(box);
    // The displayed bottom right corner is the opposite corner of the paper.
    expect(toPdfPoint(box, shown.width, shown.height)).toEqual({ x: 600 - x, y: 800 - y });
  });

  it('draws the lines on the chosen page only', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([600, 800]);
    pdf.addPage([600, 800]).setRotation(degrees(90));
    mockFiles.set('in.pdf', await pdf.save());
    expect((await pdfPageBoxes('in.pdf')).map((b) => b.rotation)).toEqual([0, 90]);
    const placement = { x: 0.5, y: 0.25, width: 0.4 };
    const uri = await signDocument(doc, { signature, placement, pageIndex: 0, color: '#1D4ED8', title: 'Contract (signed)' });
    const out = await PDFDocument.load(mockFiles.get(uri)!);
    const drawn = out.context
      .enumerateIndirectObjects()
      .filter(([, o]) => o instanceof PDFRawStream && !o.dict.has(PDFName.of('Type')))
      .map(([, o]) => Buffer.from(decodePDFRawStream(o as PDFRawStream).decode()).toString('latin1'))
      .join('\n');
    expect(out.getPageCount()).toBe(2);
    // Starts at 50 % / 25 % from the top left: x 300, y 600 (y is written negative and flipped back).
    expect(drawn).toMatch(/300 -600 m\s+540 -480 l/);
    expect(signaturePath(signature, placement, { x: 0, y: 0, width: 600, height: 800, rotation: 0 }).path).toContain('M 300.00 -600.00');
  });
});

describe('shrinking imported PDFs', () => {
  const jpegs = new Map<number, Uint8Array>();
  beforeAll(async () => {
    const kit = await (CanvasKitInit as unknown as () => Promise<any>)(); // eslint-disable-line @typescript-eslint/no-explicit-any
    // Noise does not compress well, so the file size follows the pixel size.
    for (const edge of [1600, 1200, 900, 700]) {
      const w = edge;
      const h = Math.round(edge * 0.7);
      const px = new Uint8Array(w * h * 4);
      let seed = 7;
      for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16;
      const image = kit.MakeImage({ width: w, height: h, colorType: kit.ColorType.RGBA_8888, alphaType: kit.AlphaType.Unpremul, colorSpace: kit.ColorSpace.SRGB }, px, w * 4);
      jpegs.set(edge, image.encodeToBytes(kit.ImageFormat.JPEG, edge === 1600 ? 95 : 40));
    }
    mockEncode = (maxEdge) => jpegs.get([1200, 900, 700].find((e) => e <= maxEdge) ?? 700)!;
  });

  it('reads JPEG headers', () => {
    expect(readJpegHeader(jpegs.get(1600)!)).toEqual({ width: 1600, height: 1120, channels: 3 });
    expect(() => readJpegHeader(new Uint8Array(20))).toThrow();
  });

  it('replaces the photo, keeps the page and its text, and reaches the limit', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([600, 800]);
    page.drawImage(await pdf.embedJpg(jpegs.get(1600)!), { x: 0, y: 380, width: 600, height: 420 });
    page.drawText('Invoice 42', { x: 50, y: 50 });
    const input = await pdf.save();
    mockFiles.set('in.pdf', input);
    const limit = jpegs.get(900)!.length + 5000;
    const r = await shrinkToTarget(doc, limit);
    expect(r).toMatchObject({ fits: true, before: input.length });
    expect(r.after).toBeLessThanOrEqual(limit);
    const out = await PDFDocument.load(mockFiles.get(r.uri)!);
    const images = out.context
      .enumerateIndirectObjects()
      .filter(([, o]) => o instanceof PDFRawStream && o.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image'))
      .map(([, o]) => o as PDFRawStream);
    expect(images).toHaveLength(1); // replaced, not added
    expect(images[0].dict.lookup(PDFName.of('Width'))?.toString()).toBe('900');
    expect(readJpegHeader(images[0].contents).width).toBe(900);
    expect(out.getPage(0).getSize()).toEqual({ width: 600, height: 800 });
    // No leftover temporary pictures.
    expect([...mockFiles.keys()].filter((k) => k.includes('picture-'))).toEqual([]);
  });

  it('says so when a text PDF cannot reach the limit', async () => {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < 30; i++) pdf.addPage().drawText(`Page ${i}`);
    mockFiles.set('in.pdf', await pdf.save());
    expect((await shrinkToTarget(doc, 300)).fits).toBe(false);
  });
});
