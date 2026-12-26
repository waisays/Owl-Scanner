// targetSize.ts - "Make this PDF smaller than 200 KB": finds the sharpest page settings
// whose PDF still fits a size limit. Pure logic (no files, no native code), so it is
// fully covered by tests; pdfTools.shrinkToTarget supplies the real PDF builder.

/** One step of image quality: longest edge in px and JPEG quality 0..1. */
export type SizeStep = { maxEdge: number; quality: number };

/**
 * From sharpest to smallest. The last step is the floor: below about 700 px on the long
 * edge normal letter text stops being readable, so we rather say "not possible".
 */
export const SIZE_STEPS: readonly SizeStep[] = [
  { maxEdge: 2400, quality: 0.85 },
  { maxEdge: 2200, quality: 0.78 },
  { maxEdge: 2000, quality: 0.72 },
  { maxEdge: 1800, quality: 0.66 },
  { maxEdge: 1700, quality: 0.6 },
  { maxEdge: 1600, quality: 0.54 },
  { maxEdge: 1500, quality: 0.5 },
  { maxEdge: 1400, quality: 0.46 },
  { maxEdge: 1300, quality: 0.42 },
  { maxEdge: 1200, quality: 0.39 },
  { maxEdge: 1100, quality: 0.36 },
  { maxEdge: 1000, quality: 0.33 },
  { maxEdge: 900, quality: 0.3 },
  { maxEdge: 800, quality: 0.27 },
  { maxEdge: 700, quality: 0.25 },
];

/** Limits people meet most often on application and visa forms, in KB. */
export const TARGET_PRESETS_KB = [100, 200, 500, 1000] as const;
export const MIN_TARGET_KB = 20;
export const MAX_TARGET_KB = 50_000;

/**
 * KB -> bytes. Some websites count 1 KB as 1000 bytes and others as 1024; the smaller
 * meaning passes both.
 */
export const kbToBytes = (kb: number): number => kb * 1000;

/** Digits people may type on Arabic, Urdu and Hindi keyboards, by their "zero". */
const ZEROS = [0x0660, 0x06f0, 0x0966];

/** Reads a typed size in KB; null when it is not a whole number in the allowed range. */
export function parseTargetKb(input: string): number | null {
  const ascii = Array.from(input.trim(), (ch) => {
    const code = ch.codePointAt(0) ?? 0;
    const zero = ZEROS.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? ch : String(code - zero);
  }).join('');
  if (!/^\d{1,6}$/.test(ascii)) return null;
  const kb = Number(ascii);
  return kb >= MIN_TARGET_KB && kb <= MAX_TARGET_KB ? kb : null;
}

export type TargetOutcome<T> = { fits: boolean; size: number; output: T };

/**
 * Binary search over SIZE_STEPS: returns the sharpest build that is not larger than
 * `limit` bytes, or the smallest possible one with `fits: false`. `build` may reuse one
 * output file, so when the last build was not the best one it is built again at the end.
 */
export async function fitToSize<T>(
  limit: number,
  build: (step: SizeStep) => Promise<{ size: number; output: T }>,
  steps: readonly SizeStep[] = SIZE_STEPS,
): Promise<TargetOutcome<T>> {
  let low = 0;
  let high = steps.length - 1;
  let best = -1;
  let last = { index: -1, size: 0, output: undefined as T };
  const run = async (index: number) => {
    last = { index, ...(await build(steps[index])) };
    return last.size;
  };
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if ((await run(middle)) <= limit) {
      best = middle;
      high = middle - 1; // fits: try a sharper step
    } else {
      low = middle + 1;
    }
  }
  // Nothing fits: the search always ends on the last (smallest) step.
  if (best === -1) return { fits: false, size: last.size, output: last.output };
  if (last.index !== best) await run(best);
  return { fits: last.size <= limit, size: last.size, output: last.output };
}
