// scanDraftStore.ts - The pages captured in the current session, before they are saved.
// The review screen edits this list (reorder, remove, retake); saving turns it into a
// new document or appends it to `targetDocumentId`. Draft image files live in the temp
// draft folder and are deleted when pages are removed or the draft is cleared.
import { create } from 'zustand';
import { discardDraftFiles, draftPageFiles } from '../services/storage';
import type { DraftPage, ScanMode } from '../types/models';

/** `mode` = how the draft was started; "Scan more" on the review screen continues in it. */
type DraftTarget = {
  folderId: string | null;
  documentId: string | null;
  mode: ScanMode;
  /** Started with "Pictures to PDF": after saving, the PDF is made and shared at once. */
  toPdf: boolean;
};

type ScanDraftState = DraftTarget & {
  pages: DraftPage[];
  /** Starts a fresh draft (drops any old pages) aimed at a folder or document. */
  begin: (target?: Partial<DraftTarget>) => void;
  add: (pages: DraftPage[]) => void;
  replace: (id: string, page: DraftPage) => void;
  /**
   * Swaps in a new version of the same page (e.g. new corners). Only files the new
   * version no longer uses are deleted, so the kept original photo survives.
   */
  update: (id: string, page: DraftPage) => void;
  remove: (id: string) => void;
  /** Moves a page by `delta` places (-1 = earlier, +1 = later). */
  move: (id: string, delta: number) => void;
  setFolder: (folderId: string | null) => void;
  /** Clears the draft. Pass deleteFiles=false after saving (files were already handled). */
  clear: (deleteFiles?: boolean) => void;
};

export const useScanDraftStore = create<ScanDraftState>()((set, get) => ({
  pages: [],
  folderId: null,
  documentId: null,
  mode: 'document',
  toPdf: false,

  begin: (target) => {
    discardDraftFiles(get().pages);
    set({
      pages: [],
      folderId: target?.folderId ?? null,
      documentId: target?.documentId ?? null,
      mode: target?.mode ?? 'document',
      toPdf: target?.toPdf ?? false,
    });
  },
  add: (pages) => set({ pages: [...get().pages, ...pages] }),
  replace: (id, page) => {
    const old = get().pages.find((p) => p.id === id);
    if (old) discardDraftFiles([old]);
    set({ pages: get().pages.map((p) => (p.id === id ? page : p)) });
  },
  update: (id, page) => {
    const old = get().pages.find((p) => p.id === id);
    if (!old) return;
    const keep = new Set(draftPageFiles(page));
    const unused = draftPageFiles(old).filter((uri) => !keep.has(uri));
    unused.forEach((uri) => discardDraftFiles([{ id: old.id, uri, width: 0, height: 0 }]));
    set({ pages: get().pages.map((p) => (p.id === id ? page : p)) });
  },
  remove: (id) => {
    const old = get().pages.find((p) => p.id === id);
    if (old) discardDraftFiles([old]);
    set({ pages: get().pages.filter((p) => p.id !== id) });
  },
  move: (id, delta) => {
    const pages = [...get().pages];
    const from = pages.findIndex((p) => p.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= pages.length) return;
    const [page] = pages.splice(from, 1);
    pages.splice(to, 0, page);
    set({ pages });
  },
  setFolder: (folderId) => set({ folderId }),
  clear: (deleteFiles = true) => {
    if (deleteFiles) discardDraftFiles(get().pages);
    set({ pages: [], folderId: null, documentId: null, mode: 'document', toPdf: false });
  },
}));
