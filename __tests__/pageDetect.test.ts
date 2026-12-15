// pageDetect.test.ts - Page edge detection on synthetic photos: a bright page on a dark
// table (straight, tilted, in perspective), a dark page on a light table, an empty photo
// and plain noise; plus the geometry helpers (corner order, page checks, scaling).
import {
  checkPageQuad,
  detectPage,
  detectPageAsync,
  MIN_CONFIDENCE,
  orderCorners,
  polygonArea,
  scaleQuad,
  type RgbaImage,
} from '../src/services/pageDetect';
import type { Point, Quad } from '../src/types/editor';

/** Deterministic pseudo-random numbers (so noise is the same on every run). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function inside(poly: readonly Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** A photo of `w` x `h` with `page` filled in `pageGrey` on a `tableGrey` background, plus noise. */
function photo(w: number, h: number, page: Quad | null, pageGrey: number, tableGrey: number, noise = 12): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  const rand = rng(42);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const base = page && inside(page, x + 0.5, y + 0.5) ? pageGrey : tableGrey;
      const v = base + (rand() - 0.5) * noise;
      const i = (y * w + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v * 0.95; // a slightly warm tint, like a real photo
      data[i + 3] = 255;
    }
  }
  return { data, width: w, height: h };
}

/** Largest distance between matching corners. */
const cornerError = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));

describe('geometry helpers', () => {
  test('orderCorners returns TL, TR, BR, BL whatever the input order', () => {
    const q = orderCorners([
      { x: 90, y: 95 },
      { x: 10, y: 5 },
      { x: 5, y: 90 },
      { x: 95, y: 10 },
    ]);
    expect(q).toEqual([
      { x: 10, y: 5 },
      { x: 95, y: 10 },
      { x: 90, y: 95 },
      { x: 5, y: 90 },
    ]);
  });

  test('polygonArea of a rectangle', () => {
    expect(polygonArea([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }])).toBe(12);
  });

  test('checkPageQuad rejects tiny, thin and twisted shapes', () => {
    const ok: Quad = [{ x: 10, y: 10 }, { x: 90, y: 12 }, { x: 88, y: 95 }, { x: 12, y: 92 }];
    expect(checkPageQuad(ok, 100, 100)).toBe('ok');
    const tiny: Quad = [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }, { x: 10, y: 30 }];
    expect(checkPageQuad(tiny, 100, 100)).toBe('tooSmall');
    const thin: Quad = [{ x: 0, y: 40 }, { x: 100, y: 40 }, { x: 100, y: 48 }, { x: 0, y: 48 }];
    expect(checkPageQuad(thin, 100, 100)).not.toBe('ok');
    const twisted: Quad = [{ x: 10, y: 10 }, { x: 90, y: 90 }, { x: 90, y: 10 }, { x: 10, y: 90 }];
    expect(checkPageQuad(twisted, 100, 100)).toBe('invalid');
  });

  test('scaleQuad maps corners between image sizes', () => {
    const q: Quad = [{ x: 10, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 40 }, { x: 10, y: 40 }];
    expect(scaleQuad(q, 100, 100, 200, 50)[2]).toEqual({ x: 60, y: 20 });
  });
});

describe('detectPage', () => {
  test('finds a straight bright page on a dark table', () => {
    const page: Quad = [{ x: 80, y: 50 }, { x: 320, y: 50 }, { x: 320, y: 360 }, { x: 80, y: 360 }];
    const r = detectPage(photo(400, 400, page, 235, 60));
    expect(r.found).toBe(true);
    expect(r.confidence).toBeGreaterThanOrEqual(MIN_CONFIDENCE);
    expect(cornerError(r.quad, page)).toBeLessThan(6);
  });

  test('finds a tilted page in perspective and reports corners in input pixels', () => {
    // 800 x 600 input: detection runs on a 480 px copy, corners must come back full size.
    const page: Quad = [{ x: 210, y: 90 }, { x: 610, y: 130 }, { x: 660, y: 520 }, { x: 150, y: 480 }];
    const r = detectPage(photo(800, 600, page, 220, 70));
    expect(r.found).toBe(true);
    expect(cornerError(r.quad, page)).toBeLessThan(10);
  });

  test('finds a dark page on a light table', () => {
    const page: Quad = [{ x: 60, y: 70 }, { x: 330, y: 60 }, { x: 340, y: 350 }, { x: 70, y: 340 }];
    const r = detectPage(photo(400, 400, page, 50, 210));
    expect(r.found).toBe(true);
    expect(cornerError(r.quad, page)).toBeLessThan(8);
  });

  test('finds a page with text lines on a grainy table', () => {
    const page: Quad = [{ x: 90, y: 60 }, { x: 330, y: 75 }, { x: 315, y: 380 }, { x: 70, y: 365 }];
    const img = photo(400, 420, page, 230, 90, 50);
    // Dark "text" lines inside the page, kept away from its edges.
    for (let line = 0; line < 12; line++) {
      const y = 110 + line * 20;
      for (let yy = y; yy < y + 6; yy++) {
        for (let x = 120; x < 280; x++) {
          const i = (yy * 400 + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 40;
        }
      }
    }
    const r = detectPage(img);
    expect(r.found).toBe(true);
    expect(cornerError(r.quad, page)).toBeLessThan(8);
  });

  test('an empty photo or plain noise gives the whole image, not a page', () => {
    for (const img of [photo(300, 400, null, 0, 128, 4), photo(300, 400, null, 0, 128, 120)]) {
      const r = detectPage(img);
      expect(r.found).toBe(false);
      expect(r.quad).toEqual([
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 300, y: 400 },
        { x: 0, y: 400 },
      ]);
    }
  });

  test('a page that is too small is ignored', () => {
    const page: Quad = [{ x: 150, y: 150 }, { x: 230, y: 150 }, { x: 230, y: 250 }, { x: 150, y: 250 }];
    expect(detectPage(photo(400, 400, page, 235, 60)).found).toBe(false);
  });

  test('broken input (too small, short buffer) never throws', () => {
    expect(detectPage({ data: new Uint8Array(4 * 8 * 8), width: 8, height: 8 }).found).toBe(false);
    expect(detectPage({ data: new Uint8Array(10), width: 100, height: 100 }).found).toBe(false);
  });

  test('detectPageAsync gives the same result as detectPage', async () => {
    const page: Quad = [{ x: 80, y: 50 }, { x: 320, y: 60 }, { x: 310, y: 360 }, { x: 90, y: 350 }];
    const img = photo(400, 400, page, 235, 60);
    await expect(detectPageAsync(img)).resolves.toEqual(detectPage(img));
  });
});
