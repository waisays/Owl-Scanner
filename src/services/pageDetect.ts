// pageDetect.ts - Finds a document page in a photo, in pure TypeScript (no native code), so
// it runs everywhere: Expo Go, phones without ML Kit, and in jest with synthetic images.
// Used after a photo is taken with our own camera or picked from the gallery; the ML Kit
// scanner (full app) does its own detection and never comes through here.
//
// Pipeline on a small copy (long edge <= DETECT_MAX_EDGE px):
//   1. grey + box downscale, 2. 5-tap Gaussian blur, 3. Sobel gradient magnitude
//   4. candidate shapes from two sources:
//        a) edge map (strong gradients, dilated) -> connected edge blobs
//        b) Otsu brightness split (page brighter OR darker than the table) -> regions
//      each blob/region -> convex hull -> largest 4-corner shape inside the hull
//   5. each side of a candidate is snapped to the strongest nearby edge (line fit)
//   6. validation (area >= 20 %, convex, sane angles and aspect ratio) and a confidence
//      from how much of the outline sits on a real edge
// Corners come back in the input image's pixels, ordered TL, TR, BR, BL.
// The work is split into steps (a generator) so detectPageAsync can let the UI breathe
// between them; each step is only a few milliseconds on a 480 px image.
import type { Point, Quad } from '../types/editor';
import { fullQuad, isValidQuad, quadOutputSize } from './imageFilters';

export type RgbaImage = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };

export type PageDetection = {
  /** true when a page was found; otherwise `quad` is the whole image. */
  found: boolean;
  /** Corners in input pixels: top-left, top-right, bottom-right, bottom-left. */
  quad: Quad;
  /** 0..1, how sure we are (share of the outline that lies on a real edge, shape quality). */
  confidence: number;
};

/** Long edge of the working copy. Small enough to be fast, big enough for good corners. */
export const DETECT_MAX_EDGE = 480;
/** A page must cover at least this share of the photo. */
export const MIN_AREA_RATIO = 0.2;
/** Short side / long side of the straightened page must be at least this (1:5 receipts ok). */
export const MIN_ASPECT = 0.2;
/** Below this the result is not used at all (whole image instead). */
export const MIN_CONFIDENCE = 0.35;
/** Below this the crop screen asks the user to check the corners. */
export const LOW_CONFIDENCE = 0.6;
/** Inner corner angles outside this range (degrees) are not a photographed page. */
const MIN_ANGLE = 35;
const MAX_ANGLE = 145;

// Gradient magnitudes are on a 0..255 grey scale (a hard black/white step gives ~600).
const MIN_EDGE = 24; // weakest gradient that counts as an edge in the edge map
const MIN_SUPPORT = 18; // weakest gradient that counts as "outline sits on an edge"
const MAX_CANDIDATES = 6; // per source, largest first

type Gray = { data: Float32Array; width: number; height: number };

// ---------------------------------------------------------------------------------------
// Geometry helpers (exported for tests and the crop screen)
// ---------------------------------------------------------------------------------------

/** Area of a polygon (shoelace formula), always positive. */
export function polygonArea(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/**
 * Puts four corners in the order top-left, top-right, bottom-right, bottom-left.
 * Sorting by angle around the centre gives a clockwise ring on screen (y points down);
 * the ring then starts at the corner closest to the top-left (smallest x + y).
 */
export function orderCorners(points: readonly Point[]): Quad {
  if (points.length !== 4) throw new Error('orderCorners needs exactly 4 points');
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const ring = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let start = 0;
  for (let i = 1; i < 4; i++) if (ring[i].x + ring[i].y < ring[start].x + ring[start].y) start = i;
  return [0, 1, 2, 3].map((i) => ({ ...ring[(start + i) % 4] })) as Quad;
}

/** Inner angle at corner b (degrees) between the edges to a and c. */
function angleAt(a: Point, b: Point, c: Point): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const cos = (v1x * v2x + v1y * v2y) / (Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

export type QuadCheck = 'ok' | 'invalid' | 'tooSmall' | 'badAspect' | 'badAngle';

/**
 * Checks that a quad (TL, TR, BR, BL) can be a photographed page inside an image of the
 * given size: convex, covers >= MIN_AREA_RATIO, sane aspect ratio and corner angles.
 */
export function checkPageQuad(quad: Quad, width: number, height: number): QuadCheck {
  if (!isValidQuad(quad)) return 'invalid';
  if (polygonArea(quad) < MIN_AREA_RATIO * width * height) return 'tooSmall';
  const size = quadOutputSize(quad);
  if (Math.min(size.width, size.height) / Math.max(size.width, size.height) < MIN_ASPECT) return 'badAspect';
  for (let i = 0; i < 4; i++) {
    const angle = angleAt(quad[(i + 3) % 4], quad[i], quad[(i + 1) % 4]);
    if (angle < MIN_ANGLE || angle > MAX_ANGLE) return 'badAngle';
  }
  return 'ok';
}

// ---------------------------------------------------------------------------------------
// Image steps
// ---------------------------------------------------------------------------------------

/** Grey copy (Rec. 601 luma), box-averaged down so the long edge is at most maxEdge. */
export function toGrayScaled(img: RgbaImage, maxEdge = DETECT_MAX_EDGE): Gray & { scale: number } {
  const { width: w, height: h, data } = img;
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  const ow = Math.max(1, Math.round(w * scale));
  const oh = Math.max(1, Math.round(h * scale));
  const sum = new Float32Array(ow * oh);
  const count = new Uint32Array(ow * oh);
  // Every source pixel adds to the output pixel it falls into (box filter).
  for (let y = 0; y < h; y++) {
    const oy = Math.min(oh - 1, Math.floor((y * oh) / h));
    for (let x = 0; x < w; x++) {
      const ox = Math.min(ow - 1, Math.floor((x * ow) / w));
      const i = (y * w + x) * 4;
      const o = oy * ow + ox;
      sum[o] += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count[o]++;
    }
  }
  for (let i = 0; i < sum.length; i++) sum[i] = count[i] ? sum[i] / count[i] : 0;
  // The real scale per axis can differ a hair from `scale` after rounding; use the mean.
  return { data: sum, width: ow, height: oh, scale: (ow / w + oh / h) / 2 };
}

/** Separable 5-tap Gaussian blur [1 4 6 4 1] / 16 with clamped borders. */
export function blur(img: Gray): Gray {
  const { width: w, height: h, data } = img;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const k = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let t = -2; t <= 2; t++) s += k[t + 2] * data[row + Math.min(w - 1, Math.max(0, x + t))];
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let t = -2; t <= 2; t++) s += k[t + 2] * tmp[Math.min(h - 1, Math.max(0, y + t)) * w + x];
      out[y * w + x] = s;
    }
  }
  return { data: out, width: w, height: h };
}

/** Sobel gradient magnitude; the one-pixel image border is 0 (no neighbours there). */
export function sobel(img: Gray): Gray {
  const { width: w, height: h, data: d } = img;
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = d[i - w + 1] + 2 * d[i + 1] + d[i + w + 1] - d[i - w - 1] - 2 * d[i - 1] - d[i + w - 1];
      const gy = d[i + w - 1] + 2 * d[i + w] + d[i + w + 1] - d[i - w - 1] - 2 * d[i - w] - d[i - w + 1];
      out[i] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return { data: out, width: w, height: h };
}

/** Value below which `share` of the values lie (histogram with 1-unit bins). */
function percentile(values: Float32Array, share: number): number {
  const bins = new Uint32Array(2048);
  for (let i = 0; i < values.length; i++) bins[Math.min(2047, values[i] | 0)]++;
  const target = values.length * share;
  let acc = 0;
  for (let b = 0; b < bins.length; b++) {
    acc += bins[b];
    if (acc >= target) return b;
  }
  return 2047;
}

/** Otsu's threshold for a 0..255 grey image (best split into two brightness groups). */
export function otsuThreshold(img: Gray): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < img.data.length; i++) hist[Math.max(0, Math.min(255, Math.round(img.data[i])))]++;
  const total = img.data.length;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumBack = 0;
  let weightBack = 0;
  let best = 0;
  let bestT = 127;
  for (let t = 0; t < 256; t++) {
    weightBack += hist[t];
    if (weightBack === 0) continue;
    const weightFore = total - weightBack;
    if (weightFore === 0) break;
    sumBack += t * hist[t];
    const meanBack = sumBack / weightBack;
    const meanFore = (sumAll - sumBack) / weightFore;
    const between = weightBack * weightFore * (meanBack - meanFore) ** 2;
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

// ---------------------------------------------------------------------------------------
// Candidate shapes
// ---------------------------------------------------------------------------------------

type Blob = { label: number; count: number; minX: number; maxX: number; minY: number; maxY: number; touches: number };

/**
 * Labels connected pixels where mask[i] = 1 (4- or 8-neighbourhood, iterative flood fill).
 * Returns the label image and a summary per blob; `touches` counts the image borders
 * a blob reaches (4 = it surrounds everything, i.e. background).
 */
function labelBlobs(mask: Uint8Array, w: number, h: number, eight: boolean): { labels: Int32Array; blobs: Blob[] } {
  const labels = new Int32Array(w * h);
  const blobs: Blob[] = [];
  const stack = new Int32Array(w * h);
  let next = 1;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    const blob: Blob = { label: next, count: 0, minX: w, maxX: -1, minY: h, maxY: -1, touches: 0 };
    let top = 0;
    stack[top++] = start;
    labels[start] = next;
    while (top > 0) {
      const i = stack[--top];
      const x = i % w;
      const y = (i - x) / w;
      blob.count++;
      if (x < blob.minX) blob.minX = x;
      if (x > blob.maxX) blob.maxX = x;
      if (y < blob.minY) blob.minY = y;
      if (y > blob.maxY) blob.maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx === 0 && dy === 0) || (!eight && dx !== 0 && dy !== 0)) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const j = ny * w + nx;
          if (mask[j] && !labels[j]) {
            labels[j] = next;
            stack[top++] = j;
          }
        }
      }
    }
    blob.touches =
      Number(blob.minX === 0) + Number(blob.minY === 0) + Number(blob.maxX === w - 1) + Number(blob.maxY === h - 1);
    blobs.push(blob);
    next++;
  }
  return { labels, blobs };
}

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Convex hull (Andrew's monotone chain), counter-clockwise in math terms. */
export function convexHull(points: Point[]): Point[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Hull of one blob: per row, the outer pixel edges of its leftmost and rightmost pixel. */
function blobHull(labels: Int32Array, w: number, blob: Blob): Point[] {
  const points: Point[] = [];
  for (let y = blob.minY; y <= blob.maxY; y++) {
    const row = y * w;
    let left = -1;
    let right = -1;
    for (let x = blob.minX; x <= blob.maxX; x++) {
      if (labels[row + x] === blob.label) {
        if (left < 0) left = x;
        right = x;
      }
    }
    if (left < 0) continue;
    points.push({ x: left, y }, { x: left, y: y + 1 }, { x: right + 1, y }, { x: right + 1, y: y + 1 });
  }
  return convexHull(points);
}

/** Drops hull vertices that hardly bend the outline (staircase steps of pixel edges). */
function simplifyHull(hull: Point[], tolerance: number): Point[] {
  let pts = hull;
  let changed = true;
  while (changed && pts.length > 4) {
    changed = false;
    for (let i = 0; i < pts.length && pts.length > 4; i++) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const len = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      if (Math.abs(cross(a, c, b)) / len < tolerance) {
        pts = pts.filter((_, j) => j !== i);
        changed = true;
        i--;
      }
    }
  }
  return pts;
}

/** The 4 hull vertices that enclose the largest area (O(n^3), n is small after simplifying). */
function largestQuad(hull: Point[]): Point[] | null {
  let pts = hull;
  if (pts.length < 4) return null;
  if (pts.length > 60) {
    // Rare (very round blobs): keep every k-th vertex so the search stays fast.
    const step = Math.ceil(pts.length / 60);
    pts = pts.filter((_, i) => i % step === 0);
  }
  const n = pts.length;
  const tri = (a: number, b: number, c: number) => Math.abs(cross(pts[a], pts[b], pts[c])) / 2;
  let best = -1;
  let result: Point[] | null = null;
  for (let i = 0; i < n; i++) {
    for (let k = i + 2; k < n; k++) {
      // Best vertex on each side of the diagonal i-k.
      let bestJ = -1;
      let areaJ = -1;
      for (let j = i + 1; j < k; j++) {
        const a = tri(i, j, k);
        if (a > areaJ) {
          areaJ = a;
          bestJ = j;
        }
      }
      let bestL = -1;
      let areaL = -1;
      for (let l = k + 1; l < n + i; l++) {
        const a = tri(k, l % n, i);
        if (a > areaL) {
          areaL = a;
          bestL = l % n;
        }
      }
      if (bestJ < 0 || bestL < 0) continue;
      if (areaJ + areaL > best) {
        best = areaJ + areaL;
        result = [pts[i], pts[bestJ], pts[k], pts[bestL]];
      }
    }
  }
  return result;
}

// ---------------------------------------------------------------------------------------
// Refinement and scoring
// ---------------------------------------------------------------------------------------

/** Strongest gradient within `radius` px of (x, y). */
function gradientNear(mag: Gray, x: number, y: number, radius: number): number {
  const cx = Math.round(x);
  const cy = Math.round(y);
  let best = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    const yy = cy + dy;
    if (yy < 0 || yy >= mag.height) continue;
    for (let dx = -radius; dx <= radius; dx++) {
      const xx = cx + dx;
      if (xx < 0 || xx >= mag.width) continue;
      const v = mag.data[yy * mag.width + xx];
      if (v > best) best = v;
    }
  }
  return best;
}

type Line = { px: number; py: number; dx: number; dy: number };

/** Total-least-squares line through points (centre + main direction). */
function fitLine(points: Point[]): Line | null {
  if (points.length < 2) return null;
  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
  }
  mx /= points.length;
  my /= points.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
    syy += (p.y - my) ** 2;
  }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { px: mx, py: my, dx: Math.cos(theta), dy: Math.sin(theta) };
}

function intersect(a: Line, b: Line): Point | null {
  const det = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(det) < 1e-9) return null;
  const t = ((b.px - a.px) * b.dy - (b.py - a.py) * b.dx) / det;
  return { x: a.px + t * a.dx, y: a.py + t * a.dy };
}

/**
 * Snaps each side to the strongest gradient within a few pixels (searching along the
 * side's normal), fits a line through those points and intersects neighbouring lines.
 * Removes the outward bias of thick edge blobs. Keeps the old corners if anything is off.
 */
function refineQuad(mag: Gray, quad: Quad): Quad {
  const SEARCH = 4;
  const SAMPLES = 30;
  const lines: Line[] = [];
  for (let s = 0; s < 4; s++) {
    const a = quad[s];
    const b = quad[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 8) return quad;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const hits: Point[] = [];
    for (let k = 1; k < SAMPLES; k++) {
      const t = 0.1 + (0.8 * k) / SAMPLES; // skip the ends: corners are often rounded or shadowed
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      let best = 0;
      let bestOff = 0;
      for (let off = -SEARCH; off <= SEARCH; off += 0.5) {
        const xx = Math.round(x + nx * off);
        const yy = Math.round(y + ny * off);
        if (xx < 1 || yy < 1 || xx >= mag.width - 1 || yy >= mag.height - 1) continue;
        const v = mag.data[yy * mag.width + xx];
        if (v > best) {
          best = v;
          bestOff = off;
        }
      }
      if (best >= MIN_SUPPORT) hits.push({ x: x + nx * bestOff, y: y + ny * bestOff });
    }
    // Too few edge points on this side: keep the side as it is.
    const line = hits.length >= SAMPLES / 3 ? fitLine(hits) : null;
    lines.push(line ?? { px: a.x, py: a.y, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len });
  }
  const corners: Point[] = [];
  for (let i = 0; i < 4; i++) {
    // Corner i joins side i-1 (into it) and side i (out of it).
    const p = intersect(lines[(i + 3) % 4], lines[i]);
    if (!p || Math.hypot(p.x - quad[i].x, p.y - quad[i].y) > SEARCH * 2.5) corners.push(quad[i]);
    else corners.push(p);
  }
  const refined = corners as Quad;
  return isValidQuad(refined) ? refined : quad;
}

/**
 * Share (0..1) of sample points along each side that lie on a real edge. A point counts
 * when the gradient on the outline is strong AND clearly stronger than a few pixels away
 * on at least one side (page margin or table). Plain texture or sensor noise is strong
 * everywhere, so it never counts as an outline.
 */
function sideSupport(mag: Gray, quad: Quad, threshold: number): number[] {
  const SAMPLES = 40;
  const OFFSET = 5; // px (working copy) to look beside the outline
  const CONTRAST = 2; // the outline must be this many times stronger than one of its sides
  return [0, 1, 2, 3].map((s) => {
    const a = quad[s];
    const b = quad[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    let hits = 0;
    for (let k = 0; k < SAMPLES; k++) {
      const t = 0.08 + (0.84 * (k + 0.5)) / SAMPLES;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const on = gradientNear(mag, x, y, 2);
      if (on < threshold) continue;
      const left = gradientNear(mag, x + nx * OFFSET, y + ny * OFFSET, 1);
      const right = gradientNear(mag, x - nx * OFFSET, y - ny * OFFSET, 1);
      if (on >= CONTRAST * Math.min(left, right)) hits++;
    }
    return hits / SAMPLES;
  });
}

type Candidate = { quad: Quad; confidence: number; score: number };

/** Builds, refines and scores the best quad for one blob, or null when it is not a page. */
function candidateFromBlob(labels: Int32Array, blob: Blob, mag: Gray, supportT: number): Candidate | null {
  const w = mag.width;
  const h = mag.height;
  const hull = blobHull(labels, w, blob);
  const hullArea = polygonArea(hull);
  if (hullArea < MIN_AREA_RATIO * w * h * 0.8) return null;
  const corners = largestQuad(simplifyHull(hull, 0.75));
  if (!corners) return null;
  const quad = refineQuad(mag, orderCorners(corners));
  if (checkPageQuad(quad, w, h) !== 'ok') return null;
  const area = polygonArea(quad);
  const support = sideSupport(mag, quad, supportT);
  const mean = support.reduce((s, v) => s + v, 0) / 4;
  const min = Math.min(...support);
  // How well 4 corners describe the blob's outline (1 = a clean four-sided shape).
  const fill = Math.min(1, area / hullArea);
  let confidence = 0.55 * mean + 0.3 * min + 0.15 * fill;
  // A shape hugging the photo's own frame is usually the frame, not a page.
  if (area > 0.97 * w * h) confidence *= 0.5;
  confidence = Math.max(0, Math.min(1, confidence));
  return { quad, confidence, score: confidence + 0.15 * (area / (w * h)) };
}

/** The biggest blobs that could still hold a page (bounding box large enough). */
function bigBlobs(blobs: Blob[], w: number, h: number, minCount: number): Blob[] {
  const minSide = Math.sqrt(MIN_AREA_RATIO) * 0.9; // a page of 20 % needs a box of ~45 % per side
  return blobs
    .filter(
      (b) =>
        b.count >= minCount &&
        b.touches < 4 &&
        b.maxX - b.minX + 1 >= minSide * w &&
        b.maxY - b.minY + 1 >= minSide * h,
    )
    .sort((a, b) => (b.maxX - b.minX) * (b.maxY - b.minY) - (a.maxX - a.minX) * (a.maxY - a.minY))
    .slice(0, MAX_CANDIDATES);
}

// ---------------------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------------------

/** All detection steps; `yield` marks a good moment to give the UI thread a turn. */
function* detectSteps(img: RgbaImage): Generator<void, PageDetection, void> {
  const none: PageDetection = { found: false, quad: fullQuad(img.width, img.height), confidence: 0 };
  if (img.width < 16 || img.height < 16 || img.data.length < img.width * img.height * 4) return none;

  const grayScaled = toGrayScaled(img);
  const { width: w, height: h, scale } = grayScaled;
  yield;
  const smooth = blur(grayScaled);
  yield;
  const mag = sobel(smooth);
  const p98 = percentile(mag.data, 0.98);
  const supportT = Math.max(MIN_SUPPORT, 0.1 * p98);
  yield;

  const candidates: Candidate[] = [];

  // a) Edge blobs: strong gradients, dilated by one pixel so small gaps close.
  const edgeT = Math.max(MIN_EDGE, 0.2 * p98);
  const edges = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (mag.data[y * w + x] < edgeT) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) edges[(y + dy) * w + x + dx] = 1;
    }
  }
  const edgeBlobs = labelBlobs(edges, w, h, true);
  yield;
  for (const blob of bigBlobs(edgeBlobs.blobs, w, h, 20)) {
    const c = candidateFromBlob(edgeBlobs.labels, blob, mag, supportT);
    if (c) candidates.push(c);
  }
  yield;

  // b) Brightness regions: the page is usually brighter (sometimes darker) than the table.
  const t = otsuThreshold(smooth);
  for (const bright of [true, false]) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = Number(bright ? smooth.data[i] > t : smooth.data[i] <= t);
    const regions = labelBlobs(mask, w, h, false);
    for (const blob of bigBlobs(regions.blobs, w, h, MIN_AREA_RATIO * w * h * 0.5)) {
      const c = candidateFromBlob(regions.labels, blob, mag, supportT);
      if (c) candidates.push(c);
    }
    yield;
  }

  let best: Candidate | null = null;
  for (const c of candidates) if (!best || c.score > best.score) best = c;
  if (!best || best.confidence < MIN_CONFIDENCE) return none;

  // Back to input pixels (the working copy is `scale` times smaller), clamped to the image.
  const quad = best.quad.map((p) => ({
    x: Math.max(0, Math.min(img.width, p.x / scale)),
    y: Math.max(0, Math.min(img.height, p.y / scale)),
  })) as Quad;
  return { found: true, quad, confidence: Math.round(best.confidence * 100) / 100 };
}

/** Runs detection in one go (tests, small images). */
export function detectPage(img: RgbaImage): PageDetection {
  const steps = detectSteps(img);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/** Runs detection in short steps with a macrotask break in between (keeps taps and animations alive). */
export async function detectPageAsync(img: RgbaImage): Promise<PageDetection> {
  const steps = detectSteps(img);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/** Scales a quad from one image size to another (e.g. detection copy -> full photo). */
export function scaleQuad(quad: Quad, fromWidth: number, fromHeight: number, toWidth: number, toHeight: number): Quad {
  const sx = toWidth / fromWidth;
  const sy = toHeight / fromHeight;
  return quad.map((p) => ({ x: p.x * sx, y: p.y * sy })) as Quad;
}
