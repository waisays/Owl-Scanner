# Owl Scanner - Tools status

What each tool does today, where it runs and what it needs. Everything is free and
on-device unless noted. "Expo Go" = works in the Expo Go preview; "Full app" = needs our
own EAS build (native modules).

| Tool | Status | Runs in | Where in code | Notes |
|---|---|---|---|---|
| Smart document scan | Working | Full app (ML Kit); Expo Go uses own camera screen | `services/scanner.ts`, `screens/scan/CameraCaptureScreen.tsx` | Own camera, gallery and file imports: automatic page edges + perspective crop (`services/pageDetect.ts`, `services/autoCrop.ts`), corners adjustable on the review screen; setting "Find page edges" |
| From photos | Working | Expo Go + full app | `hooks/useCaptureFlow.ts` | |
| Pictures to PDF | Working (device check open) | Expo Go + full app | `hooks/useCaptureFlow.ts` (`toPdf`), `screens/document/DocumentScreen.tsx` | Gallery pictures, check, name, then the share sheet opens with one PDF; the pictures also stay as a document |
| Import files (PDF, images) | Working | Expo Go + full app | `services/storage.ts` (`importPdf`) | Word import: not yet |
| Crop / perspective / rotate / resize | Working | Expo Go + full app | `screens/document/PageEditorScreen.tsx`, `services/imageFilters.ts` | "Find edges" places the corners automatically (pure TypeScript detector) |
| Looks (filters) | Working | Expo Go + full app | `services/imageFilters.ts` (Skia) | |
| Markup: pen, eraser, text, watermark | Working | Expo Go + full app | `components/editor/MarkupOverlay.tsx` | Eraser paints paper white |
| Read text (OCR) | Working | Full app (ML Kit Latin: en, de, es, fr, pt, tr, ro, id) + Tesseract (Expo Go; ur, ar, hi, ru, zh) | `services/ocr.ts`, `services/tesseract.ts`, `services/languageDefaults.ts` | Reads English + German + the app language; Tesseract downloads engine + language data once (internet) |
| Translate | Working | Full app (ML Kit) | `services/translate.ts` | 17 languages incl. all 11 app languages; starts as English -> app language; Expo Go: "send to a translator app" fallback |
| Share as PDF (fit / A4) | Working | Expo Go + full app | `services/pdf.ts`, `services/share.ts` | |
| Join PDFs | Working | Expo Go + full app | `services/pdfTools.ts` (`mergeDocuments`) | Result is a new PDF document in the library |
| Password lock | Working | Expo Go + full app | `services/pdfTools.ts` (`protectDocument`) | AES-256, shared copy only |
| Shrink size | Working | Expo Go + full app | `services/pdfTools.ts` (`shrinkDocument`, `shrinkToTarget`), `services/targetSize.ts` | Two levels, or a size limit (100 / 200 / 500 / 1000 KB or typed). Scans re-encoded; imported PDFs: photos inside are re-encoded, text stays |
| Split / extract pages | Working | Expo Go + full app | `services/pdfTools.ts` (`extractPages`, `parsePageRanges`) | Pages like "1-3, 5, 8-"; result is a new PDF document |
| Arrange pages | Working | Expo Go + full app | `services/pagePlan.ts`, `services/pdfTools.ts` (`arrangePages`), `components/tools/PageArranger.tsx` | Reorder, turn (90° steps) and leave out pages of a scan or imported PDF; makes a new PDF, the original stays. Imported PDFs show drawn previews (first 60 pages, then page numbers). Left-out pages are emptied before copying, so links cannot carry their content along (same for Split) |
| Watermark & text | Working | Expo Go + full app (not web) | `services/pdfTools.ts` (`stampText`), `services/textImage.ts` | Large diagonal watermark or a small top / bottom line on every page, as a copy. Latin text is real PDF text; other scripts are a sharp picture made with the phone's fonts (Skia). Upright and inside the visible part on turned and cropped pages |
| Page numbers | Working | Expo Go + full app | `services/pdfTools.ts` (`addPageNumbers`) | "n / N" at the visible bottom centre, also on turned and cropped pages; share or keep |
| Reorder / delete pages inside a document | Working | Expo Go + full app | `screens/document/DocumentScreen.tsx` | Scans directly in the document; imported PDFs through "Arrange pages" and "Split" (new PDF) |
| Sign | Working (device check open) | Expo Go + full app | `services/signature.ts`, `pdfTools.signDocument`, `screens/tools/SignScreen.tsx` | Up to 5 signatures, only on the phone; vector lines on any page of a scan or PDF; new copy. Not a certified digital signature |
| Print | Working (device check open) | Expo Go + full app | `services/share.ts` (`printPdf`) | System print window |
| Text file | Working | Expo Go + full app | `services/office.ts` | Recognized text as .txt (UTF-8) |
| How it works | Working | everywhere | `config/guide.ts`, `screens/profile/GuideScreen.tsx` | Steps for every tool, built from the app's own labels |
| Black out (redact) | Working (device check open) | Expo Go + full app (not web) | `services/redact.ts`, `services/pdfRender.ts`, `components/PdfRenderHost.tsx`, `screens/tools/RedactScreen.tsx` | Every page becomes a new picture with the boxes painted in, in a new PDF without text, fonts, notes, attachments or file details. Imported PDFs are drawn by pdf.js inside the app (offline; only some Asian fonts load a table from the internet). Locked, damaged or undrawable PDFs are refused. The original stays unredacted |
| Annotate imported PDF | Not yet | | | Scans: pen/text markup works in the page editor |
| Save as pictures / long image | Working | Expo Go + full app | `services/imageExport.ts` | Scans only (imported PDFs would need a PDF renderer); pictures go to the photo library, long image is shared |
| To Word / Excel / slides | Working (best effort) | Expo Go + full app (text needs OCR: ML Kit or Tesseract) | `services/office.ts` | Word: text per page; Excel: lines to rows, 2+ spaces split cells; slides: page images. Scans only |
| QR / barcode reader | Working | Expo Go + full app (expo-camera) | `services/codes.ts`, `screens/tools/CodeScannerScreen.tsx` | Live or from a photo; links, Wi-Fi, e-mail, phone, SMS, map, contact, product numbers; on-device history (50) |
| Count Cam | Not yet | | | Phase 3 |
| Owl Solver (AI) | Not yet | | | Phase 3; optional env endpoint, no paid key in the app |
| ID card mode | Working (device check open) | Expo Go + full app | `services/scanModes.ts`, `config/captureModes.ts` | Front + back at real size on one A4 sheet |
| Passport mode | Working (device check open) | Expo Go + full app | `services/scanModes.ts` | Photo page at real size (125 x 88 mm), one A4 sheet per passport, no question about a back side |
| Book mode | Working (device check open) | Expo Go + full app | `services/scanModes.ts` | Two pages cut at the fold; right page first in ur / ar |
| Receipt mode | Working (device check open) | Expo Go + full app | `services/scanModes.ts`, `services/evenLight.ts` | Removes shadows, grey, strong contrast for faded print. The plain photo stays as the page's original (page editor > Start over) |
| Whiteboard mode | Working (device check open) | Expo Go + full app | `services/scanModes.ts`, `services/evenLight.ts` | White background, stronger marker colours. Large filled areas (wider than about 8 % of the picture) get lighter in the middle; strong reflections stay |
| Business card mode | Working (device check open) | Expo Go + full app (text needs OCR) | `services/contact.ts`, `services/contactShare.ts`, `screens/tools/ContactScreen.tsx` | Reads the card and fills in name, job, company, phones, email, website, address; the user corrects them. Android: opens the phone's own contact form, no contacts permission. Everywhere: shares a .vcf file. Also in a document's More menu. Front and back of one card are two separate contacts. "Add to contacts" needs a new build (expo-intent-launcher) |
| Trash | Working | Expo Go + full app | `db/documents.ts` (`trashDocuments`, `restoreDocuments`), `screens/library/TrashScreen.tsx` | Deleting moves to trash (files kept); restore or delete for good; auto-removed after 30 days at app start |
| App lock | Working | Expo Go + full app | `services/biometrics.ts`, `components/AppLockGate.tsx` | Settings > Privacy; needs a phone screen lock |
| Vault | Working | Expo Go + full app | `db/documents.ts` (`setLocked`), `screens/library/VaultScreen.tsx` | Hidden from lists/search; opens after biometric or screen-lock check |
| Cloud copy (sync) | Working (needs backend setup) | Expo Go + full app | `services/sync.ts`, `services/syncEngine.ts`, `db/sync.ts` | Names, page counts and text to the account (no images, no Vault); retries with growing pauses; Account screen shows status |
| Account (sign in, verify, delete) | Working | Expo Go + full app | `store/authStore.ts`, `services/auth.ts`, `services/accountDeletion.ts` | Email + password; Google sign-in not yet (needs the owner's Google OAuth client) |
| Daily task limit (6 free) | Working | Expo Go + full app | `backend/pb_hooks/usage.pb.js`, `services/usage.ts`, `store/usageStore.ts`, `hooks/useTaskGate.ts` | Counted after success: PDF from scans, PDF tools, Office, images, read text, translate, scan save (never blocked). Limit opens Owl Pro with a "back at hh:mm" note. Offline tasks are reported later; without the server hook only the local counter applies |
| Owl Pro purchase | Code ready (needs store setup) | Full app (store build) | `services/billing/`, `screens/paywall/PaywallScreen.tsx` | Yearly, monthly and lifetime plan; RevenueCat over Google Play; needs the owner's Play products + RevenueCat key; Pro is granted on the server by the RevenueCat webhook (`backend/pb_hooks/revenuecat.pb.js`, secret from server env); Expo Go / web explain why buying is not possible |
| Ads (free plan) | Code ready (needs AdMob ids) | Full app only (none in Expo Go / web) | `config/ads.ts`, `services/ads.ts`, `components/AdBanner.tsx` | One banner at the end of Home, Library and Toolbox; never in the scan flow, never for Owl Pro. Google consent form (UMP) first; Settings > Privacy "Ad privacy choices" when required. Dev builds: Google test banner; release builds show ads only with a real `EXPO_PUBLIC_ADMOB_BANNER_ANDROID`. Switch: `EXPO_PUBLIC_ADS_ENABLED=0` |
