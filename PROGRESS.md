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
- [x] Automatic edge re-detection in the crop tool ("Find edges", services/autoCrop.ts)
- [x] Smart erase (removes ink from the photo itself), one-tap improvement, looks for all pages
- [ ] Still open in the editor: pinch-zoom while drawing, moving or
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
- [x] Urdu/Arabic OCR via tesseract.js in hidden WebView, traineddata on demand -
      `src/services/tesseract.ts`, `src/components/TesseractHost.tsx` (commit a8fdf87)
- [x] On-device translation with ML Kit translate-text - `src/services/translate.ts`,
      `src/screens/document/TranslateScreen.tsx` (16 languages incl. en/de/ur/ar, swap,
      last pair remembered, paragraph-by-paragraph so line breaks survive, copy/share).
      Opened from the text screen's Translate button. Language packs download on first use.
- [x] Searchable document text stored in SQLite (pages.ocr_text, matched by Library search)

## Redesign (light theme default) - groups done so far
- [x] Theme system: light (default) + dark palettes, live switch (applyTheme + makeStyles),
      UI kit in src/components/ui (SearchPill, CategoryChips, DocumentCard, CarouselSection,
      FolderCard, Grid, Skeleton) - commit 6b7b290
- [x] Home redesign (shelves: recent, favourites, folders; skeletons) - 6b7b290
- [x] Library + Folder redesign (search pill, category chips, grid/list, favourites) - e87e4c3
- Remaining redesign work moved into MASTER PLAN phase 2.

# MASTER PLAN (from the user; replaces all older open items). Work in order.

Fixed decisions: all tools open to everyone; free plan = 6 tasks/day (was 20; a task = one
processing action that produces a result; browsing/viewing/searching/organising are free);
Owl Pro = 29.99 EUR/year, 4.99 EUR/month or 59.99 EUR lifetime, unlimited, no ads; price/limit/names ONLY in src/config/plans.ts.
Languages and accounts: REPLACED by MASTER PLAN UPDATE 2 below (11 languages, mandatory
account, no guest mode). Backend: PocketBase at https://owl.pdfsimpler.com (created by the
user; EXPO_PUBLIC_API_URL; the app must not crash when it is unreachable).
Payments: Google Play Billing behind src/services/billing/ (+ StripeProvider stub for a
future web version; NO Stripe in the Android app); DEV-only "simulate Pro" switch.

## Phase 1 - Expo Go stability - DONE (code; verify in Expo Go on a phone)
- [x] Every src/native wrapper checks native registration (TurboModuleRegistry.get /
      NativeModules / UIManager / expo optional module) BEFORE require; never loaded in
      Expo Go or web; nothing throws during render (fixes Scan screen crash in Expo Go) - 18f671e
- [x] Core flow in Expo Go: capture with expo-camera, gallery, crop, filters, save,
      PDF export, OCR fallback via tesseract.js in a WebView
      - camera: `src/screens/scan/CameraCaptureScreen.tsx` (used when ML Kit scanner is
        missing), retake via system camera; OCR: ML Kit for Latin, Tesseract otherwise (a8fdf87)
      - PDF export: `src/services/pdf.ts` (pdf-lib, fit or A4 pages) + `src/services/share.ts`,
        Document "More" menu: Share as PDF / Share as PDF (A4) / Share PDF (imported)
- [x] "Needs the full app" card only where truly impossible, always with the fallback
      (PDF viewer: open in another app; Translate: send text to a translator app; Scan:
      camera fallback; OCR: Tesseract; page editor card only in the web preview)

## Phase 2 - Full design on every screen - DONE (code; check on a phone in both themes)
- [x] Toolbox: ToolCard grid in Import / Convert / Edit / Smart sections, tool search,
      working tools wired (scan, photos, files, share as PDF, edit pages, read text,
      translate via document picker sheet); later tools show a Soon pill
- [x] Profile: identity card with library stats, Owl Pro card, night-owl switch, links
- [x] Scan screen: glowing hero card for smart scan, mode cards (gallery, files; code,
      ID card, book marked Soon), destination chip when scanning into a folder/document
- [x] Document view: round quick actions (add pages, PDF, read text, favourite, more),
      PDF chip, page thumbnails with number badges and soft shadows
- [x] Page editor toolbars: icon tab bar (crop, rotate, looks, markup) with amber active
      pill, round undo / start-over buttons, new crop, rotate, undo, pen icons
- [x] Paywall (`src/screens/paywall/PaywallScreen.tsx`) + `src/config/plans.ts` (single
      source for plan names, 4.99 EUR price, 20 tasks/day). Subscribe button explains that
      subscriptions open with the store release until phase 6 billing is connected
- [x] Settings: Appearance section (light / dark / same as phone), new sun, moon, device icons
- [x] Onboarding: 3 skippable welcome slides on first start (`src/screens/onboarding`),
      persisted settings.onboardingDone
- [x] Empty states (amber halo, configurable action icon), bottom sheets (selection
      haptic, labelled backdrop, divider before destructive rows), skeletons (document,
      folder), haptics (selection tick, error buzz on every error toast)
- [x] Accessibility and font scaling: per-variant font-scale caps in AppText, headings
      announced as headers, ListItem rows read as one label and wrap to 2 lines, tab bar
      labels capped; icon-only buttons checked for labels

## Phase 3 - Activate every tool (free, on-device first) + docs/TOOLS_STATUS.md
- [x] docs/TOOLS_STATUS.md (tool-by-tool status; keep it updated)
- [x] PDF tools group 1: Join PDFs, Password lock (AES-256), Shrink size -
      `src/services/pdfTools.ts`, `src/screens/tools/PdfToolScreen.tsx`, opened from Toolbox
- [x] PDF tools group 2: Split / extract pages ("1-3, 5, 8-"), Page numbers
- [x] Office export (best effort, on-device): Word (OCR text), Excel (lines to rows/cells),
      PowerPoint (page images) - `src/services/office.ts`, Toolbox Convert cards
- [x] QR / barcode reader (expo-camera, also in Expo Go): live and from photo, smart
      actions per code type, torch, history - `src/screens/tools/CodeScannerScreen.tsx`
- [x] Pages as pictures: save every page to the photo library, long stitched image (Skia)
      - `src/services/imageExport.ts`; imported PDFs not supported (no renderer)
- [x] Trash: SQLite v3 (`documents.trashed_at`), delete = move to trash, Trash screen
      (Profile > Trash) with restore / delete for good / empty, auto-purge after 30 days
- [x] App lock (Settings > Privacy): fingerprint / face / screen lock at start and after
      30 s in the background - `src/services/biometrics.ts`, `src/components/AppLockGate.tsx`
- [x] Vault: documents.is_locked hides a document from library, search, stats and tool
      pickers; Vault screen (Profile > Vault) opens after a fingerprint / screen-lock check;
      Document More menu: Move to / Remove from Vault. Note: trashed Vault documents are
      listed by title in the Trash.
- [x] Edge detect + auto perspective crop on capture/import, manual corner adjust fallback
      (pageDetect.ts, autoCrop.ts, DraftCropScreen) - needs a check on real photos.
      Saved pages keep the whole photo as their original (editor "Start over" un-crops)
- [x] ID card / passport and book modes (`services/scanModes.ts`); device check still open
- [x] Passport, receipt, whiteboard and business card modes (`services/scanModes.ts`,
      `services/evenLight.ts`, `services/contact.ts`); device check still open
- [ ] Filters, import (images, PDF, Word), OCR in 8 languages,
      translate, smart erase, enhance, Solver AI (env provider, no client paid key)
- [ ] QR/barcode; PDF create/merge/split/extract/reorder/rotate/delete; compress,
      password, sign, watermark, text, annotate, redact, page numbers; PDF to images /
      long image; images to PDF; Word/Excel/PPT best effort
  - [x] Done: QR/barcode, create (scan -> PDF), merge, split/extract, compress, password,
        page numbers, pages as images / long image, Word/Excel/PPT, images to PDF (Toolbox
        "From photos" -> document -> Share PDF / any PDF tool)
  - [x] Arrange pages: reorder / turn / leave out pages of any document (scans and imported
        PDFs) -> new PDF (`services/pagePlan.ts`, `pdfTools.arrangePages`,
        `components/tools/PageArranger.tsx`, PdfTool 'arrange')
  - [x] Watermark & text: diagonal watermark or top / bottom line on every page of any
        document (`pdfTools.stampText`; Latin as PDF text, other scripts as a Skia text
        picture via `services/textImage.ts`) - device check: Urdu/Arabic/Hindi rendering
  - [x] Shrink to a size limit: 100 / 200 / 500 / 1000 KB or a typed size (`services/targetSize.ts`,
        `pdfTools.shrinkToTarget`) - device check: readability of small limits on real scans
  - [ ] Shrink to a size limit for imported PDFs (re-encode the pictures inside the PDF)
  - [x] Sign and redact ("Black out") for scans and imported PDFs
  - [ ] Annotate imported PDFs
- [ ] Folders, tags, favourites, trash, search incl. OCR; fingerprint lock + Vault;
      share/print/export; reminders + expiry; daily goal + streak; collage/ID photo; Count Cam

## Phase 4 - (superseded by UPDATE 2 phase A) i18n: 8 languages, picker, RTL, completeness test, OCR/translation settings,
##           offline translation packs (download, size, delete)
- [ ] not started

## Phase 5 - (superseded by UPDATE 2 phases B + C) Accounts (PocketBase): auth, guest mode, delete account, backend/schema.md,
##           import file, backend/README.md, sync queue, usage_daily, limit screen
- [ ] not started

## Phase 6 - Payments structure + ads switch (free plan only, never in the scan flow)
- [x] Daily task limit in the app (usage store + task gate on every processing tool)
- [x] src/services/billing/ (RevenueCat for Google Play, Stripe placeholder), paywall buy +
      restore, DEV simulate Pro
- [x] Server: RevenueCat webhook -> entitlements (backend/pb_hooks/revenuecat.pb.js, secret
      REVENUECAT_WEBHOOK_SECRET from server env; backend/SETUP.md step 4)
- [x] Three plans (yearly first, monthly, lifetime) in the paywall, billing layer and server hook;
      free trial shown only when the store offers it to this user; Pro users cannot buy twice
- [ ] OWNER: upload the changed `backend/pb_hooks/owl_lib.js` to the server (limit 6, new plans);
      if the fallback rules are in use, run `npm run backend:setup` again
- [ ] OWNER: Play Console subscriptions `owl_pro_monthly` (4.99) and `owl_pro_yearly` (29.99, offer:
      7-day free trial for new customers), one-time product `owl_pro_lifetime` (59.99), RevenueCat project + Android key in EAS
      env (EXPO_PUBLIC_REVENUECAT_ANDROID_KEY), webhook secret on the server
- [x] Ads switch (free plan only, never in the scan flow): src/config/ads.ts rules, consent
      first (UMP), banner on Home / Library / Toolbox, Settings "Ad privacy choices"
- [ ] OWNER: AdMob account, app id (ADMOB_ANDROID_APP_ID) + banner unit
      (EXPO_PUBLIC_ADMOB_BANNER_ANDROID) in EAS env, consent message in AdMob Privacy & messaging

## Phase 7 - Quality: jest-expo tests, docs/TESTING.md, expo-doctor, web export, dead
##           code, secrets check, .env.example, README (npx.cmd / npm.cmd on Windows)
- [ ] not started

## Phase 8 - Play Store readiness (prepare only): eas.json, versionCode, permissions +
##           docs/PERMISSIONS.md, docs/PLAY_STORE.md, /legal (en, de), BRAND.md + Owly moods
- [ ] not started

# MASTER PLAN UPDATE 2 (from the user, 2026-12-13). Work in this order NOW.
Unfinished phase 3 items above stay open for later. Replaces the guest-mode decision and
the old language list. Status lines: newest group at the top of "Update 2 log".

## Phase A - Languages (11, automatic)
- [x] A1 Device language detection over the ordered locale list with region mapping
      (pt-BR/pt-PT -> pt, zh-CN/zh-Hans -> zh, es-MX -> es, fr-CA -> fr), English fallback;
      Settings: Automatic (follows device changes) or manual; instant switch
- [x] A2 Languages en, de, ur + es, fr, pt, ru, zh (Simplified), hi, ar, id: one JSON each,
      identical keys to en.json, every key translated
- [x] A3 Layout: full RTL for ar/ur (icons, chevrons, alignment, swipes, tab bar, carousels,
      editor toolbars), font fallback for Devanagari/Arabic/Cyrillic/CJK, long words wrap,
      dates/numbers/sizes/prices via Intl with the active locale
- [x] A4 app.config.ts declares all 11 locales (expo-localization supportedLocales); OCR
      default language and translation target follow the app language
- [x] A5 jest: missing/extra/empty keys fail; locale matching tests; docs/TRANSLATION_REVIEW.md

## Phase B - Mandatory account (no guest mode)
- [x] B1 First start: language (auto) -> 3 onboarding slides -> register / log in; nothing
      else reachable when signed out
- [ ] B2 Email + password and Google (PocketBase OAuth2); register (strength hint, terms +
      privacy, 16+), login, forgot password, verification + resend, logout, profile (name,
      email, plan, tasks left today), change password, delete account (password confirm;
      server data, local data, session)
- [x] B3 Session in expo-secure-store, auto refresh, offline after first login, sync queue
      retries; invalid session -> login without losing local documents; translated errors,
      login rate limit, no secrets in logs

## Phase C - Backend: PocketBase on Hostinger
- [x] C1 EXPO_PUBLIC_API_URL (https://owl.pdfsimpler.com) in .env.example; unreachable
      server -> clear message + retry, never a crash
- [ ] C2 /backend: schema.md, pb_schema.json, API rules, SETUP.md (superuser, import, URL,
      SMTP, Google OAuth, backups)
- [ ] C3 Collections users (name, language, plan, plan_until), documents, usage_daily,
      entitlements; own-records rules; 20 tasks/day enforced by pb_hooks (fallback documented);
      Pro only from entitlements; per-user cloud quota in src/config/plans.ts

## Phase D - Legal for Google Play
- [x] D1 docs/web/delete-account.html; privacy policy + terms (en, de) for accounts, stored
      data, deletion, no data selling; all marked "must be reviewed before publishing"

## Phase E - Brand under the user's company
- [x] E1 src/config/brand.ts single source (NEEDS ME placeholders); About ("Owl Scanner by
      <company>"), Impressum screen, settings footer, paywall footer, store listing
- [x] E2 BRAND.md: architecture, naming, voice, logo, colour tokens, future-product checklist

## Phase F - Quality
- [x] F1 Tests: session, auth gate, delete-account (mock server), usage counter,
      entitlements, all 11 languages for new strings; tsc, jest, expo export web;
      PROGRESS.md + docs/TOOLS_STATUS.md updated

## Update 2 log (3-line status per group, newest first)
- Group 3, smart erase and enhance (2026-12-28): page editor > Erase fills brushed marks from the paper around them
  (services/smartErase.ts, no AI). New looks "Improve" (one tap) and "Even light", receipt and whiteboard looks for
  any page, a look for all pages, document > More > "Improve all pages". The old eraser is now called "White-out".
  Fixed: Undo after a look also restores the remembered look. 11 languages; tests: pageEnhance (real pixels).
  Next: Solver AI (group 4).
- Group 2, PDF tools (2026-12-28): new "Black out" (services/redact.ts): all pages become pictures with the boxes
  painted in, in a new PDF; nothing of the source is copied. Imported PDFs are drawn by pdf.js in a hidden WebView
  (assets/pdf-engine.html, rebuild with `npm run pdf-engine`); files that cannot be drawn are refused. New tool
  "Pictures to PDF". Fixed: watermark, text line and page numbers on turned / cropped pages; Split and Arrange could
  keep a left-out page hidden in the file when a link pointed to it. Previews for imported PDFs in Arrange. New
  package expo-asset. 11 languages; tests: redact, pdfRender, arrangePages. Next: smart erase and enhance (group 3).
- Group 1, scan modes (2026-12-28): new passport, receipt (shadows out, faded print darker), whiteboard and
  business card (text -> contact fields -> phone's contact form or .vcf) modes; list in config/captureModes.ts.
  "Scan more", "Retake" and "Adjust corners" keep the mode. Fixed: with our own camera "Scan more" on the review
  screen threw away the pages already captured. New package expo-intent-launcher: needs a new build. 11 languages;
  tests: scanModes, evenLight, contact. Audit: docs/FEATURE_PARITY.md. Next: PDF tools (group 2).
- Review of the whole app (docs/REVIEW.md): 32 findings, the critical one and most high / medium
  ones fixed with tests (__tests__/safety.test.ts); open points and owner tasks are listed there.
- New: sign any document, print, text file, photo shrinking inside imported PDFs, in-app guide for
  every feature (Profile > How it works). "Soon" cards removed from the Toolbox. 11 languages, tests.
- ID card and book capture modes (services/scanModes.ts): front + back at real size on one A4 sheet;
  a book photo is cut at the fold (right page first in Urdu / Arabic). Camera or gallery; a failed
  step keeps the photos as normal pages. 11 languages; __tests__/scanModes.test.ts uses real Skia.
- docs/FEATURE_GAP.md: feature comparison from public sources + build order. Next: signatures.
- Earnings: PRO_PLANS in plans.ts (year / month / lifetime), paywall plan picker with trial and renewal
  text, billing getOffers()/purchase(period), webhook accepts all three products (lifetime = no end
  date, outlasts a subscription), free limit 20 -> 6 tasks/day, terms updated, 11 languages, tests.
- Test APK without a PC: .github/workflows/android-apk.yml (GitHub Actions, debug-signed, arm64).
- Web preview works again: src/native/ads.web.ts keeps the ads package out of the web bundle.
- Shrink size > size limit ("under 200 KB" for visa / job forms): presets + own size in KB; binary
  search over 15 quality steps keeps the sharpest version that fits, says so when impossible (costs
  no task). 1 KB = 1000 bytes so both website conventions pass. Imported PDFs: only re-saved so far.
  11 languages; __tests__/targetSize.test.ts. Next: imported PDFs, then a phone test build.
- Phase 3 Watermark & text (Toolbox > Edit, PdfTool 'stamp'): text + Watermark / Top line /
  Bottom line -> copy to share or keep. Latin = real PDF text; other scripts drawn with the
  phone's fonts (Skia paragraph -> PNG) since pdf-lib's built-in font drops them silently.
  11 languages; tests in __tests__/arrangePages.test.ts. Next: scan modes.
- Phase 3 PDF page tools: "Arrange pages" (Toolbox > Edit): pick a document, reorder / turn /
  leave out pages (scan previews, page numbers for imported PDFs) -> new PDF in the library;
  original untouched. Images to PDF already covered by From photos. 11 languages;
  __tests__/arrangePages.test.ts (real pdf-lib output). Next: PDF watermark + add text.
- Phase 6 ads switch: src/config/ads.ts (free plan only, placements home/library/toolbox, master
  switch EXPO_PUBLIC_ADS_ENABLED, no test ads in release, empty unit placeholder), services/ads.ts
  (UMP consent then SDK start, lazily, so Pro never sees a form), components/AdBanner.tsx, hooks/
  useIsPro.ts, Settings "Ad privacy choices". Expo Go/web: no ads. 11 languages; __tests__/ads.test.ts.
- Auto-crop close-out: flow checked (camera / gallery / files / retake -> detect -> crop ->
  badges -> Adjust corners; no page or errors keep the whole photo; detection on a 480 px copy,
  yields between steps). Gap fixed: saving now keeps the uncropped photo as the page original,
  so the page editor's Start over + Find edges can re-crop later. __tests__/draftSave.test.ts.
- Phase 6 webhook: backend/pb_hooks/revenuecat.pb.js (POST /api/owl/revenuecat, secret from
  server env REVENUECAT_WEBHOOK_SECRET, sandbox only with OWL_ACCEPT_SANDBOX=1). Events ->
  entitlements (purchase/renewal active, refund canceled, billing issue grace, expiration
  expired; late/repeated events ignored) -> users.plan mirror. __tests__/revenuecatHook.test.ts
  (8). Needs the user: secret on the server + webhook in RevenueCat. Next: ads switch.
- Phase 3 scanning: automatic page edges + perspective crop for our camera, gallery and file
  imports (services/pageDetect.ts pure TS detector, services/autoCrop.ts: Skia pixels, crop from
  the kept original, never blocks a capture). Review: badge per page (edges found / check the
  corners / no edges / your corners) + "Adjust corners" (screens/scan/DraftCropScreen.tsx: Find
  edges, Whole photo, Apply). Page editor crop: "Find edges". Settings: "Find page edges".
  11 languages; __tests__/pageDetect.test.ts (12), autoCrop.test.ts (10). Device check needed:
  detection quality on real photos and speed on slow phones. ML Kit scans unchanged.
- Phase 6 billing layer: src/services/billing (BillingProvider; RevenueCat for Google Play with
  the PocketBase user id as store user id; Stripe placeholder for a future web version that
  sells nothing). Paywall: store price, Subscribe (cancelled / pending / failed / activated),
  Restore purchase, clear message when the build cannot sell. DEV-only "Simulate Owl Pro" in
  Settings. 11 languages; __tests__/billing.test.ts. Next: server webhook that writes
  entitlements from RevenueCat events (backend/pb_hooks), then the ads switch.
- Daily task limit wired (phase 6 prep): services/usage.ts (UTC day rules), store/usageStore.ts
  (persisted, offline tasks reported later, daily_limit / missing hook handled), hooks/useTaskGate
  (ensureTask before, taskDone after success). Wired: Document + Toolbox PDF, PDF tools (split
  cancel and "keep" free), Office, images, read text, translate; scan save counted, never blocked.
  Limit -> Owl Pro screen with "back at hh:mm" note (11 languages). Account uses the store.
  __tests__/usage.test.ts (10). Next: phase 6 billing layer + DEV "simulate Pro" switch.
- F1 done: jest 14 suites / 146 tests pass (session + auth gate in auth.test.ts and
  accountDeletion.test.ts, hooks, sync, locales); `npx expo export --platform web` builds;
  TOOLS_STATUS has cloud copy, account and daily limit rows. Next: wire the daily task limit.
- F1 part 2: delete account moved into src/services/accountDeletion.ts (server first, local
  wipe only after the server confirmed, session always ends, sync owner forgotten); account
  gate as pure gateView() in authStore (App.tsx uses it). __tests__/accountDeletion.test.ts:
  gate states, order of calls, wrong password / offline / server refusal change nothing,
  failed local wipe still signs out. Next: expo export web, TOOLS_STATUS, F1 wrap-up.
- F1 part 1: __tests__/backendHooks.test.ts runs the real pb_hooks (usage.pb.js + owl_lib.js)
  in a Node vm imitation of PocketBase's JSVM: 20 free tasks then 429 daily_limit, per user and
  UTC day, Pro unlimited for active/grace entitlements (not expired/cancelled), users.plan
  mirror, deleted users. Next: account deletion + auth gate tests.
- E1 + E2 brand: src/config/brand.ts (COMPANY + support/privacy email = NEEDS ME, legal URLs);
  About screen (Profile > About, Settings footer): by-line, version, privacy/terms/delete
  links, contact, legal notice (Impressum) or a "not complete yet" note; paywall and register
  link terms + privacy (src/services/links.ts). BRAND.md: architecture, naming, voice, Owly
  moods, logo, colour tokens, future-product checklist. 11 languages; __tests__/brand.test.ts.
  Needs the user: company name, address, country, representative, emails (brand.ts + docs/web).
- D1 legal drafts: docs/web/privacy.html, terms.html, delete-account.html (+ legal.css), each
  English + German, marked DRAFT, [PLACEHOLDER]s for company, address, emails, retention.
  Hosting via PocketBase pb_public (backend/SETUP.md step 11). __tests__/legalPages.test.ts
  keeps price/limit equal to plans.ts. Needs the user: fill placeholders, legal review, upload.
- B3 sync queue: cloud copy of document details (title, kind, page count, recognised text;
  never page images or Vault documents) to PocketBase `documents`. SQLite v4 (remote_id,
  sync_rev/synced_rev, attempts, next_at, error); every relevant write raises sync_rev.
  services/syncEngine.ts (tested): create/update/delete, 404 handling, pauses 30 s doubling
  to 6 h, stop on offline/server/rate limit, token refresh on auth; services/sync.ts runs at
  start, on foreground and every minute; account change re-uploads. Account screen: cloud
  copy status + "Upload now". B3 done except Google sign-in (B2, needs the user).
- A5: __tests__/locales.test.ts (all 11 files: missing/extra/empty keys, plural forms per
  Intl.PluralRules, placeholders, i18next registration + runtime switch),
  __tests__/languages.test.ts (locale matching), docs/TRANSLATION_REVIEW.md (review status
  per language, what to check). Phase A done. Next: B2 Google sign-in (PocketBase OAuth2 needs
  the server redirect + a realtime listener in the app; needs the user's Google OAuth client).
- A4: app.config.ts declares the 11 locales (expo-localization supportedLocales, zh-Hans,
  supportsRTL) for Android 13+ per-app language and iOS settings. OCR reads en + de + app
  language, now also es/fr/pt (ML Kit Latin) and ru/zh (Tesseract rus/chi_sim); translation
  starts with "English -> app language" until the user picks a pair (settings v2 migrates the
  old fixed de->en default); Indonesian added to the translator. src/services/languageDefaults.ts
  + tests. Needs a new dev build for the locale declarations. Next: A5.
- A3 part 2: all 11 languages now really registered in i18next (only en/de/ur/es were, the
  others were imported but unused). Header, back arrow and push animation follow the language
  direction (NavigationContainer `direction`); page viewer swipes in reading direction
  (src/i18n/direction.ts, inverted pager until restart); Settings offers "Restart now" while
  native and language direction differ; chevronBack / rotateLeft icons (rotate never mirrors,
  rotate row stays physical); per-script text (no tracking for ar/ur/hi/zh, taller lines,
  Urdu most; system font fallback covers Devanagari/Arabic/Cyrillic/CJK); Android hyphenation,
  wrapping Button/Chip labels. Device check: horizontal carousels/chips in ar/ur (Fabric
  per-view direction), Urdu line heights. Next: A4.
- B2 part 2: Account screen (Profile card -> Account): edit name, email, plan, tasks left
  today (server hook, hidden if missing), change password (re-login), log out, delete account
  (password + confirm; server cascade, then local wipe: rows + files + code history). 11 languages.
  Still open in B: Google sign-in (needs Google OAuth on the server), sync queue retries.
- B1 + B2/B3 part 1: account required. App.tsx AccountGate: AuthStack (welcome, log in,
  register with strength hint + terms + 16+, forgot password) or verify-email screen (resend
  with 60 s pause) before the main app. authStore: session in expo-secure-store, works offline
  after first login, background refresh, rejected token -> login with notice (local documents
  kept), lock after 5 wrong passwords. 11 languages. Next: profile (logout, change password,
  delete account, tasks left), Google sign-in (needs OAuth setup on the server), sync queue.
- C1 part 1: app.config.ts `extra.apiUrl` (EXPO_PUBLIC_API_URL, default https://owl.pdfsimpler.com,
  live: /api/health OK). src/services/api.ts: fetch with timeout, typed ApiError kinds (offline,
  timeout, auth, ...) translated in 11 languages; never throws anything else. expo-secure-store added.
- Recovery + tests: jest + jest-expo set up (`npm test`), backend tests: limit copies stay
  equal to plans.ts, setup.mjs against a mock PocketBase (idempotent, OAuth2, fallback, errors,
  no secrets in output). tsconfig: jest/node types (TS 6 default), backend/ excluded.
- C2/C3 backend (earlier commits 52ba049, 735ef59, 152a390): pb_schema.json, schema.md,
  fallback_rules.json, setup.mjs (`npm run backend:setup`), pb_hooks usage.pb.js + owl_lib.js,
  SETUP.md for the Hostinger VPS. Running setup on the live server needs the user's credentials.
- A3 part 1: src/utils/format.ts (Intl numbers, byte sizes, percent in the active language);
  stats/sizes use it; chevron + undo icons mirror automatically in ar/ur (Icon `reverse` prop).
  Paused A3 for the backend setup script task (Phase C); A3 rest follows after.
- A2 id (Indonesian) added; all 11 languages registered and pass the checker.
  Next: A3 RTL/fonts/Intl formatting, A4 supportedLocales + OCR/translate defaults, A5 jest.
- A2 ar (Arabic, 6 plural forms, RTL) added and registered; checker passes. Next: id.
- A2 hi (Hindi) added and registered; checker passes. Next: ar.
- A2 zh (Simplified Chinese, plural other only) added and registered; checker passes. Next: hi.
- A2 ru (Russian, plural one/few/many/other) added and registered; checker passes. Next: zh.
- A2 pt (Portuguese, Brazilian wording) added and registered; checker passes. Next: ru.
- A2 fr (French) added and registered; checker passes. Next: pt.
- A2 es (Spanish) added and registered; checker `scripts/check-locales.js` passes.
  Locales are written in section chunks and merged (plural many filled for es/fr/pt).
  Next: fr.
- A1 done: `src/i18n/languages.ts` (11 codes, endonyms, matchLocales), Automatic setting
  follows phone changes on resume, instant switch incl. RTL via root Yoga `direction`.
  Next: A2 translation files, one language per commit (es first).
- Plan recorded. Next: A1 language detection + Automatic setting.

## Machine-made translations to review
- All 10 non-English languages were written by the assistant; see docs/TRANSLATION_REVIEW.md.
