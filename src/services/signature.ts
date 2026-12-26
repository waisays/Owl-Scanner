// signature.ts - Hand-drawn signatures: clean-up after drawing and placing them on PDF pages.
// A signature is stored as strokes (not as a picture), so it stays sharp at every size and is
// written into the PDF as vector lines. Pure functions; pdfTools.signDocument draws the path.
// Note: this is a picture of a signature, not a certificate-based digital signature.
import type { Point } from '../types/editor';

export type Signature = {
  id: string;
  /** Height divided by width of the drawing. */
  ratio: number;
  /** Lines as points; x runs 0..1, y runs 0..ratio (same unit on both axes). */
  strokes: Point[][];
};

/** Where the signature sits, as shares of the page AS DISPLAYED (0..1, from the top left). */
export type Placement = { x: number; y: number; width: number };

/** Line thickness as a share of the signature's width. */
export const SIGNATURE_LINE = 0.018;

/** Crops the drawing to its lines and scales it to width 1. null = nothing useful drawn. */
export function normalizeSignature(id: string, strokes: Point[][]): Signature | null {
  const points = strokes.flat();
  if (points.length < 2) return null;
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(...points.map((p) => p.y));
  const width = maxX - minX;
  const height = maxY - minY;
  if (Math.max(width, height) < 10) return null; // a dot or an accidental tap
  // Very tall or flat drawings keep a usable box (a single straight line has no height).
  const unit = Math.max(width, height / 3);
  const round = (n: number) => Math.round(n * 10000) / 10000;
  return {
    id,
    ratio: round(Math.max(height / unit, 0.05)),
    strokes: strokes
      .filter((s) => s.length > 0)
      .map((s) => s.map((p) => ({ x: round((p.x - minX) / unit), y: round((p.y - minY) / unit) }))),
  };
}

export type PageBox = { x: number; y: number; width: number; height: number; rotation: number };

/** Page size as displayed: a page turned by 90 or 270 degrees swaps its sides. */
export function displaySize(box: PageBox): { width: number; height: number } {
  const turned = (((box.rotation % 360) + 360) % 360) % 180 !== 0;
  return turned ? { width: box.height, height: box.width } : { width: box.width, height: box.height };
}

/** Keeps the whole signature on the page. */
export function clampPlacement(p: Placement, ratio: number, page: { width: number; height: number }): Placement {
  const width = Math.min(p.width, 1, page.height / (ratio * page.width));
  const height = (width * ratio * page.width) / page.height;
  return {
    width,
    x: Math.min(Math.max(p.x, 0), 1 - width),
    y: Math.min(Math.max(p.y, 0), Math.max(0, 1 - height)),
  };
}

/** A point of the displayed page (from its top left, in points) in PDF user space. */
export function toPdfPoint(box: PageBox, dx: number, dy: number): Point {
  const { x, y, width, height } = box;
  switch (((box.rotation % 360) + 360) % 360) {
    case 90:
      return { x: x + dy, y: y + dx };
    case 180:
      return { x: x + width - dx, y: y + dy };
    case 270:
      return { x: x + width - dy, y: y + height - dx };
    default:
      return { x: x + dx, y: y + height - dy };
  }
}

/** SVG path of the placed signature for pdf-lib's drawSvgPath at (0, 0), whose y axis points down. */
export function signaturePath(signature: Signature, placement: Placement, box: PageBox): { path: string; lineWidth: number } {
  const page = displaySize(box);
  const size = placement.width * page.width;
  const n = (v: number) => v.toFixed(2);
  const path = signature.strokes
    .map((stroke) => {
      // A single dot needs a tiny line to become visible (round line ends).
      const points = stroke.length === 1 ? [stroke[0], { x: stroke[0].x + 0.001, y: stroke[0].y }] : stroke;
      return points
        .map((p, i) => {
          const at = toPdfPoint(box, placement.x * page.width + p.x * size, placement.y * page.height + p.y * size);
          return `${i === 0 ? 'M' : 'L'} ${n(at.x)} ${n(-at.y)}`;
        })
        .join(' ');
    })
    .join(' ');
  return { path, lineWidth: Math.max(0.6, size * SIGNATURE_LINE) };
}
