# Feature parity

One row per feature that a leading scanner app offers in public, and where Owl Scanner stands.
Checked against our code on 2026-12-28, not only against PROGRESS.md; updated after each group of new features.
Shorter overview with the build order: [FEATURE_GAP.md](FEATURE_GAP.md). Per-tool details:
[TOOLS_STATUS.md](TOOLS_STATUS.md).

**Sources, read on 2026-12-28:** the app's public website (home page) and its App Store page (US and
UK). Its Google Play page could not be read (the page came back without its text), so nothing here is
based on it. Public pages do not list every tool; add a row when one is found. Nothing was taken from
that app: names, texts, pictures and design here and in Owl Scanner are our own.

**Status:** Done = works in our code · Half = works with a clear limit, see the note · Missing = not
built · Not possible for free = needs paid servers, services or data. "Done" means finished and tested
in code; most tools still need a check on a real phone.

## Capture

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Camera scan with page edges and straightening | Done | `src/services/scanner.ts`, `src/services/pageDetect.ts` | Google scanner on the phone, own camera as fallback |
| Many pages in one scan | Done | `src/screens/scan/ScanReviewScreen.tsx` | Reorder, retake, remove before saving |
| Pictures and PDFs from the phone | Done | `src/hooks/useCaptureFlow.ts` | Password-protected PDFs: see docs/REVIEW.md no. 15 |
| ID card, both sides on one sheet | Done | `src/services/scanModes.ts` | Real size on A4 |
| Passport | Done | `src/services/scanModes.ts` | Photo page at real size, one sheet per passport |
| ID templates for other card types | Missing | | Only bank-card and passport size |
| Open book, two pages split | Done | `src/services/scanModes.ts` | Cut at the fold; right page first in Urdu / Arabic |
| Receipt | Done | `src/services/evenLight.ts` | Shadows removed, faded print darker; amounts are not read out |
| Whiteboard | Done | `src/services/evenLight.ts` | White background, stronger colours |
| Business card to contact | Done | `src/screens/tools/ContactScreen.tsx` | Fields are a best guess the user corrects |
| Projected slides | Half | `src/services/pageDetect.ts`, `src/services/office.ts` | A normal scan and "To slides" work; no own mode |
| Test papers, removing handwriting, collecting questions | Missing | | |
| QR codes and barcodes | Done | `src/screens/tools/CodeScannerScreen.tsx` | |
| ID photo with set sizes and background | Missing | | Cutting out a person needs an on-device model (free ones exist) |
| Counting objects | Missing | | |
| Measuring lengths with the camera | Missing | | |
| Very large items stitched from several photos | Missing | | |
| Scrolling screenshots | Missing | | |

## Clean-up and page editing

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Looks: crisp, grey, ink, vivid, receipt, whiteboard | Done | `src/services/imageFilters.ts` | One page or all pages of a document |
| One-tap improvement | Done | `src/services/evenLight.ts` | Light, contrast and sharpness, measured per page; no AI |
| Shadow removal, even background | Done | `src/services/evenLight.ts` | Any page; coloured paper turns white |
| Removing marks (smart erase) | Done | `src/services/smartErase.ts` | Brushed by hand, filled from the paper around; lines or text below the mark do not come back |
| Removing fingers, creases, bleed-through, screen patterns | Half | `src/services/smartErase.ts` | Fingers and creases by hand with smart erase; nothing automatic, no screen patterns |
| Crop, turn, resize | Done | `src/screens/document/PageEditorScreen.tsx` | |
| Pen and text on a scanned page | Done | `src/components/editor/MarkupOverlay.tsx` | |
| Changing printed text in a picture | Missing | | |
| Several pages as a collage | Half | `src/services/imageExport.ts` | One long picture; no free layout |
| Restoring old photos | Not possible for free | | Good results need large AI models on a server |
| Detecting manipulated pictures | Not possible for free | | No reliable free method; a wrong answer would mislead users |

## Text and translation

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Reading text from pages, edit, copy, share | Done | `src/screens/document/ReadTextScreen.tsx` | Scans only, not imported PDFs |
| Many reading languages | Half | `src/services/ocr.ts`, `src/services/tesseract.ts` | 13 languages; the other app names 41 |
| Text file | Done | `src/services/office.ts` | |
| Translating recognised text | Done | `src/screens/document/TranslateScreen.tsx` | On the phone, 17 languages |
| Translation inside the picture, side by side | Missing | | |
| Search in names and page text | Done | `src/db/documents.ts` | |
| Search by meaning (AI) | Missing | | |

## Convert

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Pictures to PDF | Done | `src/hooks/useCaptureFlow.ts`, `src/services/pdf.ts` | Own tool: choose, check, share as one PDF |
| PDF to pictures | Half | `src/services/imageExport.ts` | Scans only; the page renderer of the black-out tool could be used for imported PDFs |
| To Word, Excel, slides | Half | `src/services/office.ts` | From scans, text only, simple tables; not from imported PDFs |
| Word, Excel, slides to PDF | Missing | | |
| Website to PDF | Missing | | |
| Reading and editing Markdown or Word files | Missing | | |

## PDF tools

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Join | Done | `src/services/pdfTools.ts` | |
| Split, take pages out | Done | `src/services/pdfTools.ts` | |
| Reorder, turn, delete pages | Done | `src/components/tools/PageArranger.tsx` | Makes a new PDF; previews for the first 60 pages of imported PDFs |
| Watermark, text line, page numbers | Done | `src/services/pdfTools.ts` | Also upright on turned and cropped pages |
| Password | Done | `src/services/pdfTools.ts` | AES-256 |
| Shrink, also under a size limit | Done | `src/services/targetSize.ts` | |
| Sign | Done | `src/screens/tools/SignScreen.tsx` | Drawn signature, not a certified one |
| Sending a document to others to sign | Missing | | Needs server work |
| Blacking out private parts | Done | `src/screens/tools/RedactScreen.tsx`, `src/services/redact.ts` | Scans and imported PDFs; the new PDF holds only pictures of the pages, so nothing covered is left in it. Marked by hand, no automatic search |
| Notes and highlights on imported PDFs | Missing | | Scanned pages have pen and text |
| Editing text, looks and erasing inside imported PDFs | Missing | | |

## Library and safety

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Folders, sort, select several | Done | `src/screens/library/LibraryScreen.tsx` | No folders inside folders in the screens |
| Trash | Done | `src/screens/library/TrashScreen.tsx` | 30 days |
| Locking documents | Done | `src/screens/library/VaultScreen.tsx`, `src/components/AppLockGate.tsx` | Vault and app lock with the phone's own lock |
| Locking a folder with its own password | Half | `src/screens/library/VaultScreen.tsx` | Single documents only |
| Tags | Missing | | |
| Suggested names from the content | Missing | | Names use date and time |
| Special place for IDs | Missing | | A normal folder or the Vault works |

## Share, cloud, accounts

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Sending files to other apps | Done | `src/services/share.ts` | Mail, messengers, cloud apps through the share sheet |
| Print | Done | `src/services/share.ts` | |
| Link with password and expiry date | Missing | | Planned; needs new rules and storage space on our server |
| Comments and working together | Missing | | Needs server work |
| Same documents on every device | Half | `src/services/sync.ts` | Uploads names, page counts and text only; no page pictures, no download to a second phone |
| Automatic upload to other clouds | Missing | | By hand through the share sheet |
| Large cloud storage | Not possible for free | | Storage costs money per user |
| Fax | Not possible for free | | Every fax is paid |
| Switching between accounts | Half | `src/store/authStore.ts` | Log out and in; both accounts see the documents on the phone (docs/REVIEW.md no. 18) |

## AI helpers and platforms

| Feature | Status | Screen or file | Note |
|---|---|---|---|
| Asking questions about a document, step-by-step solutions | Missing | | Only empty settings in `src/services/config.ts`; needs a free or own AI address |
| Android | Done | `eas.json`, `.github/workflows/android-apk.yml` | Not in the store yet |
| iPhone and iPad | Half | `app.config.ts` | Configured, never built; a store release needs a paid Apple account |
| Computer and web version | Half | `metro.config.js`, `src/native/pdf.web.tsx` | Browser preview only, keeps no files |
| Help for every tool inside the app | Done | `src/screens/profile/GuideScreen.tsx` | |
| App languages | Done | `src/i18n/locales/` | 11, with right-to-left |
