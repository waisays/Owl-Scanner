/**
 * @jest-environment node
 */
// redact.test.ts - The Redact tool must REMOVE content, not hide it. Runs the real services
// against the REAL Skia engine (CanvasKit) and real pdf-lib with in-memory files, then looks
// at the finished PDF: its bytes, every object in it and the pixels of its pictures.
import CanvasKitInit from 'canvaskit-wasm/bin/full/canvaskit';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from '@cantoo/pdf-lib';
import { buildRedactedPdf, coverAt, coverFromDrag, coverPixels, type Cover, type RedactPage } from '../src/services/redact';

const mockFiles = new Map<string, Uint8Array>();
let mockSkia: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any

jest.mock('@shopify/react-native-skia', () => ({
  AlphaType: { Opaque: 1, Unpremul: 3 },
  BlendMode: {},
  ColorType: { RGBA_8888: 4 },
  FilterMode: { Nearest: 0, Linear: 1 },
  MipmapMode: { None: 0, Nearest: 1, Linear: 2 },
  ImageFormat: { JPEG: 3, PNG: 4 },
  PaintStyle: {},
  StrokeCap: {},
  StrokeJoin: {},
  get Skia() {
    return mockSkia;
  },
}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock('../src/db/pages', () => ({}));
jest.mock('../src/services/storage', () => ({}));
jest.mock('../src/services/pdf', () => ({ exportDir: () => 'export:/', safeFileName: (n: string, e: string) => `${n}.${e}` }));
jest.mock('../src/utils/paths', () => ({
  editDir: () => 'edit:/',
  ensureDir: (d: string) => d,
  toFileUri: (u: string) => u,
  deleteFileQuietly: (u: string) => mockFiles.delete(u),
}));
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(dir: string, name?: string) {
      this.uri = name ? `${dir}/${name}` : dir;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {}
    delete() {
      mockFiles.delete(this.uri);
    }
    writeSync(b: Uint8Array) {
      mockFiles.set(this.uri, b);
    }
    async bytes() {
      return mockFiles.get(this.uri)!;
    }
  },
}));

const SECRET = 'SECRET-4711';
const W = 400;
const H = 600;

beforeAll(async () => {
  const kit = await (CanvasKitInit as unknown as () => Promise<unknown>)();
  const { JsiSkApi } = jest.requireActual('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia');
  mockSkia = JsiSkApi(kit);
  mockSkia.Data.fromURI = async (uri: string) => mockSkia.Data.fromBytes(mockFiles.get(uri)!);
});
beforeEach(() => mockFiles.clear());

/** A white page with a red "secret" area at (100, 150) 120 x 40; the secret also sits in a JPEG comment. */
function page(name: string): RedactPage {
  const surface = mockSkia.Surface.Make(W, H);
  const canvas = surface.getCanvas();
  canvas.clear(mockSkia.Color('white'));
  const paint = mockSkia.Paint();
  paint.setColor(mockSkia.Color('rgb(220,20,20)'));
  canvas.drawRect(mockSkia.XYWHRect(100, 150, 120, 40), paint);
  surface.flush();
  const jpeg = Buffer.from(surface.makeImageSnapshot().encodeToBytes(3, 95));
  const text = Buffer.from(SECRET);
  const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0, text.length + 2]), text]);
  const uri = `page:/${name}.jpg`;
  mockFiles.set(uri, new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), comment, jpeg.subarray(2)])));
  return { uri, width: W, height: H, pageWidth: 595.28, pageHeight: 892.92 };
}
const secretArea: Cover = { x: 100 / W, y: 150 / H, width: 120 / W, height: 40 / H };

async function read(uri: string) {
  const bytes = mockFiles.get(uri)!;
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  const objects = pdf.context.enumerateIndirectObjects().map(([, o]) => o);
  const pictures = objects.filter(
    (o): o is PDFRawStream => o instanceof PDFRawStream && o.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'),
  );
  return { bytes, pdf, objects, pictures };
}
function pixels(jpeg: Uint8Array) {
  const image = mockSkia.Image.MakeImageFromEncoded(mockSkia.Data.fromBytes(jpeg));
  const data = image.readPixels(0, 0, { width: image.width(), height: image.height(), colorType: 4, alphaType: 3 }) as Uint8Array;
  return (x: number, y: number) => Array.from(data.slice((y * image.width() + x) * 4, (y * image.width() + x) * 4 + 3));
}

describe('covers', () => {
  it('come from drags in any direction, stay on the page and ignore taps', () => {
    const c = coverFromDrag({ x: 0.8, y: 0.5 }, { x: 0.2, y: -3 })!;
    expect(c.x).toBeCloseTo(0.2);
    expect(c.y).toBe(0);
    expect(c.width).toBeCloseTo(0.6);
    expect(c.height).toBeCloseTo(0.5);
    expect(coverFromDrag({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.9 })).toBeNull();
    expect(coverAt([secretArea, c], { x: 0.3, y: 0.27 })).toBe(1);
    expect(coverAt([secretArea], { x: 0.9, y: 0.9 })).toBe(-1);
  });

  it('are rounded outwards to whole pixels inside the page', () => {
    expect(coverPixels({ x: 0.1001, y: 0.1001, width: 0.1, height: 0.1 }, 100, 100)).toEqual({ x: 8, y: 8, width: 15, height: 15 });
    expect(coverPixels({ x: 0, y: 0, width: 1, height: 1 }, 100, 50)).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });
});

describe('buildRedactedPdf', () => {
  it('leaves nothing of the covered area in the file, only new pictures', async () => {
    const pages = [page('a'), page('b')];
    expect(Buffer.from(mockFiles.get(pages[0].uri)!).includes(SECRET)).toBe(true);
    const uri = await buildRedactedPdf(2, async (i) => pages[i], { 0: [secretArea] }, 'Copy');
    const { bytes, pdf, objects, pictures } = await read(uri);

    // Pixels: solid black over the secret, the rest of the page and other pages unchanged.
    expect(pictures).toHaveLength(2);
    const [first, second] = pictures.map((p) => pixels(p.contents));
    for (let y = 150; y < 190; y++) for (let x = 100; x < 220; x++) expect(Math.max(...first(x, y))).toBeLessThan(12);
    expect(Math.min(...first(300, 400))).toBeGreaterThan(245);
    expect(second(160, 170)[0]).toBeGreaterThan(200);

    // Bytes: the secret is nowhere, neither plain nor inside a compressed stream.
    const streams = objects.filter((o): o is PDFRawStream => o instanceof PDFRawStream && !pictures.includes(o));
    const all = [bytes, ...pictures.map((p) => p.contents), ...streams.map((s) => decodePDFRawStream(s).decode())];
    for (const part of all) expect(Buffer.from(part).includes(SECRET)).toBe(false);

    // Objects: no text, fonts, details, notes, forms or attachments of any kind.
    const content = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')).join('\n');
    expect(content).not.toMatch(/\b(BT|Tj|TJ)\b/);
    expect(pdf.context.trailerInfo.Info).toBeUndefined();
    expect(pdf.getTitle()).toBeUndefined();
    const keys = new Set<string>();
    for (const o of objects) {
      const dict = o instanceof PDFStream ? o.dict : o;
      if (dict instanceof PDFDict) dict.keys().forEach((k) => keys.add(k.asString()));
    }
    for (const k of ['/Metadata', '/AcroForm', '/Names', '/EmbeddedFiles', '/PieceInfo', '/Outlines', '/StructTreeRoot']) {
      expect([...keys]).not.toContain(k);
    }
    for (const p of pdf.getPages()) expect(p.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict)?.keys() ?? []).toHaveLength(0);
    for (const p of pdf.getPages()) expect(p.node.Annots()?.size() ?? 0).toBe(0); // pdf-lib adds an empty list
    expect(pdf.getPages()[0].getSize()).toEqual({ width: 595.28, height: 892.92 });

    // The source is untouched, and no half-finished picture stays behind.
    expect(mockFiles.has(pages[0].uri)).toBe(true);
    expect([...mockFiles.keys()].filter((k) => k.startsWith('edit:'))).toHaveLength(0);
  });

  it('writes no file when a page fails, a cover has no page or nothing is covered', async () => {
    const good = page('a');
    const failing = async (i: number) => {
      if (i === 1) throw new Error('cannot draw');
      return good;
    };
    await expect(buildRedactedPdf(2, failing, { 0: [secretArea] }, 'x')).rejects.toMatchObject({ key: 'errors.pdfExport' });
    await expect(buildRedactedPdf(1, async () => good, { 3: [secretArea] }, 'x')).rejects.toBeTruthy();
    await expect(buildRedactedPdf(1, async () => good, { 0: [] }, 'x')).rejects.toBeTruthy();
    // The picture on disk has another size than the one the boxes were drawn on.
    await expect(buildRedactedPdf(1, async () => ({ ...good, width: H, height: W }), { 0: [secretArea] }, 'x')).rejects.toBeTruthy();
    expect([...mockFiles.keys()].filter((k) => k.startsWith('export:'))).toHaveLength(0);
  });
});
