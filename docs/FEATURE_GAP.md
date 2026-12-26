# Feature comparison with CamScanner

What users of the best-known scanner app expect, and where Owl Scanner stands. As of 2026-12-26.

**Method:** only public information: its Google Play and App Store pages and published comparisons.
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
| Scan | Erase marks from a page (smart erase) | Partly: eraser paints white |
| Scan | Count objects | Missing |
| Scan | Whiteboard, receipt, business card | Missing (normal scan works) |
| Scan | ID photo maker | Missing |
| Text | Read text (OCR), search inside documents | Done |
| Text | Translate | Done (on the phone) |
| Text | Text file (TXT) export | Missing (copy / share text works) |
| Convert | PDF, JPG, long image, Word, Excel, slides | Done (best effort for Office) |
| Convert | Word file or website to PDF | Missing |
| PDF | Join, split, reorder, turn, page numbers, watermark, password | Done |
| PDF | Shrink, also under a size limit (200 KB) | Done for scans; imported PDFs only re-saved |
| PDF | Sign, with a saved signature | Partly: pen on scanned pages only |
| PDF | Notes / highlight on imported PDFs | Missing |
| Organise | Folders, favourites, search, trash, app lock, Vault | Done |
| Organise | Tags | Missing |
| Share | Share files | Done |
| Share | Print | Missing |
| Share | Download link with password, shared folders | Missing (needs paid storage) |
| Share | Fax | Not planned (needs a paid service) |
| Cloud | Sync of pages between devices, web app | Partly: only titles and text are copied |
| AI | Assistant, summary, solver | Missing (needs a free or own AI endpoint) |

## Build order

1. Signature library + sign any PDF
2. Shrink imported PDFs (re-encode their pictures)
3. Print, TXT export, tags
4. Real smart erase
5. ID photo maker, count objects, receipt / whiteboard looks
6. Notes on imported PDFs, Word to PDF
7. Cloud files, share links and AI: only when Owl Pro income pays for storage and AI
