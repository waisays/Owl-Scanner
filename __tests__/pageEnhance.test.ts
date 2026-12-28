/**
 * @jest-environment node
 */
// pageEnhance.test.ts - Smart erase and the page looks. Runs the real services against the
// REAL Skia engine (CanvasKit) with in-memory files and checks pixels of finished pages.
import CanvasKitInit from 'canvaskit-wasm/bin/full/canvaskit';
import * as pagesRepo from '../src/db/pages';
import { autoPlan } from '../src/services/evenLight';
import { applyLookToPages, eraseMarks, filterImage, filterPreview } from '../src/services/imageEditor';
import { PAGE_FILTERS } from '../src/services/imageFilters';
import { brushMask, fillBrushed } from '../src/services/smartErase';
import type { Stroke } from '../src/types/editor';
import type { Page } from '../src/types/models';

jest.setTimeout(30000); // full-size pictures, drawn without a graphics card

const mockFiles = new Map<string, Uint8Array>();
let mockSkia: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any

jest.mock('@shopify/react-native-skia', () => ({
  AlphaType: { Opaque: 1, Unpremul: 3 },
  BlendMode: { ColorDodge: 18 },
  BlurStyle: { Normal: 0 },
  ColorType: { RGBA_8888: 4 },
  FilterMode: { Nearest: 0, Linear: 1 },
  MipmapMode: { None: 0, Nearest: 1, Linear: 2 },
  ImageFormat: { JPEG: 3, PNG: 4 },
  PaintStyle: { Fill: 0, Stroke: 1 },
  StrokeCap: { Butt: 0, Round: 1 },
  StrokeJoin: { Miter: 0, Round: 1 },
  TileMode: { Clamp: 0 },
  get Skia() {
    return mockSkia;
  },
}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock('../src/db/pages', () => ({ updatePageImage: jest.fn(async () => undefined) }));
jest.mock('../src/services/storage', () => ({ refreshThumbnail: jest.fn(async () => undefined) }));
jest.mock('../src/utils/paths', () => ({
  documentDir: () => 'doc:/',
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
    create() {}
    writeSync(b: Uint8Array) {
      mockFiles.set(this.uri, b);
    }
    copySync(dest: { uri: string }) {
      mockFiles.set(dest.uri, mockFiles.get(this.uri)!);
    }
  },
}));

const W = 1200;
const H = 1600;
type Rgb = [number, number, number];

beforeAll(async () => {
  const kit = await (CanvasKitInit as unknown as () => Promise<unknown>)();
  const { JsiSkApi } = jest.requireActual('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia');
  mockSkia = JsiSkApi(kit);
  mockSkia.Data.fromURI = async (uri: string) => mockSkia.Data.fromBytes(mockFiles.get(uri)!);
});
beforeEach(() => {
  mockFiles.clear();
  jest.clearAllMocks();
});

/** Stores a picture made pixel by pixel. */
function picture(name: string, at: (x: number, y: number) => Rgb, width = W, height = H) {
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  const image = mockSkia.Image.MakeImage({ width, height, colorType: 4, alphaType: 1 }, mockSkia.Data.fromBytes(data), width * 4);
  const uri = `src:/${name}.png`;
  mockFiles.set(uri, image.encodeToBytes(4));
  return { uri, width, height };
}
/** Pixel reader for a finished picture. */
function pixels(uri: string) {
  const image = mockSkia.Image.MakeImageFromEncoded(mockSkia.Data.fromBytes(mockFiles.get(uri)!));
  const [w, h] = [image.width(), image.height()];
  const data = image.readPixels(0, 0, { width: w, height: h, colorType: 4, alphaType: 3 }) as Uint8Array;
  return (x: number, y: number) => Array.from(data.slice((y * w + x) * 4, (y * w + x) * 4 + 3)) as Rgb;
}
const far = (a: Rgb, b: Rgb) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

// Warm paper that gets darker to the right, with printed lines every 60 px.
const paper = (x: number): Rgb => [240 - x * 0.06, 232 - x * 0.06, 214 - x * 0.06];
const isPrint = (x: number, y: number) => y % 60 < 8 && x % 26 < 16 && x > 100 && x < 1100;
const inStain = (x: number, y: number) => (x - 600) ** 2 + (y - 830) ** 2 < 45 ** 2;
const page = (x: number, y: number): Rgb => (inStain(x, y) ? [150, 60, 40] : isPrint(x, y) ? [40, 40, 45] : paper(x));
const stroke = (width: number, ...points: [number, number][]): Stroke => ({
  id: 's',
  tool: 'fill',
  color: 'accent',
  width,
  points: points.map(([x, y]) => ({ x, y })),
});

describe('smart erase', () => {
  it('replaces a stain with the paper around it and leaves everything else alone', async () => {
    const src = picture('stain', page);
    const out = await eraseMarks(src, [stroke(110, [600, 830])]);
    expect(out).toMatchObject({ width: W, height: H });
    const [before, after] = [pixels(src.uri), pixels(out.uri)];
    // Inside: paper with the same light as beside it, no trace of the stain or of the print.
    for (let y = 786; y < 875; y += 4) for (let x = 556; x < 645; x += 4) if (inStain(x, y)) expect(far(after(x, y), paper(x))).toBeLessThan(9);
    // Outside the brush: print and paper as before (JPEG changes them a little).
    expect(far(after(110, 843), before(110, 843))).toBeLessThan(25);
    expect(after(110, 843)[0]).toBeLessThan(80);
    for (const [x, y] of [[300, 760], [1000, 815], [600, 910]]) expect(far(after(x, y), before(x, y))).toBeLessThan(8);
    expect(mockFiles.has(src.uri)).toBe(true); // Undo needs it
  });

  it('removes handwriting next to print without smearing the print into the gap', async () => {
    const pen = (x: number, y: number) => Math.abs(y - (990 + 12 * Math.sin(x / 15))) < 3 && x > 300 && x < 700;
    const src = picture('pen', (x, y) => (pen(x, y) ? [30, 50, 190] : page(x, y)));
    const out = pixels((await eraseMarks(src, [stroke(50, [295, 992], [500, 992], [705, 992])])).uri);
    for (let x = 310; x < 690; x += 7) for (let y = 978; y < 1006; y += 4) expect(far(out(x, y), paper(x))).toBeLessThan(10);
    expect(out(318, 1024)[0]).toBeLessThan(90); // the line below is still there
  });

  it('works on dark boards too', async () => {
    const src = picture('board', (x, y) => (y > 700 && y < 760 && x > 400 && x < 700 ? [240, 240, 240] : [30, 60, 45]));
    const out = pixels((await eraseMarks(src, [stroke(130, [380, 730], [720, 730])])).uri);
    expect(far(out(550, 730), [30, 60, 45])).toBeLessThan(8);
  });

  it('refuses when no paper is left and does nothing without strokes', async () => {
    const src = picture('full', page, 300, 400);
    await expect(eraseMarks(src, [stroke(2000, [150, 200])])).rejects.toMatchObject({ key: 'errors.eraseTooLarge' });
    expect(await eraseMarks(src, [])).toBe(src);
  });

  it('marks round brushes and clips them at the page edge', async () => {
    const mask = brushMask([{ width: 10, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }] }], 30, 30);
    expect([mask[0], mask[4 * 30 + 10], mask[7 * 30 + 10], mask[27]]).toEqual([1, 1, 0, 0]);
    const plain = new Uint8Array(30 * 30 * 4).fill(200);
    expect(await fillBrushed({ data: plain, width: 30, height: 30 }, [])).toEqual(plain);
  });
});

describe('looks', () => {
  // Left half in good light, right half in shadow; faded print and a blue stamp in both.
  const shadow = (x: number) => (x < 600 ? 1 : 0.62);
  const photo = (x: number, y: number): Rgb => {
    const base: Rgb = y % 60 < 8 && x % 26 < 16 ? [120, 118, 112] : y > 700 && y < 740 && x % 600 > 280 && x % 600 < 330 ? [90, 110, 190] : [226, 220, 205];
    return base.map((v) => v * shadow(x)) as Rgb;
  };

  it('even light: same white on both sides, colours stay', async () => {
    const out = pixels((await filterImage(picture('p', photo), 'evenLight')).uri);
    for (const x of [200, 1000]) expect(Math.min(...out(x, 760))).toBeGreaterThan(245);
    for (const x of [310, 910]) {
      const [r, , b] = out(x, 730);
      expect(b - r).toBeGreaterThan(60);
    }
  });

  it('auto: white paper, darker and sharper print, colours stay', async () => {
    const src = picture('p', photo);
    const plain = pixels((await filterImage(src, 'evenLight')).uri);
    const out = pixels((await filterImage(src, 'auto')).uri);
    for (const x of [200, 1000]) {
      expect(Math.min(...out(x, 760))).toBeGreaterThan(245);
    }
    for (const x of [268, 996]) expect(out(x, 844)[0]).toBeLessThan(plain(x, 844)[0] - 25);
    expect(out(310, 730)[2] - out(310, 730)[0]).toBeGreaterThan(60);
  });

  it('auto sharpens an edge without changing flat areas', async () => {
    // A photo (no paper): two colours and a soft edge between them.
    const soft = (x: number, y: number): Rgb => {
      const t = Math.min(1, Math.max(0, (x - 597) / 6));
      return [200 - 170 * t, 90 - 60 * t, 20 + (y > 800 ? 200 : 0)];
    };
    const src = picture('soft', soft);
    const before = pixels(src.uri);
    const out = pixels((await filterImage(src, 'auto')).uri);
    expect(far(out(200, 300), out(400, 500))).toBeLessThan(4);
    const slope = (p: typeof out) => p(598, 300)[0] - p(602, 300)[0];
    expect(slope(out)).toBeGreaterThan(slope(before) * 1.15);
  });

  it('auto keeps the light of photos and does not blow up blank pages', () => {
    const fill = (at: (x: number, y: number) => number[]) => {
      const d = new Uint8Array(240 * 240 * 4).fill(255);
      for (let y = 0; y < 240; y++) for (let x = 0; x < 240; x++) d.set(at(x, y), (y * 240 + x) * 4);
      return autoPlan(d, 240, 240);
    };
    expect(fill((x, y) => [x, y, 120]).light).toBeNull(); // colourful
    expect(fill(() => [25, 25, 30]).light).toBeNull(); // dark
    const blank = fill(() => [230, 225, 215]);
    expect(blank.light).not.toBeNull();
    expect(blank.matrix[0]).toBeLessThan(1.2);
    const dull = fill((x) => (x % 80 < 40 ? [90, 60, 40] : [150, 100, 60]));
    expect(dull.light).toBeNull();
    expect(dull.matrix[0]).toBeGreaterThan(1.2);
  });

  it('every look gives a picture and a preview', async () => {
    const src = picture('small', photo, 700, 500);
    for (const look of PAGE_FILTERS) {
      const out = await filterImage(src, look);
      expect(out).toMatchObject({ width: 700, height: 500 });
      expect(await filterPreview(src, look)).toMatch(/^data:image\/jpeg;base64,.{100}/);
    }
  });
});

describe('look for all pages', () => {
  const stored = (id: string, uri: string, over: Partial<Page> = {}) =>
    ({ id, documentId: 'd', position: 1, imageUri: uri, originalUri: uri, width: 300, height: 400, filter: 'original', ocrText: 'old', ...over }) as Page;

  it('changes pages, keeps captures, skips finished ones and survives a broken page', async () => {
    const a = picture('a', page, 300, 400).uri;
    const b = picture('b', page, 300, 400).uri;
    const bEdited = picture('b2', page, 300, 400).uri;
    mockFiles.set('src:/broken', new Uint8Array([1, 2, 3]));
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const steps: string[] = [];
    const failed = await applyLookToPages(
      [stored('a', a), stored('done', a, { filter: 'auto' }), stored('x', 'src:/broken'), stored('b', bEdited, { originalUri: b, filter: 'vivid' })],
      'auto',
      (done, total) => steps.push(`${done}/${total}`),
    );
    expect(failed).toBe(1);
    expect(steps).toEqual(['0/3', '1/3', '2/3']);
    const calls = (pagesRepo.updatePageImage as jest.Mock).mock.calls;
    expect(calls.map((c) => [c[0], c[4]])).toEqual([['a', 'auto'], ['b', 'auto']]);
    for (const c of calls) expect(mockFiles.has(c[1])).toBe(true);
    // Captures stay, the replaced edit and all temporary files are gone.
    expect(mockFiles.has(a) && mockFiles.has(b)).toBe(true);
    expect(mockFiles.has(bEdited)).toBe(false);
    expect([...mockFiles.keys()].filter((k) => k.startsWith('edit:'))).toHaveLength(0);
  });
});
