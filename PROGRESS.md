# Owl Scanner - Progress

Checklist of all build phases. Tick items as they are committed and pushed.
The phase plan is derived from the stack and feature scope in `.claude/agents/dev.md`.

## Phase a - Foundation (project, identity, app shell)
- [x] Expo SDK 58 TypeScript project in repo root, all native deps installed
- [x] app.config.ts (package `com.owlscanner.app`, permissions, AdMob test ids, env keys)
- [x] eas.json (development, preview = APK, production = AAB)
- [x] .gitignore, .env.example
- [ ] README.md starting with "Resume work on another PC"
- [ ] PROGRESS.md (this file)
- [ ] src/ folder structure (navigation, theme, components, screens, services, db, store, i18n, utils, types)
- [ ] Theme: colors, typography, spacing, radii, shadows
- [ ] Original OwlLogo SVG component
- [ ] App icon, adaptive icon, splash, notification icon generated from the owl SVG
- [ ] i18n setup with en, de, ur (RTL handling)
- [ ] Utils: ids, paths, errors, dates, permissions (rationale + open settings)
- [ ] Toast / error feedback component
- [ ] SQLite schema, migrations runner, repositories (folders, documents, pages)
- [ ] Zustand stores (settings, documents)
- [ ] Navigation: RootStack + BottomTabs with center floating owl-eye Scan button
- [ ] Core components: Card, Screen, Button, EmptyState, ListItem
- [ ] Tab screens: Home, Library, Toolbox, Profile, Settings (language switch)
- [ ] Supabase folder skeleton: initial migration with RLS
- [ ] `npx tsc --noEmit` and `npx expo-doctor` clean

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
