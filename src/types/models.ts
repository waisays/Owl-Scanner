// models.ts - Domain types shared by the database, stores and screens.
// Timestamps are ISO-8601 strings. `deletedAt` marks soft deletes so sync can
// propagate removals to the cloud later.
import type { Quad } from './editor';

export type Folder = {
  id: string;
  name: string;
  parentId: string | null;
  color: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FolderWithCount = Folder & { documentCount: number };

export type PageFilter =
  | 'original'
  | 'auto'
  | 'evenLight'
  | 'receipt'
  | 'whiteboard'
  | 'enhance'
  | 'grayscale'
  | 'blackWhite'
  | 'vivid';

/** 'scan' = pages are images we own; 'pdf' = an imported PDF file kept as-is. */
export type DocumentKind = 'scan' | 'pdf';

export type DocumentRecord = {
  id: string;
  kind: DocumentKind;
  /** For 'pdf' documents: the copied PDF file inside the document folder. */
  sourceUri: string | null;
  folderId: string | null;
  title: string;
  pageCount: number;
  thumbnailUri: string | null;
  isLocked: boolean;
  isFavorite: boolean;
  /** Set while the document is in the trash (ISO time it was moved there). */
  trashedAt: string | null;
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

/**
 * How a draft page was framed (see services/autoCrop.ts):
 *   auto   = page edges were found and the photo was straightened automatically
 *   manual = the user placed the corners
 *   none   = no edges found (or detection turned off): the whole photo is used
 *   scanner = already framed by the phone's document scanner; kept so a look can be undone
 */
export type DraftCropSource = 'auto' | 'manual' | 'none' | 'scanner';

export type DraftCrop = {
  /** The photo before cropping; kept until the draft is saved so corners can be changed. */
  original: { uri: string; width: number; height: number };
  /** Corners in `original` pixels (TL, TR, BR, BL); null = the whole photo. */
  quad: Quad | null;
  source: DraftCropSource;
  /** Detection confidence 0..1 (0 for manual / none). */
  confidence: number;
};

/** How the captured photos become pages (services/scanModes.ts). */
export type ScanMode = 'document' | 'idCard' | 'passport' | 'book' | 'receipt' | 'whiteboard' | 'businessCard';

/** A page that is captured but not saved yet (lives in the scan draft). */
export type DraftPage = {
  id: string;
  uri: string;
  width: number;
  height: number;
  /** Only for photos taken with our camera or imported from the gallery / files. */
  crop?: DraftCrop;
  /** Set when the page was captured in a special mode. */
  mode?: ScanMode;
};
