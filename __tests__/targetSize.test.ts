// targetSize.test.ts - "PDF under N KB": typed sizes, the search for the sharpest version
// that fits, and shrinkToTarget with a fake PDF builder whose file size follows the settings.
import { shrinkToTarget } from '../src/services/pdfTools';
import { fitToSize, kbToBytes, MAX_TARGET_KB, parseTargetKb, SIZE_STEPS, type SizeStep } from '../src/services/targetSize';
import type { DocumentRecord } from '../src/types/models';

const mockSizes = new Map<string, number>();
const mockBuild = jest.fn();
/** Size of a page image at full quality, changed per test. */
let mockOriginal = 0;

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get size() {
      return mockSizes.get(this.uri) ?? 0;
    }
  },
}));
jest.mock('../src/db/pages', () => ({ listPages: jest.fn(async () => [{}]) }));
jest.mock('../src/services/textImage', () => ({ renderTextPng: jest.fn() }));
jest.mock('../src/utils/paths', () => ({ ensureDir: (d: string) => d }));
jest.mock('../src/services/pdf', () => ({
  buildPdfFromPages: (title: string, _pages: unknown, step?: SizeStep) => mockBuild(title, step),
  exportDir: () => 'file:///export',
  pdfForDocument: jest.fn(),
  safeFileName: (name: string) => name,
}));

/** Roughly how JPEG sizes behave: pixels x quality. */
const sizeOf = (s: SizeStep) => Math.round(s.maxEdge * s.maxEdge * s.quality * 0.2);
const scan = { id: 'd1', title: 'Doc', kind: 'scan', pageCount: 1 } as unknown as DocumentRecord;

beforeEach(() => {
  mockSizes.clear();
  mockOriginal = 3_000_000;
  mockBuild.mockReset().mockImplementation(async (title: string, step?: SizeStep) => {
    const uri = `file:///${title}.pdf`;
    mockSizes.set(uri, step ? sizeOf(step) : mockOriginal);
    return uri;
  });
});

describe('parseTargetKb', () => {
  it('reads whole numbers, also in Arabic, Urdu and Hindi digits', () => {
    expect(parseTargetKb(' 200 ')).toBe(200);
    expect(parseTargetKb('٢٠٠')).toBe(200);
    expect(parseTargetKb('۲۰۰')).toBe(200);
    expect(parseTargetKb('२००')).toBe(200);
  });
  it('refuses text, decimals and sizes out of range', () => {
    for (const bad of ['', 'abc', '1.5', '-200', '19', String(MAX_TARGET_KB + 1)]) expect(parseTargetKb(bad)).toBeNull();
  });
});

describe('fitToSize', () => {
  const build = async (s: SizeStep) => ({ size: sizeOf(s), output: s });

  it('steps get smaller from first to last', () => {
    const sizes = SIZE_STEPS.map(sizeOf);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });
  it('finds the sharpest fitting step for every possible limit', async () => {
    for (const [i, step] of SIZE_STEPS.entries()) {
      expect(await fitToSize(sizeOf(step), build)).toEqual({ fits: true, size: sizeOf(step), output: SIZE_STEPS[i] });
    }
  });
  it('returns the smallest version when nothing fits', async () => {
    const last = SIZE_STEPS[SIZE_STEPS.length - 1];
    expect(await fitToSize(10, build)).toEqual({ fits: false, size: sizeOf(last), output: last });
  });
});

describe('shrinkToTarget', () => {
  it.each([100, 200, 500])('leaves a file under %i KB on disk', async (kb) => {
    const r = await shrinkToTarget(scan, kbToBytes(kb));
    expect(r.fits).toBe(true);
    expect(r.before).toBe(3_000_000);
    expect(r.after).toBeLessThanOrEqual(kb * 1000);
    // Builds share one file name: what is on disk must be the version we report.
    expect(mockSizes.get(r.uri)).toBe(r.after);
  });
  it('keeps the full quality file when it is already small enough', async () => {
    mockOriginal = 90_000;
    expect(await shrinkToTarget(scan, kbToBytes(100))).toMatchObject({ after: 90_000, fits: true });
    expect(mockBuild).toHaveBeenCalledTimes(1);
  });
  it('says so when the limit cannot be reached', async () => {
    expect((await shrinkToTarget(scan, kbToBytes(20))).fits).toBe(false);
  });
  it('returns a small imported PDF unchanged', async () => {
    mockSizes.set('file:///in.pdf', 150_000);
    const pdf = { ...scan, kind: 'pdf', sourceUri: 'file:///in.pdf' } as DocumentRecord;
    expect(await shrinkToTarget(pdf, kbToBytes(200))).toEqual({ uri: 'file:///in.pdf', before: 150_000, after: 150_000, fits: true });
  });
});
