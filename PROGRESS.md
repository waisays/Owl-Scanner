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

## Phase b - Scanning and import
- [ ] ML Kit document scanner (auto edge detection, multi-page)
- [ ] Import images from gallery, import PDFs/files
- [ ] Save scans as documents with pages in SQLite + file system
- [ ] Scan review screen (reorder, delete, retake)

## Phase c - Library and page editor
- [ ] Library: folders, search, sort, rename, move, delete, multi-select
- [ ] Document view: page grid, page viewer
- [ ] Editor: crop, rotate, resize (expo-image-manipulator)
- [ ] Skia filters (original, enhance, grayscale, black/white, colour boost), perspective warp
- [ ] Eraser, signature, text and watermark overlays

## Phase d - OCR and translation
- [ ] ML Kit Latin OCR (German, English, ...), copy/share/edit text
- [ ] Urdu/Arabic OCR via tesseract.js in hidden WebView, traineddata on demand
- [ ] On-device translation with ML Kit translate-text
- [ ] Searchable document text stored in SQLite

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
