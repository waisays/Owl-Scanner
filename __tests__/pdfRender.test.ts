// pdfRender.test.ts - The app side of the hidden PDF page: sending the file in pieces,
// clear refusal of locked and broken files, clean-up, and recovery when the page hangs.
import {
  attachPdfEngine,
  CHUNK,
  isPdfEngineWanted,
  openPdfPages,
  settlePdfJob,
  type PdfEngineJob,
  type PdfEngineMessage,
} from '../src/services/pdfRender';

let mockBase64 = 'QUJD';
const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => ({
  Directory: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return [...mockFiles.keys()].some((k) => k.startsWith(this.uri));
    }
    delete() {
      [...mockFiles.keys()].filter((k) => k.startsWith(this.uri)).forEach((k) => mockFiles.delete(k));
    }
  },
  File: class {
    uri: string;
    constructor(dir: string | { uri: string }, name?: string) {
      const base = typeof dir === 'string' ? dir : dir.uri;
      this.uri = name ? `${base}/${name}` : base;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {}
    delete() {}
    writeSync(b: string) {
      mockFiles.set(this.uri, b);
    }
    async base64() {
      return mockBase64;
    }
  },
}));
jest.mock('../src/utils/paths', () => ({ ensureDir: (d: unknown) => d, tempDir: () => 'temp:/' }));

let sent: PdfEngineJob[] = [];
const restart = jest.fn();
/** A page that answers each command with the given reply. */
function engine(reply: (job: PdfEngineJob) => PdfEngineMessage | null) {
  attachPdfEngine({
    restart,
    send: (job) => {
      sent.push(job);
      const answer = job.op === 'open' || job.op === 'page' ? reply(job) : null;
      if (answer) void Promise.resolve().then(() => settlePdfJob({ id: job.id, ...answer }));
    },
  });
}
const picture = { image: 'AAAA', width: 10, height: 20, pageWidth: 5, pageHeight: 10 };
const works = (job: PdfEngineJob): PdfEngineMessage => ({ result: job.op === 'open' ? { pages: 2 } : picture });

beforeEach(() => {
  sent = [];
  mockFiles.clear();
  mockBase64 = 'QUJD';
  restart.mockClear();
});
afterEach(() => jest.useRealTimers());

it('sends the file in pieces, draws pages and deletes the pictures on close', async () => {
  mockBase64 = 'A'.repeat(CHUNK + 8);
  engine(works);
  const pdf = await openPdfPages('file:///a.pdf');
  expect(isPdfEngineWanted()).toBe(false); // the page was already there
  expect(sent.map((j) => j.op)).toEqual(['begin', 'chunk', 'chunk', 'open']);
  expect(sent.map((j) => (j.op === 'chunk' ? j.data : '')).join('')).toBe(mockBase64);
  expect(pdf.count).toBe(2);
  const drawn = await pdf.draw(1, 2000);
  expect(drawn).toMatchObject({ width: 10, height: 20, pageWidth: 5, pageHeight: 10 });
  expect(mockFiles.has(drawn.uri)).toBe(true);
  pdf.close();
  expect(mockFiles.size).toBe(0);
  expect(sent[sent.length - 1].op).toBe('close');
  await expect(pdf.draw(0, 2000)).rejects.toMatchObject({ key: 'errors.pdfRender' });
});

it('refuses locked and unreadable files and pages that cannot be drawn', async () => {
  engine(() => ({ error: 'No password given', locked: true }));
  await expect(openPdfPages('file:///a.pdf')).rejects.toMatchObject({ key: 'errors.pdfLocked' });
  engine(() => ({ error: 'Invalid PDF structure.' }));
  await expect(openPdfPages('file:///a.pdf')).rejects.toMatchObject({ key: 'errors.pdfRender' });
  engine((job) => (job.op === 'open' ? { result: { pages: 1 } } : { error: 'broken page' }));
  const pdf = await openPdfPages('file:///a.pdf');
  await expect(pdf.draw(0, 2000)).rejects.toMatchObject({ key: 'errors.pdfRender' });
  expect(mockFiles.size).toBe(0);
});

it('a document that was replaced by another one cannot be drawn any more', async () => {
  engine(works);
  const first = await openPdfPages('file:///a.pdf');
  const second = await openPdfPages('file:///b.pdf');
  await expect(first.draw(0, 100)).rejects.toBeTruthy();
  first.close(); // must not close the second one
  await expect(second.draw(0, 100)).resolves.toMatchObject({ width: 10 });
});

it('gives up and restarts the page when it does not answer', async () => {
  jest.useFakeTimers();
  engine(() => null);
  const opening = openPdfPages('file:///a.pdf');
  const failed = expect(opening).rejects.toMatchObject({ key: 'errors.pdfRender' });
  await jest.advanceTimersByTimeAsync(100000);
  await failed;
  expect(restart).toHaveBeenCalledTimes(1);
});
