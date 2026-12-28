// smartErase.ts - Fills brushed-over areas from the paper around them (pure math, no AI, no
// native calls). It works on a small copy of the page (imageEditor.eraseMarks draws the
// result back at full size, only below the brush strokes):
//   1. a coarse grid stores the empty background of every small area, without the text in it
//   2. grid cells below the brush are filled from their neighbours, so light and shadows
//      continue across the gap
//   3. the brushed pixels start from that grid and are smoothed against the untouched
//      pixels at the edge, so no border shows. Print at the edge is left out, not smeared in
// It cannot bring back lines, text or patterns that were below the brush.
import type { Point } from '../types/editor';
import { pause } from '../utils/pause';

export type Rgba = { data: Uint8Array; width: number; height: number };
/** A brush stroke in pixels of the small copy; `width` is the full thickness. */
export type Brush = { width: number; points: Point[] };

/** Long edge of the small copy. */
export const ERASE_EDGE = 1000;
const CELL = 12;
/** Cells looked at around the brushed area. */
const RING = 6;
/** Edge pixels further than this from the paper colour are print, not paper. */
const PRINT_STEP = 26;
/** Upper limit for the smoothing work, so slow phones stay usable. */
const SMOOTH_BUDGET = 5_000_000;

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Marks every pixel below the strokes (round brush). */
export function brushMask(brushes: Brush[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const { points, width: thickness } of brushes) {
    const r = thickness / 2;
    points.forEach((b, i) => {
      const a = points[Math.max(0, i - 1)];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = dx * dx + dy * dy;
      const x1 = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x) + r));
      const y1 = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y) + r));
      for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y) - r)); y <= y1; y++) {
        for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x) - r)); x <= x1; x++) {
          // Distance from the pixel to the line between the two points.
          const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / length));
          const ex = a.x + t * dx - x;
          const ey = a.y + t * dy - y;
          if (ex * ex + ey * ey <= r * r) mask[y * width + x] = 1;
        }
      }
    });
  }
  return mask;
}

/** Value that `share` of the counted pixels stay below. */
function percentile(counts: Uint32Array, total: number, share: number): number {
  let seen = 0;
  for (let v = 0; v < 256; v++) if ((seen += counts[v]) >= total * share) return v;
  return 255;
}

type Grid = { x0: number; y0: number; w: number; h: number; rgb: Float32Array };

/** Background colour per cell for the cells [cx0..cx1] x [cy0..cy1]; null = no paper to learn from. */
function backgroundGrid(img: Rgba, mask: Uint8Array, cx0: number, cy0: number, cx1: number, cy1: number): Grid | null {
  const w = cx1 - cx0 + 1;
  const h = cy1 - cy0 + 1;
  const rgb = new Float32Array(w * h * 3);
  const known = new Uint8Array(w * h);
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      const counts = [0, 1, 2, 3].map(() => new Uint32Array(256)); // r, g, b, luma
      let total = 0;
      let all = 0;
      for (let y = (cy0 + cy) * CELL; y < Math.min(img.height, (cy0 + cy + 1) * CELL); y++) {
        for (let x = (cx0 + cx) * CELL; x < Math.min(img.width, (cx0 + cx + 1) * CELL); x++) {
          all++;
          if (mask[y * img.width + x]) continue;
          const i = (y * img.width + x) * 4;
          for (let c = 0; c < 3; c++) counts[c][img.data[i + c]]++;
          counts[3][Math.round(luma(img.data[i], img.data[i + 1], img.data[i + 2]))]++;
          total++;
        }
      }
      if (total === 0 || total < all * 0.25) continue;
      // Bright paper with dark print, or a dark board with bright writing.
      const share = percentile(counts[3], total, 0.5) >= 96 ? 0.65 : 0.35;
      for (let c = 0; c < 3; c++) rgb[(cy * w + cx) * 3 + c] = percentile(counts[c], total, share);
      known[cy * w + cx] = 1;
    }
  }

  // A cell full of ink (a thick line, a logo) differs from most cells around it: leave it out.
  const level = (i: number) => luma(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
  const usable = known.slice();
  for (let cy = 0; cy < h; cy++) {
    for (let cx = 0; cx < w; cx++) {
      if (!known[cy * w + cx]) continue;
      const near: number[] = [];
      for (let y = Math.max(0, cy - 3); y <= Math.min(h - 1, cy + 3); y++) {
        for (let x = Math.max(0, cx - 3); x <= Math.min(w - 1, cx + 3); x++) if (known[y * w + x]) near.push(level(y * w + x));
      }
      near.sort((a, b) => a - b);
      if (Math.abs(near[near.length >> 1] - level(cy * w + cx)) > 45) usable[cy * w + cx] = 0;
    }
  }
  if (!usable.includes(1)) return null;

  // Fill the empty cells ring by ring from their neighbours, then even them out.
  const filled = usable.slice();
  const empty: number[] = [];
  usable.forEach((u, i) => {
    if (!u) empty.push(i);
  });
  const average = (i: number, from: Uint8Array | null): number[] | null => {
    const cx = i % w;
    const cy = (i / w) | 0;
    const sum = [0, 0, 0];
    let n = 0;
    for (const [x, y] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
      if (x < 0 || y < 0 || x >= w || y >= h || (from && !from[y * w + x])) continue;
      for (let c = 0; c < 3; c++) sum[c] += rgb[(y * w + x) * 3 + c];
      n++;
    }
    return n === 0 ? null : sum.map((v) => v / n);
  };
  let open = empty;
  while (open.length > 0) {
    const ring = open.map((i) => ({ i, value: average(i, filled) }));
    for (const { i, value } of ring) {
      if (!value) continue;
      rgb.set(value, i * 3);
      filled[i] = 1;
    }
    open = open.filter((i) => !filled[i]);
  }
  for (let round = 0; round < 60; round++) for (const i of empty) rgb.set(average(i, null) ?? [], i * 3);
  return { x0: cx0, y0: cy0, w, h, rgb };
}

/**
 * Returns a copy of the picture with the brushed pixels filled, or null when the brush
 * covers so much that there is no paper left to copy from.
 */
export async function fillBrushed(img: Rgba, brushes: Brush[]): Promise<Uint8Array | null> {
  const { width, height } = img;
  const mask = brushMask(brushes, width, height);
  const out = img.data.slice();
  const pixels: number[] = [];
  let [minX, minY, maxX, maxY] = [width, height, -1, -1];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    pixels.push(i);
    const x = i % width;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, (i / width) | 0);
    maxY = Math.max(maxY, (i / width) | 0);
  }
  if (pixels.length === 0) return out;
  await pause();

  const lastX = Math.floor((width - 1) / CELL);
  const lastY = Math.floor((height - 1) / CELL);
  const cell = (v: number) => Math.floor(v / CELL);
  const grid =
    backgroundGrid(
      img,
      mask,
      Math.max(0, cell(minX) - RING),
      Math.max(0, cell(minY) - RING),
      Math.min(lastX, cell(maxX) + RING),
      Math.min(lastY, cell(maxY) + RING),
    ) ?? backgroundGrid(img, mask, 0, 0, lastX, lastY);
  if (!grid) return null;
  await pause();

  /** Background at a pixel: the grid, blended between cell centres. */
  const paper = (x: number, y: number, c: number): number => {
    const gx = Math.min(grid.w - 1, Math.max(0, (x + 0.5) / CELL - 0.5 - grid.x0));
    const gy = Math.min(grid.h - 1, Math.max(0, (y + 0.5) / CELL - 0.5 - grid.y0));
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(grid.w - 1, x0 + 1);
    const y1 = Math.min(grid.h - 1, y0 + 1);
    const v = (cx: number, cy: number) => grid.rgb[(cy * grid.w + cx) * 3 + c];
    const top = v(x0, y0) + (v(x1, y0) - v(x0, y0)) * (gx - x0);
    const bottom = v(x0, y1) + (v(x1, y1) - v(x0, y1)) * (gx - x0);
    return top + (bottom - top) * (gy - y0);
  };

  // Work in floats: whole numbers would stop the smoothing too early.
  const value = new Float32Array(width * height * 3);
  const ready = mask.slice(); // pixels that may be averaged: brushed ones and clean paper at the edge
  for (const i of pixels) for (let c = 0; c < 3; c++) value[i * 3 + c] = paper(i % width, (i / width) | 0, c);
  const around = (i: number): number[] => {
    const x = i % width;
    const list: number[] = [];
    if (x > 0) list.push(i - 1);
    if (x < width - 1) list.push(i + 1);
    if (i >= width) list.push(i - width);
    if (i < width * (height - 1)) list.push(i + width);
    return list;
  };
  for (const i of pixels) {
    for (const n of around(i)) {
      if (ready[n]) continue;
      const clean = [0, 1, 2].every((c) => Math.abs(img.data[n * 4 + c] - paper(n % width, (n / width) | 0, c)) <= PRINT_STEP);
      if (!clean) continue;
      for (let c = 0; c < 3; c++) value[n * 3 + c] = img.data[n * 4 + c];
      ready[n] = 1;
    }
  }
  const rounds = Math.max(6, Math.min(60, Math.floor(SMOOTH_BUDGET / (pixels.length * 12))));
  let last = Date.now();
  for (let round = 0; round < rounds; round++) {
    for (const i of pixels) {
      const x = i % width;
      let [r, g, b, n] = [0, 0, 0, 0];
      const add = (j: number) => {
        if (!ready[j]) return;
        r += value[j * 3];
        g += value[j * 3 + 1];
        b += value[j * 3 + 2];
        n++;
      };
      if (x > 0) add(i - 1);
      if (x < width - 1) add(i + 1);
      if (i >= width) add(i - width);
      if (i < width * (height - 1)) add(i + width);
      if (n === 0) continue;
      value[i * 3] = r / n;
      value[i * 3 + 1] = g / n;
      value[i * 3 + 2] = b / n;
    }
    if (Date.now() - last > 30) {
      await pause();
      last = Date.now();
    }
  }
  for (const i of pixels) for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(value[i * 3 + c]);
  return out;
}
