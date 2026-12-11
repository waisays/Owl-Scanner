// models.ts - Domain types shared by the database, stores and screens.
// Timestamps are ISO-8601 strings. `deletedAt` marks soft deletes so sync can
// propagate removals to the cloud later.

export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
  color: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FolderWithCount = Folder & { documentCount: number };

export type PageFilter = 'original' | 'enhance' | 'grayscale' | 'blackWhite' | 'vivid';

export type DocumentRecord = {
  id: string;
  folderId: string | null;
  title: string;
  pageCount: number;
  thumbnailUri: string | null;
  isLocked: boolean;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Page = {
  id: string;
  documentId: string;
  position: number;
  imageUri: string;
  originalUri: string;
  width: number;
  height: number;
  filter: PageFilter;
  rotation: number;
  ocrText: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LibraryStats = {
  documents: number;
  pages: number;
  folders: number;
};
