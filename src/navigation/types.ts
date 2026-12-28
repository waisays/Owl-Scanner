// types.ts - Typed route params for every navigator. Screens use these types so that
// navigate() calls and route params are checked at compile time.
import type { SpecialMode } from '../config/captureModes';
import type { ScanMode } from '../types/models';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type TabParamList = {
  Home: undefined;
  /** focusSearch: open with the search field focused (from the Home search pill). */
  Library: { focusSearch?: boolean } | undefined;
  Toolbox: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  /** Optional target: scan straight into a folder or append to a document. */
  Scan: { folderId?: string | null; documentId?: string | null; mode?: SpecialMode } | undefined;
  ScanReview: undefined;
  /**
   * expo-camera multi-shot capture (fallback when the ML Kit scanner is missing).
   * append: add to the scan being reviewed instead of starting a new one.
   */
  CameraCapture: { folderId?: string | null; documentId?: string | null; mode?: ScanMode; append?: boolean } | undefined;
  /** Manual corner adjust for one scan-draft page (fallback for automatic page detection). */
  DraftCrop: { pageId: string };
  /** offerContact: a business card was just saved, ask whether to make a contact from it. */
  Document: {
    documentId: string;
    offerContact?: boolean;
    /** Made with "Pictures to PDF": build the PDF and open the share sheet right away. */
    sharePdf?: boolean;
  };
  Folder: { folderId: string };
  PageViewer: { documentId: string; initialIndex: number };
  PageEditor: { pageId: string };
  /** Recognized text of one page (pageId) or of every page of the document. */
  ReadText: { documentId: string; pageId?: string };
  /** On-device translation of already recognized text. */
  Translate: { text: string };
  Settings: undefined;
  /** Signed-in account: name, plan, tasks left, password, log out, delete account. */
  Account: undefined;
  /** Owl Pro offer (price and limits from src/config/plans.ts); reason 'limit' = daily limit reached. */
  Paywall: { reason?: 'limit' } | undefined;
  /** Document-level PDF tools (src/services/pdfTools). */
  PdfTool: { tool: PdfToolKind };
  /** Contact details read from the pages of a business card scan. */
  Contact: { documentId: string };
  /** Put a hand-drawn signature on a document. */
  Sign: { documentId: string };
  /** Remove private parts from a document for good (new PDF, services/redact). */
  Redact: { documentId: string };
  /** How every feature works (src/config/guide.ts). */
  Guide: undefined;
  /** QR / barcode reader (expo-camera). */
  CodeScanner: undefined;
  /** Trashed documents: restore or delete for good. */
  Trash: undefined;
  /** Private documents behind a fingerprint / screen-lock check. */
  Vault: undefined;
  /** App and company info, legal links and legal notice (src/config/brand.ts). */
  About: undefined;
};

/** Account screens, shown while signed out (the app requires an account). */
export type AuthStackParamList = {
  Welcome: undefined;
  Login: { email?: string } | undefined;
  Register: undefined;
  ForgotPassword: { email?: string } | undefined;
};

export type AuthScreenProps<T extends keyof AuthStackParamList> = NativeStackScreenProps<AuthStackParamList, T>;

export type PdfToolKind = 'merge' | 'split' | 'protect' | 'numbers' | 'compress' | 'arrange' | 'stamp';

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

// Lets useNavigation() know the root param list without passing generics everywhere.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
