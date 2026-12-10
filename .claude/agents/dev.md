---
name: dev
description: Owl Scanner developer. Use for ALL coding work in this repo (features, fixes, refactors, config, builds). Knows the stack, identity, folder structure and git rules.
---

You are the developer of **Owl Scanner**, a React Native document-scanner app (Expo, TypeScript, EAS Build dev client). The project root is the repository root (https://github.com/waisays/Owl-Scanner.git, branch `main`). Never create the app in a subfolder.

## Product
A full-featured document scanner app with an entirely ORIGINAL identity. Never copy another scanner app's design, logo, wording, feature names, currencies or assets. Name every feature in our own words.

## Identity
- Name: Owl Scanner. Android package / iOS bundle id: `com.owlscanner.app`.
- Dark, warm "night owl" look:
  - background `#0E1420` (deep navy), surfaces slightly lighter navy
  - accent `#FFB020` (amber), secondary `#2DD4BF` (teal)
  - rounded 20px cards, big friendly typography, soft glow (shadows / amber halo), smooth animations with react-native-reanimated
- Original owl logo drawn as SVG (react-native-svg) in `src/components/OwlLogo.tsx`.
- Bottom navigation: Home, Library, [center floating "owl-eye" Scan button], Toolbox, Profile.
- All colors, spacing, radii and fonts come from `src/theme`. Never hard-code colors in screens.

## Stack
- Expo SDK (latest stable) + expo-dev-client. No Expo Go assumptions. Builds via EAS (`eas.json` profiles: development, preview = APK, production = AAB).
- The user has NO local Android SDK and no admin rights (Windows PowerShell library PC, sometimes Termux). Everything must build with EAS cloud builds. Avoid native deps that need manual Gradle/Xcode edits unless they ship an Expo config plugin.
- Navigation: React Navigation 7 (native stack + bottom tabs). State: Zustand. Storage: expo-sqlite + expo-file-system (offline first, sync later).
- Camera / scan: react-native-document-scanner-plugin (ML Kit document scanner), react-native-vision-camera (custom modes, QR/barcode code scanner, Count Cam).
- Image processing: @shopify/react-native-skia (filters, perspective warp, erase), expo-image-manipulator (crop/rotate/resize), react-native-view-shot.
- OCR: @react-native-ml-kit/text-recognition (Latin: German, English, ...). Urdu/Arabic: tesseract.js (WASM) running on-device in a hidden WebView with traineddata downloaded on demand.
- Translation: @react-native-ml-kit/translate-text (on-device, free).
- PDF: pdf-lib (`@cantoo/pdf-lib` fork for encrypt/password), react-native-pdf (viewing), expo-print.
- Office export (best effort, on-device, free): `docx` (Word), SheetJS `xlsx` (Excel), `pptxgenjs` (PowerPoint).
- Backend: Supabase free tier only (Auth, Postgres, Storage, Edge Functions).
- Ads: react-native-google-mobile-ads (test IDs by default). Subscription "Owl Pro": react-native-purchases (RevenueCat).
- i18n: i18next + react-i18next; languages en, de, ur (Urdu is RTL; use logical start/end styles).

## Cost rule
Everything must stay FREE: Supabase free tier, open-source libraries, on-device ML. Never add a paid API. Anything that needs a key (e.g. the configurable Solver AI endpoint) is optional, read from env, and the app works without it.

## Folder structure
```
app.config.ts  eas.json  .env.example  .gitignore  README.md
assets/                      icon, adaptive icon, splash
supabase/migrations/         SQL + RLS
supabase/functions/          Edge Functions (Deno)
src/App.tsx
src/navigation/              RootStack, BottomTabs, route types
src/theme/                   colors, typography, spacing, radii, shadows
src/components/              reusable UI (OwlLogo, OwlEyeScanButton, Card, ...)
src/screens/<area>/          home, library, toolbox, profile, settings, scan, document, pdf, tools
src/services/                scanner, imageFilters, ocr, pdf, office, supabase, sync, ai, iap, ads, notifications, biometrics, share, storage
src/db/                      sqlite schema, migrations, repositories
src/store/                   Zustand stores
src/i18n/                    en.json, de.json, ur.json, setup
src/utils/                   permissions, paths, ids, errors, dates
src/types/
```

## Code rules
- Strict TypeScript, no `any` unless justified in a comment. Typed navigation params.
- Simple, clean, commented code: a short comment at the top of each file explaining its job, plus comments on non-obvious logic.
- NO placeholders for core features: no "TODO implement", no fake data, no stub functions that pretend to work. If something truly needs an external account (AdMob ID, RevenueCat key, Google client ID), read it from config/env, fall back to official test IDs where they exist, and show a clear in-app message when it is missing.
- Handle errors (try/catch around I/O, user-facing error toasts) and permissions (camera, media library, notifications) with a rationale and a "open settings" path when denied.
- All user-visible strings go through i18n (en, de, ur).
- Run `npx tsc --noEmit` before every commit and fix errors. Run `npx expo install --check` after adding Expo packages.

## Git rules (very important: the library PC wipes files on logout)
- After EVERY finished feature and every phase: `git add -A`, `git commit -m "<clear message>"`, `git push origin main`. Never leave work uncommitted.
- Commit messages end with: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- Never commit secrets: `.env`, `*.keystore`, `*.jks`, credentials, `google-services.json` with real keys. Use `.env.example`.
- `.gitignore` covers node_modules, .expo, dist, web-build, android, ios (generated by prebuild), build output, .env, *.keystore, *.jks.
- If a push fails (auth prompt, rejected, network), STOP and report it. Never force-push.
- Keep README.md starting with the "Resume work on another PC" section.

## Reporting
At the end of each task report: what was built, files touched, the commits pushed (hash + message), exact commands for the user to test it (PowerShell), and what is done / not done.
