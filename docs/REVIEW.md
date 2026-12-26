# Code review, 2026-12-26

Full read-only review of commit 6a573ad (32 findings), done by tracing the code and library
sources. Nothing was run on a phone. Numbers are the review's own.

## Fixed the same day

1 unfinished export files (`File.write` is asynchronous) · 2 pages lost after "Add pages" ·
3 overlapping database transactions (`runTransaction`) · 4 sign-up as Pro · 5 Pro not active after
buying · 6 media permissions · 9 restore says "nothing found" · 10 Pro never ending · 12 ID card front
lost · 13 one bad file stops the batch · 14 camera fallback when the Google scanner fails · 16 Urdu /
Arabic / Hindi text in the page editor · 17 text reading after an offline start · 19 app lock lock-out ·
23 unused permissions · 26 Android backup off · 27 Vault pictures in the trash · 28 camera Back loses
photos · 29 purchase on the wrong account · 30 lifetime in fallback rules.

8 is fixed for accounts that still exist. If the old account was deleted, its entitlement is gone
too: the server must then ask RevenueCat's API for the purchase (needs a secret key on the server).

## Open

| No. | Problem | Needs |
|---|---|---|
| 7 | Company name, address, emails and legal pages are placeholders | OWNER |
| 11 | Unsaved scans are lost if Android closes the app | code |
| 15 | Password-protected PDFs: import and viewing | code |
| 18 | A second account on the same phone sees the first one's documents | decision + code |
| 20 | Password lock can freeze on long documents | phone test + code |
| 21 | Memory with many pages | phone test + code |
| 22 | Account deletion should mention a running subscription | code |
| 24 | Unused packages (supabase-js, vision-camera, google-signin, notifications, view-shot) | code |
| 25 | Release build must fail without a real AdMob app id | code |
| 31 | Delete account from the "Verify email" screen | code |
| 32 | Labels for the crop corners (screen readers) | code |

## Server (OWNER, before the first users)

Upload `backend/pb_hooks/*` again and run `npm run backend:setup`, so the new sign-up rule, the
limit of 6 and the plans are active.
