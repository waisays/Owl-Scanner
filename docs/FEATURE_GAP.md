# Feature comparison with a leading scanner app

Overview and build order. The full list, one row per feature with file and note, is
[FEATURE_PARITY.md](FEATURE_PARITY.md); if the two ever differ, that one counts.

What users of the best-known scanner app expect, and where Owl Scanner stands. As of 2026-12-26.

**Method:** only public information: its website, store pages and published comparisons.
Its app was not decompiled, and its code, design, texts and names are not used (`.claude/agents/dev.md`,
"Product"). We build the same *kinds* of tools with our own code and look. Its store pages do not list
every tool, so this list can miss some; add a row when you find one.

| Area | Feature | Owl Scanner |
|---|---|---|
| Scan | Camera scan, edge finding, straighten, many pages | Done |
| Scan | ID card / passport, both sides on one page | Done (2026-12-26) |
| Scan | Book, two pages split | Done (2026-12-26) |
| Scan | QR / barcode | Done |
| Scan | Looks (filters), crop, rotate | Done |
| Scan | Erase marks from a page (smart erase), one-tap improvement | Done (2026-12-28) |
| Scan | Count objects | Missing |
| Scan | Whiteboard, receipt, business card to contact | Done (2026-12-28) |
| Scan | ID photo maker | Missing |
| Text | Read text (OCR), search inside documents | Done |
| Text | Translate | Done (on the phone) |
| Text | Text file (TXT) export | Done (2026-12-26) |
| Convert | PDF, JPG, long image, Word, Excel, slides | Done (best effort for Office) |
| Convert | Word file or website to PDF | Missing |
| PDF | Join, split, reorder, turn, page numbers, watermark, password | Done |
| PDF | Shrink, also under a size limit (200 KB) | Done, also photos inside imported PDFs |
| PDF | Sign, with a saved signature | Done (2026-12-26), any PDF |
| PDF | Black out private parts for good, pictures to PDF as one tool | Done (2026-12-28) |
| PDF | Notes / highlight on imported PDFs | Missing |
| Organise | Folders, favourites, search, trash, app lock, Vault | Done |
| Organise | Tags | Missing |
| Share | Share files | Done |
| Share | Print | Done (2026-12-26) |
| Share | Download link with password, shared folders | Missing: link planned on our own server; large storage costs money |
| Share | Fax | Not planned (needs a paid service) |
| Cloud | Sync of pages between devices, web app | Partly: only titles and text are copied |
| Help | How to use every feature, inside the app | Done (Profile > How it works), 11 languages |
| AI | Assistant, summary, solver | Missing (needs a free or own AI endpoint) |

## Build order

1. Open points in docs/REVIEW.md
2. Tags
3. Real smart erase (done)
4. ID photo maker, count objects
5. Notes on imported PDFs, Word to PDF
6. Cloud files, share links and AI: only when Owl Pro income pays for storage and AI
