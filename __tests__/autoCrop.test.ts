// autoCrop.test.ts - The scan-flow side of page detection: a found page is straightened
// from the original photo (kept for later corner changes), no page or a failure keeps the
// whole photo, manual corners and "whole photo" re-crop from the original, badges, the
// settings switch, and the draft store deleting only files a page no longer uses.
import { applyDraftCrop, autoCropDraftPage, cropBadge, prepareDraftPages } from '../src/services/autoCrop';
import { useScanDraftStore } from '../src/store/scanDraftStore';
import type { Quad } from '../src/types/editor';
import type { DraftPage } from '../src/types/models';

// A synthetic 400 x 400 "photo": bright page on a dark table, read by the real detector.
const PAGE: Quad = [{ x: 80, y: 50 }, { x: 320, y: 60 }, { x: 310, y: 360 }, { x: 90, y: 350 }];
function photoPixels(withPage: boolean) {
  const w = 400;
  const h = 400;
  const data = new Uint8Array(w * h * 4);
  const inside = (x: number, y: number) => {
    let hit = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const a = PAGE[i];
      const b = PAGE[j];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
    }
    return hit;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = withPage && inside(x + 0.5, y + 0.5) ? 235 : 60;
      data.set([v, v, v, 255], (y * w + x) * 4);
    }
  }
  return { data, width: w, height: h, sourceWidth: w * 2, sourceHeight: h * 2 };
}

let mockPixels: ReturnType<typeof photoPixels> | Error = photoPixels(true);
const mockDeleted: string[] = [];
let mockFileCounter = 0;

jest.mock('../src/services/imageEditor', () => ({
  readSmallRgba: jest.fn(async () => {
    if (mockPixels instanceof Error) throw mockPixels;
    return mockPixels;
  }),
  straightenImage: jest.fn(async (_src: unknown, quad: Quad) => ({
    uri: `file:///edit/${++mockFileCounter}.jpg`,
    width: Math.round(quad[1].x - quad[0].x),
    height: Math.round(quad[3].y - quad[0].y),
  })),
}));
jest.mock('../src/services/storage', () => ({
  normalizeImages: jest.fn(async (uris: string[], onProgress?: (d: number, t: number) => void) =>
    uris.map((uri, i) => {
      onProgress?.(i + 1, uris.length);
      return { id: `p${i}`, uri: `${uri}.norm`, width: 800, height: 800 };
    }),
  ),
  draftPageFiles: (page: DraftPage) => {
    const original = page.crop?.original.uri;
    return original && original !== page.uri ? [page.uri, original] : [page.uri];
  },
  discardDraftFiles: (pages: DraftPage[]) =>
    pages.forEach((p) => {
      mockDeleted.push(p.uri);
      const o = p.crop?.original.uri;
      if (o && o !== p.uri) mockDeleted.push(o);
    }),
}));
jest.mock('../src/utils/paths', () => ({
  draftDir: () => ({}),
  ensureDir: (d: unknown) => d,
}));
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(_dir: unknown, name?: string) {
      this.uri = `file:///draft/${name ?? 'x'}`;
    }
    moveSync() {}
  },
}));
jest.mock('../src/utils/errors', () => ({ logError: jest.fn() }));

const photo = (): DraftPage => ({ id: 'a', uri: 'file:///draft/a.jpg', width: 800, height: 800 });

beforeEach(() => {
  mockPixels = photoPixels(true);
  mockDeleted.length = 0;
});

describe('autoCropDraftPage', () => {
  test('a found page is straightened and the original photo is kept', async () => {
    const page = await autoCropDraftPage(photo());
    expect(page.crop?.source).toBe('auto');
    expect(page.crop?.original).toEqual({ uri: 'file:///draft/a.jpg', width: 800, height: 800 });
    expect(page.uri).not.toBe('file:///draft/a.jpg');
    expect(page.uri.startsWith('file:///draft/')).toBe(true);
    // Corners are in ORIGINAL photo mockPixels (detection ran on a 400 px copy of 800 px).
    const tl = page.crop?.quad?.[0];
    expect(tl && Math.hypot(tl.x - 160, tl.y - 100)).toBeLessThan(12);
    expect(cropBadge(page)).toBe((page.crop?.confidence ?? 0) >= 0.6 ? 'found' : 'check');
  });

  test('no page found: whole photo, marked none', async () => {
    mockPixels = photoPixels(false);
    const page = await autoCropDraftPage(photo());
    expect(page.uri).toBe('file:///draft/a.jpg');
    expect(page.crop).toMatchObject({ quad: null, source: 'none' });
    expect(cropBadge(page)).toBe('none');
  });

  test('a failure never loses the capture', async () => {
    mockPixels = new Error('decode failed');
    const page = await autoCropDraftPage(photo());
    expect(page.uri).toBe('file:///draft/a.jpg');
    expect(page.crop?.source).toBe('none');
  });
});

describe('applyDraftCrop', () => {
  test('manual corners re-crop from the original, whole photo goes back to it', async () => {
    const auto = await autoCropDraftPage(photo());
    const quad: Quad = [{ x: 10, y: 10 }, { x: 700, y: 10 }, { x: 700, y: 600 }, { x: 10, y: 600 }];
    const manual = await applyDraftCrop(auto, quad, 'manual');
    expect(manual.crop?.original.uri).toBe('file:///draft/a.jpg');
    expect(manual).toMatchObject({ width: 690, height: 590 });
    expect(cropBadge(manual)).toBe('manual');
    const whole = await applyDraftCrop(manual, null, 'manual');
    expect(whole).toMatchObject({ uri: 'file:///draft/a.jpg', width: 800, height: 800 });
  });

  test('twisted corners are refused', async () => {
    const twisted: Quad = [{ x: 0, y: 0 }, { x: 800, y: 800 }, { x: 800, y: 0 }, { x: 0, y: 800 }];
    await expect(applyDraftCrop(photo(), twisted, 'manual')).rejects.toThrow();
  });

  test('ML Kit pages have no badge', () => {
    expect(cropBadge(photo())).toBeNull();
  });
});

describe('prepareDraftPages', () => {
  test('switch off: only normalized, no detection', async () => {
    const pages = await prepareDraftPages(['file:///x'], false);
    expect(pages[0].crop).toBeUndefined();
  });

  test('switch on: every page is checked and progress reaches the total', async () => {
    const progress: [number, number][] = [];
    const pages = await prepareDraftPages(['file:///x', 'file:///y'], true, (d, t) => progress.push([d, t]));
    expect(pages.every((p) => p.crop !== undefined)).toBe(true);
    expect(progress[progress.length - 1]).toEqual([4, 4]);
  });
});

describe('scanDraftStore.update', () => {
  test('deletes the old cropped file but keeps the original', async () => {
    const auto = await autoCropDraftPage(photo());
    useScanDraftStore.setState({ pages: [auto] });
    const whole = await applyDraftCrop(auto, null, 'manual');
    useScanDraftStore.getState().update(auto.id, whole);
    expect(mockDeleted).toEqual([auto.uri]);
    expect(useScanDraftStore.getState().pages[0].uri).toBe('file:///draft/a.jpg');
  });

  test('removing a cropped page deletes both files', async () => {
    const auto = await autoCropDraftPage(photo());
    useScanDraftStore.setState({ pages: [auto] });
    useScanDraftStore.getState().remove(auto.id);
    expect(mockDeleted.sort()).toEqual([auto.uri, 'file:///draft/a.jpg'].sort());
  });
});

test('the draft remembers its capture mode until it is cleared, so "Scan more" continues in it', () => {
  const store = useScanDraftStore.getState();
  store.begin({ mode: 'receipt' });
  store.add([photo()]);
  expect(useScanDraftStore.getState().mode).toBe('receipt');
  store.clear(false);
  expect(useScanDraftStore.getState().mode).toBe('document');
  store.begin({ mode: 'book' });
  store.begin();
  expect(useScanDraftStore.getState().mode).toBe('document');
});
