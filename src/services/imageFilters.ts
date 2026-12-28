// imageFilters.ts - Pure math for the page editor (no native calls, easy to reason about):
//   - FILTER_MATRICES: 4x5 colour matrices for the simple page looks (used by Skia ColorFilter);
//     looks that measure the page first are in evenLight.ts
//   - perspective helpers: the homography that maps a tilted page quad onto a flat
//     rectangle, plus the size of that rectangle
//   - fitContain: where an image lands when drawn "contain" inside a box
import type { PageFilter } from '../types/models';
import type { Point, Quad } from '../types/editor';
import type { MeasuredLook } from './evenLight';

/** Order in which the looks are offered in the editor. */
export const PAGE_FILTERS: readonly PageFilter[] = [
  'original', 'auto', 'evenLight', 'enhance', 'grayscale', 'blackWhite', 'vivid', 'receipt', 'whiteboard',
];

// Skia colour matrices are row-major 4x5: [R G B A translate] per output channel, with
// the translate column in the 0..1 range.
const IDENTITY = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

// Rec. 601 luma weights.
const LR = 0.299;
const LG = 0.587;
const LB = 0.114;

/** Contrast c around mid-grey plus a brightness lift b, on every colour channel. */
function contrast(c: number, b = 0): number[] {
  const t = (1 - c) / 2 + b;
  return [c, 0, 0, 0, t, 0, c, 0, 0, t, 0, 0, c, 0, t, 0, 0, 0, 1, 0];
}

/** Grey from luma, with contrast c (c = 1 is a plain grey conversion). */
function grey(c: number, b = 0): number[] {
  const t = (1 - c) / 2 + b;
  const row = [LR * c, LG * c, LB * c, 0, t];
  return [...row, ...row, ...row, 0, 0, 0, 1, 0];
}

/** Saturation s (1 = unchanged) combined with contrast c. */
function saturate(s: number, c: number): number[] {
  const t = (1 - c) / 2;
  const sr = (1 - s) * 0.213;
  const sg = (1 - s) * 0.715;
  const sb = (1 - s) * 0.072;
  return [
    (sr + s) * c, sg * c, sb * c, 0, t,
    sr * c, (sg + s) * c, sb * c, 0, t,
    sr * c, sg * c, (sb + s) * c, 0, t,
    0, 0, 0, 1, 0,
  ];
}

export const FILTER_MATRICES: Record<Exclude<PageFilter, MeasuredLook>, number[]> = {
  original: IDENTITY,
  // Crisp: more contrast and a slight lift so paper turns whiter and text darker.
  enhance: contrast(1.35, 0.04),
  grayscale: grey(1),
  // Ink: very steep grey contrast, close to a black-and-white photocopy.
  blackWhite: grey(2.6, 0.08),
  vivid: saturate(1.6, 1.1),
};

/** The whole image as a quad (no crop). */
export const fullQuad = (width: number, height: number): Quad => [
  { x: 0, y: 0 },
  { x: width, y: 0 },
  { x: width, y: height },
  { x: 0, y: height },
];

/** True when the quad (almost) covers the whole image, i.e. there is nothing to crop. */
export function isFullQuad(quad: Quad, width: number, height: number, tolerance = 1): boolean {
  const full = fullQuad(width, height);
  return quad.every((p, i) => Math.abs(p.x - full[i].x) <= tolerance && Math.abs(p.y - full[i].y) <= tolerance);
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Output size for straightening a quad: the longer of each pair of opposite edges. */
export function quadOutputSize(quad: Quad): { width: number; height: number } {
  const [tl, tr, br, bl] = quad;
  return {
    width: Math.max(1, Math.round(Math.max(dist(tl, tr), dist(bl, br)))),
    height: Math.max(1, Math.round(Math.max(dist(tl, bl), dist(tr, br)))),
  };
}

/**
 * Solves A x = b (n x n) with Gaussian elimination and partial pivoting.
 * Returns null when the system is singular (e.g. three corners on one line).
 */
function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-10) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/**
 * Row-major 3x3 homography H (9 numbers, Skia order: scaleX, skewX, transX, skewY,
 * scaleY, transY, persp0, persp1, persp2) with H(src[i]) = dst[i] for all four corners.
 */
export function homography(src: Quad, dst: Quad): number[] | null {
  const a: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    a.push([x, y, 1, 0, 0, 0, -x * u, -y * u]);
    b.push(u);
    a.push([0, 0, 0, x, y, 1, -x * v, -y * v]);
    b.push(v);
  }
  const h = solve(a, b);
  return h ? [...h, 1] : null;
}

/** A quad is usable when it is convex and not degenerate (corners in clockwise order). */
export function isValidQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const p = quad[i];
    const q = quad[(i + 1) % 4];
    const r = quad[(i + 2) % 4];
    const cross = (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
    if (Math.abs(cross) < 1e-6) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** Where an image of size (w, h) is drawn inside a box with resizeMode "contain". */
export function fitContain(
  w: number,
  h: number,
  boxWidth: number,
  boxHeight: number,
): { scale: number; x: number; y: number; width: number; height: number } {
  if (w <= 0 || h <= 0 || boxWidth <= 0 || boxHeight <= 0) {
    return { scale: 1, x: 0, y: 0, width: 0, height: 0 };
  }
  const scale = Math.min(boxWidth / w, boxHeight / h);
  const width = w * scale;
  const height = h * scale;
  return { scale, x: (boxWidth - width) / 2, y: (boxHeight - height) / 2, width, height };
}
