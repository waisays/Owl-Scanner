// libraryStore.ts - In-memory view of the library (folders, recent documents, stats),
// loaded from SQLite. Screens call `refresh()` on focus; mutations reload afterwards
// so the UI always reflects what is actually stored.
import { create } from 'zustand';
import * as foldersRepo from '../db/folders';
import * as documentsRepo from '../db/documents';
import type { DocumentRecord, FolderWithCount, LibraryStats } from '../types/models';
import { logError, userMessage } from '../utils/errors';
import { useSettingsStore } from './settingsStore';
import { showToast } from './toastStore';

type LibraryState = {
  folders: FolderWithCount[];
  rootDocuments: DocumentRecord[];
  recentDocuments: DocumentRecord[];
  stats: LibraryStats;
  loading: boolean;
  refresh: () => Promise<void>;
  createFolder: (name: string) => Promise<boolean>;
  renameFolder: (id: string, name: string) => Promise<boolean>;
  deleteFolder: (id: string) => Promise<boolean>;
  /** Bulk actions used by multi-select. folderId null = library root. */
  moveDocuments: (ids: readonly string[], folderId: string | null) => Promise<boolean>;
  deleteDocuments: (ids: readonly string[]) => Promise<boolean>;
};

export const useLibraryStore = create<LibraryState>()((set, get) => {
  /** Runs a mutation, reloads, and reports errors as a toast. Returns success. */
  const mutate = async (label: string, task: () => Promise<unknown>): Promise<boolean> => {
    try {
      await task();
      await get().refresh();
      return true;
    } catch (e) {
      logError(label, e);
      showToast(userMessage(e), 'error');
      return false;
    }
  };

  return {
    folders: [],
    rootDocuments: [],
    recentDocuments: [],
    stats: { documents: 0, pages: 0, folders: 0 },
    loading: false,

    refresh: async () => {
      set({ loading: true });
      try {
        const [folders, rootDocuments, recentDocuments, stats] = await Promise.all([
          foldersRepo.listFolders(),
          documentsRepo.listDocumentsInFolder(null, useSettingsStore.getState().documentSort),
          documentsRepo.listRecentDocuments(8),
          documentsRepo.getLibraryStats(),
        ]);
        set({ folders, rootDocuments, recentDocuments, stats });
      } catch (e) {
        logError('library.refresh', e);
        showToast(userMessage(e), 'error');
      } finally {
        set({ loading: false });
      }
    },

    createFolder: (name) => mutate('library.createFolder', () => foldersRepo.createFolder(name)),
    renameFolder: (id, name) =>
      mutate('library.renameFolder', () => foldersRepo.renameFolder(id, name)),
    deleteFolder: (id) => mutate('library.deleteFolder', () => foldersRepo.deleteFolder(id)),
    moveDocuments: (ids, folderId) =>
      mutate('library.moveDocuments', () => documentsRepo.moveDocuments(ids, folderId)),
    deleteDocuments: (ids) =>
      mutate('library.deleteDocuments', () => documentsRepo.deleteDocuments(ids)),
  };
});
