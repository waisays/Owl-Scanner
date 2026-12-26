// safety.test.ts - Guards for data loss and wrong plans found in the review of 2026-12-26:
// transactions never overlap, one unreadable picture does not lose the others, an old Pro
// end date counts as free, and no code uses the asynchronous File.write().
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { runTransaction } from '../src/db/database';
import { isPlanPro } from '../src/services/session';
import { normalizeImages } from '../src/services/storage';

jest.mock('expo-sqlite', () => ({}));
jest.mock('../src/db/documents', () => ({}));
jest.mock('../src/db/pages', () => ({}));
jest.mock('../src/utils/paths', () => ({ draftDir: () => 'draft:/', ensureDir: (d: string) => d, toFileUri: (u: string) => u }));
jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(dir: string, name?: string) {
      this.uri = name ? `${dir}/${name}` : dir;
    }
    moveSync() {}
  },
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => ({
      renderAsync: async () => {
        if (uri.includes('bad')) throw new Error('unreadable');
        return { width: 100, height: 50, saveAsync: async () => ({ uri: `saved-${uri}`, width: 100, height: 50 }) };
      },
    }),
  },
}));

beforeEach(() => jest.spyOn(console, 'warn').mockImplementation(() => undefined));
afterEach(() => jest.restoreAllMocks());

it('runs transactions one after another, also after a failed one', async () => {
  const log: string[] = [];
  let open = false;
  const db = {
    withTransactionAsync: async (task: () => Promise<void>) => {
      if (open) throw new Error('cannot start a transaction within a transaction');
      open = true;
      try {
        await task();
      } finally {
        open = false;
      }
    },
  } as unknown as Parameters<typeof runTransaction>[0];
  const step = (name: string, fail = false) =>
    runTransaction(db, async () => {
      log.push(`${name} start`);
      await new Promise((r) => setTimeout(r, 5));
      if (fail) throw new Error(name);
      log.push(`${name} end`);
    });
  const results = await Promise.allSettled([step('a'), step('b', true), step('c')]);
  expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  expect(log).toEqual(['a start', 'a end', 'b start', 'c start', 'c end']);
});

it('keeps the good pictures of a batch and fails only when none can be read', async () => {
  expect(await normalizeImages(['1.jpg', 'bad.jpg', '2.jpg'])).toHaveLength(2);
  await expect(normalizeImages(['bad.jpg'])).rejects.toMatchObject({ key: 'errors.import' });
});

it('treats Pro with an end date in the past as free', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  expect(isPlanPro({ plan: 'pro', planUntil: null }, now)).toBe(true); // lifetime
  expect(isPlanPro({ plan: 'pro', planUntil: '2027-01-01 00:00:00.000Z' }, now)).toBe(true);
  expect(isPlanPro({ plan: 'pro', planUntil: '2026-12-01 00:00:00.000Z' }, now)).toBe(false);
  expect(isPlanPro({ plan: 'free', planUntil: null }, now)).toBe(false);
  expect(isPlanPro(null, now)).toBe(false);
});

it('never writes files with the asynchronous File.write()', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
  const hits = files(join(__dirname, '..', 'src'))
    .filter((f) => /\.tsx?$/.test(f))
    .filter((f) => /\b(out|file|source|dest)\.write\(/.test(readFileSync(f, 'utf8')));
  expect(hits).toEqual([]);
});
