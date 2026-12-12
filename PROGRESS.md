# Owl Scanner - Progress

Checklist of all build phases. Tick items as they are committed and pushed.
The phase plan is derived from the stack and feature scope in `.claude/agents/dev.md`.

## Phase a - Foundation (project, identity, app shell) - DONE
- [x] Expo SDK 58 TypeScript project in repo root, all native deps installed
- [x] app.config.ts (package `com.owlscanner.app`, permissions, AdMob test ids, env keys)
- [x] eas.json (development, preview = APK, production = AAB)
- [x] .gitignore, .env.example
- [x] README.md starting with "Resume work on another PC"
- [x] PROGRESS.md (this file)
- [x] src/ folder structure (navigation, theme, components, screens, services, db, store, i18n, utils, types)
- [x] Theme: colors, typography, spacing, radii, shadows, motion timings
- [x] Original OwlLogo SVG component + original line icon set (src/components/Icon.tsx)
- [x] App icon, adaptive icon, splash, notification icon, favicon generated from the owl SVG (`npm run icons`)
- [x] i18n setup with en, de, ur (typed keys, device-language detection, RTL handling)
- [x] Utils: ids (UUID v4), paths, errors, dates, permissions (rationale + open settings)
- [x] Toast feedback (toastStore + ToastHost)
- [x] SQLite schema v1, migrations runner (PRAGMA user_version), folder/document repositories
- [x] Zustand stores: settings (persisted), library, toast
- [x] Navigation: RootStack + BottomTabs with custom floating tab bar and animated owl-eye Scan button
- [x] Core components: Card, Screen, Button, EmptyState, ListItem, SectionHeader, PromptModal, ToolTile, DocumentRow
- [x] Screens: Home (stats, recent), Library (folders create/rename/delete), Toolbox, Scan mode picker, Profile, Settings (language, haptics, clear temp files)
- [x] Supabase: initial migration with RLS + private "pages" storage bucket policies; env-driven client (null when not configured)
- [x] `npx tsc --noEmit` clean, `npx expo-doctor` 20/20, `npx expo install --check` up to date, Metro Android bundle builds

Notes for later phases:
- expo-doctor: the two `@react-native-ml-kit/*` packages are excluded from the React Native
  Directory check (they are only flagged "untested on New Architecture"; they run through the
  legacy-module interop layer). Verify OCR/translate on a real device in phase d.
- Switching between LTR (en/de) and RTL (ur) needs an app restart; the app tells the user.
- Toolbox tiles and Scan modes show a "Soon" note until their phase delivers them.

## Phase b - Scanning and import - DONE (code complete, NOT yet type-checked or device-tested)
- [x] ML Kit document scanner (auto edge detection, multi-page) - `src/services/scanner.ts`
- [x] Import images from gallery, import PDFs/files (PDFs kept as-is, page count via pdf-lib)
- [x] Save scans as documents with pages in SQLite (schema v2) + file system (`src/services/storage.ts`)
- [x] Scan review screen: reorder, remove, retake, scan more, add photos, name, target folder,
      "add to document" mode, discard confirmation (`src/screens/scan/ScanReviewScreen.tsx`)
- [x] Routes registered for ScanReview, Document, Folder, PageViewer (before this they were
      typed but missing from RootStack, so saving a scan would have failed to navigate)

Verification status: the PC used for this step has no Node.js, so `npx tsc --noEmit`,
`npx expo-doctor` and `npx expo install --check` have NOT been run since phase a. Run them
first on a machine with Node and fix anything they report. The library APIs used were
checked against the published type definitions (expo-file-system 58.0.17,
expo-image-manipulator 58, react-native-document-scanner-plugin 2.0.4, react-native-pdf 7).

## Phase c - Library and page editor
- [x] Library: search (document names + page OCR text, all folders, debounced), sort
      (last changed, newest, name, most pages; saved in settings, also used in folders),
      multi-select by long-press in Library, search results and folders (select all, move to
      folder, delete; Android back leaves selection) - `src/hooks/useDocumentSelection.tsx`
- [x] Document view: page grid (long-press: move earlier/later, delete page), imported PDF
      view (react-native-pdf), add pages, rename, move to folder, delete
- [x] Page viewer: swipeable full-screen pages
- [x] Folder screen: documents in a folder, scan/add photos into it, rename, delete
- [x] Page editor (`src/screens/document/PageEditorScreen.tsx`, opened from the page
      long-press menu and the page viewer's Edit button). NOT yet type-checked or device-tested.
  - [x] Crop with four free corners = perspective straightening (Skia, homography in
        `src/services/imageFilters.ts`), rotate left/right and resize (expo-image-manipulator)
  - [x] Skia looks: original, crisp, grey, ink (black/white), vivid, with a quick preview
  - [x] Markup: pen (notes/signature, 3 inks), eraser (paints paper white), text at a tapped
        spot, repeated diagonal watermark (`src/components/editor/MarkupOverlay.tsx`)
  - [x] Undo through every applied step, "Start over" from the original capture (original_uri
        is never overwritten), discard prompt, thumbnail refresh when page 1 changes
- [ ] Still open in the editor: automatic edge re-detection in the crop tool, a true
      pixel eraser (removing ink from the photo itself), pinch-zoom while drawing, moving or
      resizing placed text, a separate saved-signature library

Type check: `npx tsc --noEmit` is clean (0 errors) as of the library search/sort/select step,
covering all phase b and c code. Still to do on a device
check the perspective crop result, the colour of each look (Skia colour-matrix offsets are
assumed to be in the 0..1 range), text/watermark font rendering and positions in Urdu (RTL).

## Preview runtimes - DONE
- [x] Web preview (`npx expo start --web`): metro.config.js (wasm assets, COOP/COEP),
      PdfViewer web variant (iframe), SQLite opens in the background with a timeout,
      no file folders on web, page editor shows a "full app" card
- [x] Expo Go (`npx expo start --go`): native-only packages (document scanner, ML Kit OCR
      and translate, react-native-pdf, vision-camera, ads, purchases, notifications) load
      lazily via `src/native/*`; missing features show `FullAppCard` (en/de/ur)

## Phase d - OCR and translation
- [x] ML Kit Latin OCR (German, English, ...), copy/share/edit text - `src/services/ocr.ts`,
      `src/screens/document/ReadTextScreen.tsx` (one page: editable + save; whole document:
      all pages with headings). Opened from the page viewer header, the page long-press menu
      and the document "More" menu. Unread pages are read on open; editing a page image
      clears its stored text. Uses expo-clipboard (new native module: needs a new dev build).
- [ ] Urdu/Arabic OCR via tesseract.js in hidden WebView, traineddata on demand
- [x] On-device translation with ML Kit translate-text - `src/services/translate.ts`,
      `src/screens/document/TranslateScreen.tsx` (16 languages incl. en/de/ur/ar, swap,
      last pair remembered, paragraph-by-paragraph so line breaks survive, copy/share).
      Opened from the text screen's Translate button. Language packs download on first use.
- [x] Searchable document text stored in SQLite (pages.ocr_text, matched by Library search)

## Phase e - PDF and office export
- [ ] Export to PDF (pdf-lib), page size/quality options
- [ ] PDF viewer (react-native-pdf)
- [ ] PDF tools: merge, split, reorder, compress, password protect (@cantoo/pdf-lib)
- [ ] Office export: Word (docx), Excel (xlsx), PowerPoint (pptxgenjs)
- [ ] Share / save to device / print (expo-print)

## Phase f - Toolbox and smart cameras
- [ ] QR / barcode reader and generator (vision-camera code scanner)
- [ ] Count Cam (object counting)
- [ ] ID card / book / whiteboard modes
- [ ] Optional "Owl Solver" AI endpoint (env-driven, hidden when not configured)

## Phase g - Cloud, security, notifications
- [ ] Supabase Auth (email + Google Sign-In)
- [ ] Sync of documents/pages to Supabase Storage + Postgres (offline first)
- [ ] Edge Functions (Deno) where needed
- [ ] Biometric lock for app / locked documents
- [ ] Local notifications (reminders)

## Phase h - Monetization and release
- [ ] AdMob banners/interstitials (test ids by default)
- [ ] "Owl Pro" subscription via RevenueCat (paywall, restore)
- [ ] Profile and settings polish, onboarding
- [ ] Store listing assets, production AAB build via EAS
