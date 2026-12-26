/**
 * @jest-environment node
 */
// scanModes.test.ts - ID card and book capture modes. The layout and fold search are pure;
// applyScanMode runs against the REAL Skia engine (CanvasKit, as in the web preview) with
// in-memory files, so the tests look at the pixels of the finished pages.
import CanvasKitInit from 'canvaskit-wasm/bin/full/canvaskit';
import { applyScanMode, findFold, idCardLayout, isSpread, SHEET } from '../src/services/scanModes';
import type { DraftPage } from '../src/types/models';

const mockFiles = new Map<string, Uint8Array>();
let mockSkia: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
let mockFail = false;

jest.mock('@shopify/react-native-skia', () => ({
  AlphaType: { Unpremul: 3 },
  ColorType: { RGBA_8888: 4 },
  FilterMode: { Nearest: 0, Linear: 1 },
  MipmapMode: { None: 0, Nearest: 1, Linear: 2 },
  ImageFormat: { JPEG: 3, PNG: 4 },
  PaintStyle: {},
  StrokeCap: {},
  StrokeJoin: {},
  get Skia() {
    if (mockFail) throw new Error('no graphics');
    return mockSkia;
  },
}));
jest.mock('expo-image-manipulator', () => ({ ImageManipulator: {}, SaveFormat: {} }));
jest.mock('../src/db/pages', () => ({}));
jest.mock('../src/services/storage', () => ({
  normalizeImages: jest.fn(),
  refreshThumbnail: jest.fn(),
  discardDraftFiles: (pages: { uri: string }[]) => pages.forEach((p) => mockFiles.delete(p.uri)),
}));
jest.mock('../src/utils/paths', () => ({
  draftDir: () => 'draft:/',
  editDir: () => 'edit:/',
  ensureDir: (d: string) => d,
  toFileUri: (u: string) => u,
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
    moveSync(dest: { uri: string }) {
      mockFiles.set(dest.uri, mockFiles.get(this.uri)!);
      mockFiles.delete(this.uri);
    }
  },
}));

type Rgb = [number, number, number];
const RED: Rgb = [200, 30, 30];
const BLUE: Rgb = [30, 30, 200];

beforeAll(async () => {
  const kit = await (CanvasKitInit as unknown as () => Promise<unknown>)();
  const { JsiSkApi } = jest.requireActual('@shopify/react-native-skia/lib/commonjs/skia/web/JsiSkia');
  mockSkia = JsiSkApi(kit);
  mockSkia.Data.fromURI = async (uri: string) => mockSkia.Data.fromBytes(mockFiles.get(uri)!);
});
beforeEach(() => {
  mockFiles.clear();
  mockFail = false;
});

/** Writes a photo made of vertical stripes [colour, share of the width]. */
function photo(id: string, width: number, height: number, stripes: [Rgb, number][]): DraftPage {
  const surface = mockSkia.Surface.Make(width, height);
  const canvas = surface.getCanvas();
  let x = 0;
  for (const [[r, g, b], share] of stripes) {
    const paint = mockSkia.Paint();
    paint.setColor(mockSkia.Color(`rgb(${r},${g},${b})`));
    canvas.drawRect(mockSkia.XYWHRect(x, 0, width * share, height), paint);
    x += width * share;
  }
  surface.flush();
  const uri = `draft://${id}.png`;
  mockFiles.set(uri, surface.makeImageSnapshot().encodeToBytes(4));
  return { id, uri, width, height };
}

/** Reads one pixel of a finished page. */
function pixel(page: DraftPage, x: number, y: number): number[] {
  const image = mockSkia.Image.MakeImageFromEncoded(mockSkia.Data.fromBytes(mockFiles.get(page.uri)!));
  expect([image.width(), image.height()]).toEqual([page.width, page.height]);
  const px = image.readPixels(Math.round(x), Math.round(y), { width: 1, height: 1, colorType: 4, alphaType: 3 });
  return Array.from(px as Uint8Array).slice(0, 3);
}
const near = (actual: number[], expected: number[]) =>
  actual.forEach((v, i) => expect(Math.abs(v - expected[i])).toBeLessThan(25));

describe('idCardLayout', () => {
  it('places both sides at real size, centred, without overlap', () => {
    const [front, back] = idCardLayout([{ width: 1712, height: 1080 }, { width: 1712, height: 1080 }]);
    expect(front).toMatchObject({ width: 856, height: 540, x: 622 });
    expect(back.y).toBeGreaterThan(front.y + front.height);
    expect(back.y + back.height).toBeLessThan(SHEET.height);
  });
  it('uses the passport size for squarer pages and keeps upright photos upright', () => {
    expect(idCardLayout([{ width: 1420, height: 1000 }])[0]).toMatchObject({ width: 1250, height: 880 });
    const upright = idCardLayout([{ width: 1080, height: 1712 }])[0];
    expect(upright.height).toBeGreaterThan(upright.width);
  });
});

describe('book helpers', () => {
  it('tells a spread from a single page', () => {
    expect(isSpread({ width: 1600, height: 1100 })).toBe(true);
    expect(isSpread({ width: 1000, height: 1400 })).toBe(false);
  });
  it('finds a dark fold off the centre and falls back to the middle', () => {
    const width = 200;
    const data = new Uint8Array(width * 100 * 4).fill(230);
    expect(findFold(data, width, 100)).toBe(0.5);
    for (let y = 0; y < 100; y++) for (let x = 88; x < 92; x++) data.fill(60, (y * width + x) * 4, (y * width + x) * 4 + 3);
    expect(findFold(data, width, 100)).toBeCloseTo(0.45, 1);
  });
});

describe('applyScanMode (real Skia)', () => {
  it('puts front and back on one white A4 sheet and frees the photos', async () => {
    const pages = [photo('front', 1712, 1080, [[RED, 1]]), photo('back', 1712, 1080, [[BLUE, 1]])];
    const out = await applyScanMode(pages, 'idCard', false);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ ...SHEET, mode: 'idCard' });
    near(pixel(out[0], SHEET.width / 2, SHEET.height * 0.25), RED);
    near(pixel(out[0], SHEET.width / 2, SHEET.height * 0.75), BLUE);
    near(pixel(out[0], SHEET.width / 2, SHEET.height / 2), [255, 255, 255]);
    expect([...mockFiles.keys()]).toEqual([out[0].uri]);
  });

  it('cuts a book photo at the fold, left page first, right page first for Urdu and Arabic', async () => {
    const spread = () => photo('book', 1600, 1000, [[RED, 0.44], [[0, 0, 0], 0.02], [BLUE, 0.54]]);
    const ltr = await applyScanMode([spread()], 'book', false);
    expect(ltr).toHaveLength(2);
    expect(Math.abs(ltr[0].width - 1600 * 0.45)).toBeLessThan(20);
    near(pixel(ltr[0], 100, 500), RED);
    near(pixel(ltr[1], ltr[1].width - 100, 500), BLUE);
    const rtl = await applyScanMode([spread()], 'book', true);
    near(pixel(rtl[0], rtl[0].width - 100, 500), BLUE);
  });

  it('keeps single pages and never loses photos when drawing fails', async () => {
    const single = photo('one', 1000, 1400, [[RED, 1]]);
    expect(await applyScanMode([single], 'book', false)).toEqual([single]);
    const pages = [photo('a', 800, 500, [[RED, 1]]), photo('b', 800, 500, [[BLUE, 1]])];
    mockFail = true;
    expect(await applyScanMode(pages, 'idCard', false)).toEqual(pages);
    expect(mockFiles.has(pages[0].uri) && mockFiles.has(pages[1].uri)).toBe(true);
  });
});
