# Owl Scanner

## Resume work on another PC

The library PC wipes local files on logout. Everything lives on GitHub, so on any PC:

```powershell
git clone https://github.com/waisays/Owl-Scanner.git
cd Owl-Scanner
npm install
copy .env.example .env   # optional: fill in keys you have, every value is optional
npx tsc --noEmit         # type check
npm test                 # jest: translations (all 11 languages), backend, auth
npx expo start --dev-client
```

In Termux the same commands work (use `cp` instead of `copy`).

Before you log out: `git add -A`, `git commit -m "..."`, `git push origin main`.
See `PROGRESS.md` for what is done and what comes next.

## What it is

Owl Scanner is a free, offline-first document scanner for Android and iOS built with
Expo (SDK 58), TypeScript and an EAS development client. Dark "night owl" look:
deep navy, amber accent, teal secondary.

## Building (no local Android SDK needed)

**Test APK without any PC:** GitHub > Actions > "Android test APK" > newest run > Artifacts >
`owl-scanner-apk`. Builds after every app change on `main`, or start one with "Run workflow".

Store and dev-client builds run in the free EAS cloud tier:

```powershell
npm install -g eas-cli
eas login
eas build -p android --profile development   # dev client APK (install once on the phone)
eas build -p android --profile preview       # standalone test APK
eas build -p android --profile production    # Play Store AAB
```

After installing the development APK, run `npx expo start --dev-client` and scan the QR
code with the installed Owl Scanner dev app.

## Quick design preview (no build needed)

**Expo Go on the phone** (install "Expo Go" from the Play Store; it must support SDK 58):

```powershell
npx expo start --go            # same Wi-Fi as the phone: scan the QR code with Expo Go
npx expo start --go --tunnel   # phone on another network / library Wi-Fi blocks it
```

`expo-dev-client` is installed, so plain `npx expo start` targets the dev build; `--go`
(or pressing `s` in the terminal) switches to Expo Go. Everything opens; the document
scanner, text reading, translation and the PDF viewer show a "needs the full Owl
Scanner app" card there, because their native code is not part of Expo Go.

**Browser:** `npx expo start --web` (or `npx expo export --platform web` and serve
`dist/` with COOP/COEP headers). The page editor and native features show the same card.

Native-only packages are loaded only through `src/native/*` (lazy `require` with a
fallback); never import them at the top of a screen or service.

## Environment

Copy `.env.example` to `.env`. All values are optional; without them the app works fully
offline, uses Google's official AdMob test ids, and hides cloud / Pro features with a
clear message. For EAS builds add the same values with `eas env:create`.

## Project layout

```
src/App.tsx           app root (providers, db init, navigation)
src/navigation/       root stack, bottom tabs, typed routes
src/theme/            colors, typography, spacing, radii, shadows
src/components/       reusable UI (OwlLogo, OwlEyeScanButton, Card, ...)
src/screens/<area>/   home, library, toolbox, profile, settings, ...
src/services/         scanner, ocr, pdf, supabase, ...
src/db/               sqlite schema, migrations, repositories
src/store/            zustand stores
src/i18n/             en, de, ur (RTL)
src/utils/            ids, paths, errors, dates, permissions
supabase/             SQL migrations with RLS, Edge Functions
scripts/              asset generation (icons from the owl SVG)
```

Everything is free: Supabase free tier, open-source libraries, on-device ML Kit.
