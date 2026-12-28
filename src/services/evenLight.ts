// evenLight.ts - Pure math behind the receipt and whiteboard looks (no native calls).
// A photo of paper or a board is "ink x light". paperMap estimates the light: how bright
// the empty background is in every small area. Dividing the photo by it (imageEditor.
// evenLightImage) removes shadows and colour casts; a colour matrix then adds contrast.

/** Areas along the long edge of the small copy. Finer = follows shadows, coarser = safer near ink. */
const AREAS = 48;
/** Share of pixels in an area that must be darker than its "background" value. */
const PERCENTILE = 0.75;
/**
 * The background never counts as darker than this share of the brightest area, so a dark
 * table around an uncropped photo stays dark instead of turning into noise.
 */
const FLOOR = 0.4;

export type PaperMap = { data: Uint8Array; width: number; height: number };

/** 3 x 3 neighbourhood filter on one channel; edges repeat their own value. */
function around(src: Float32Array, w: number, h: number, pick: (values: number[]) => number): Float32Array {
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const values: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = Math.min(w - 1, Math.max(0, x + dx));
          const ny = Math.min(h - 1, Math.max(0, y + dy));
          values.push(src[ny * w + nx]);
        }
      }
      out[y * w + x] = pick(values);
    }
  }
  return out;
}

const highest = (v: number[]) => Math.max(...v);
const lowest = (v: number[]) => Math.min(...v);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/**
 * Brightness of the empty background per area, as a tiny RGBA picture that is stretched
 * over the photo. `rgba` is a small copy of the photo.
 */
export function paperMap(rgba: Uint8Array, width: number, height: number): PaperMap {
  const cell = Math.max(1, Math.max(width, height) / AREAS);
  const w = Math.max(1, Math.round(width / cell));
  const h = Math.max(1, Math.round(height / cell));
  const data = new Uint8Array(w * h * 4).fill(255);
  for (let channel = 0; channel < 3; channel++) {
    let map: Float32Array = new Float32Array(w * h);
    for (let cy = 0; cy < h; cy++) {
      for (let cx = 0; cx < w; cx++) {
        const x0 = Math.floor((cx * width) / w);
        const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / w));
        const y0 = Math.floor((cy * height) / h);
        const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / h));
        // Histogram, then the value that 75 % of the area stays below: text is ignored.
        const counts = new Uint32Array(256);
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) counts[rgba[(y * width + x) * 4 + channel]]++;
        }
        const wanted = (x1 - x0) * (y1 - y0) * PERCENTILE;
        let seen = 0;
        let value = 0;
        while (value < 255 && (seen += counts[value]) < wanted) value++;
        map[cy * w + cx] = value;
      }
    }
    // Areas filled with ink (a logo, a drawn box) are smaller than their surroundings:
    // growing the bright parts and shrinking them again closes holes of up to 4 areas.
    for (const pick of [highest, highest, lowest, lowest]) map = around(map, w, h, pick);
    map = around(map, w, h, mean);
    const floor = map.reduce((a, b) => Math.max(a, b), 1) * FLOOR;
    map.forEach((value, i) => {
      data[i * 4 + channel] = Math.round(Math.max(1, floor, value));
    });
  }
  return { data, width: w, height: h };
}

export type EvenLook = 'receipt' | 'whiteboard';

/** Contrast that keeps white where it is, so clean paper stays clean and ink gets darker. */
const fromWhite = (contrast: number, lift: number) => 1 - contrast + lift;

/**
 * Colour matrices (Skia 4x5) applied after the light was evened out:
 *   receipt     grey, strong contrast: faded thermal print becomes readable
 *   whiteboard  white background, marker colours stronger
 */
export const EVEN_MATRICES: Record<EvenLook, number[]> = {
  receipt: (() => {
    const c = 2.2;
    const row = [0.299 * c, 0.587 * c, 0.114 * c, 0, fromWhite(c, 0.12)];
    return [...row, ...row, ...row, 0, 0, 0, 1, 0];
  })(),
  whiteboard: (() => {
    const c = 1.3;
    const s = 1.5; // colour strength
    const [r, g, b] = [0.213 * (1 - s) * c, 0.715 * (1 - s) * c, 0.072 * (1 - s) * c];
    const t = fromWhite(c, 0.08);
    return [r + s * c, g, b, 0, t, r, g + s * c, b, 0, t, r, g, b + s * c, 0, t, 0, 0, 0, 1, 0];
  })(),
};
