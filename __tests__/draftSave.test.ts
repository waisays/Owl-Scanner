// draftSave.test.ts - Saving a scan draft keeps the whole original photo of an auto-cropped
// page as the page's original (so "Start over" in the page editor can reach the uncropped
// photo again), while pages that were never cropped keep one file for both.
import { saveDraftAsDocument } from '../src/services/storage';
import type { NewPage } from '../src/db/pages';
import type { DraftPage } from '../src/types/models';

const mockCopies: Array<[string, string]> = [];
const mockInserted: NewPage[][] = [];

jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(dir: string | { uri: string }, name?: string) {
      const base = typeof dir === 'string' ? dir : dir.uri;
      this.uri = name ? `${base}/${name}` : base;
    }
    copySync(dest: { uri: string }) {
      mockCopies.push([this.uri, dest.uri]);
    }
    moveSync() {}
    delete() {}
    get exists() {
      return true;
    }
  }
  return { File };
});
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => ({
      resize: () => ({
        renderAsync: async () => ({ saveAsync: async () => ({ uri: 'file:///tmp/thumb.jpg', width: 360, height: 480 }) }),
      }),
    }),
  },
}));
jest.mock('@cantoo/pdf-lib', () => ({ PDFDocument: {} }));
jest.mock('../src/db/documents', () => ({}));
jest.mock('../src/db/pages', () => ({
  insertDocumentWithPages: jest.fn(async (_doc: unknown, pages: NewPage[]) => {
    mockInserted.push(pages);
  }),
}));
jest.mock('../src/utils/paths', () => ({
  deleteDocumentFiles: jest.fn(),
  deleteFileQuietly: jest.fn(),
  documentDir: (id: string) => `file:///docs/${id}`,
  draftDir: () => 'file:///draft',
  ensureDir: (dir: string) => ({ uri: dir }),
  toFileUri: (uri: string) => uri,
}));

describe('saveDraftAsDocument', () => {
  beforeEach(() => {
    mockCopies.length = 0;
    mockInserted.length = 0;
  });

  it('copies the original photo of a cropped page and stores it as the original', async () => {
    const cropped: DraftPage = {
      id: 'a',
      uri: 'file:///draft/crop.jpg',
      width: 600,
      height: 800,
      crop: {
        original: { uri: 'file:///draft/photo.jpg', width: 1200, height: 1600 },
        quad: [{ x: 1, y: 1 }, { x: 600, y: 1 }, { x: 600, y: 800 }, { x: 1, y: 800 }],
        source: 'auto',
        confidence: 0.9,
      },
    };
    const plain: DraftPage = { id: 'b', uri: 'file:///draft/scan.jpg', width: 600, height: 800 };
    await saveDraftAsDocument('Doc', null, [cropped, plain]);

    const [rows] = mockInserted;
    expect(rows).toHaveLength(2);
    expect(rows[0].originalUri).toMatch(/-original\.jpg$/);
    expect(mockCopies.some(([from, to]) => from === 'file:///draft/photo.jpg' && to === rows[0].originalUri)).toBe(true);
    expect(rows[0].imageUri).not.toBe(rows[0].originalUri);
    // Never cropped: no extra file, the database falls back to imageUri.
    expect(rows[1].originalUri).toBeUndefined();
  });

  it('does not copy anything extra when "whole photo" was chosen (page = original)', async () => {
    const whole: DraftPage = {
      id: 'c',
      uri: 'file:///draft/photo.jpg',
      width: 1200,
      height: 1600,
      crop: { original: { uri: 'file:///draft/photo.jpg', width: 1200, height: 1600 }, quad: null, source: 'manual', confidence: 0 },
    };
    await saveDraftAsDocument('Doc', null, [whole]);
    expect(mockInserted[0][0].originalUri).toBeUndefined();
    expect(mockCopies.filter(([from]) => from === 'file:///draft/photo.jpg')).toHaveLength(1);
  });
});
