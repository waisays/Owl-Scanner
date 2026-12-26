# Owl Scanner backend setup (PocketBase)

Minimum version: **PocketBase 0.23.0** (`_superusers`, the `fields` array, the JSVM hook API).
`setup.mjs` stops with a clear message if the server is older.

## Current server (checked 2026-12-26)

`owl.pdfsimpler.com` is a **managed PocketBase of Hostinger web hosting** (version 0.40.4), not a
VPS. Steps 1, 2 and 4 below are for a VPS only. PocketBase answers under `/api` and `/_`; every
other path is the normal website folder (`public_html`, PHP works there).

| Part | State |
|---|---|
| Server, email + password login | running |
| Collections users, documents, usage_daily, entitlements | exist |
| New sign-up rule (nobody can register as Pro) | **run step 5 again** |
| Daily limit hook `/api/owl/usage` | missing (404); the app counts on the phone only |
| RevenueCat webhook `/api/owl/revenuecat` | missing; purchases would not activate Pro |
| Google sign-in | off (optional) |
| Email (SMTP, step 7) | not checked; needed to confirm new accounts |
| Legal pages (step 11: upload to `public_html`) | missing |

There is no known way to upload `pb_hooks` to the managed PocketBase. Plan: offer the two hook
routes as small PHP files in `public_html` that use PocketBase's REST API, before selling Owl Pro.

What you get: user accounts (email + password, optional Google), document metadata sync,
the server-side 6 tasks/day limit, and Pro entitlements that only the server can write.
The data model and API rules are described in `backend/schema.md`.

## 1. Get a server that can run PocketBase

PocketBase is a single program that must keep running all the time.

- **Hostinger VPS** (any plan): works fully, including hooks. The steps below assume this.
- **Hostinger shared / web hosting**: usually cannot run a long-lived program. Use a VPS,
  or another host that runs PocketBase. If hooks are not allowed, use fallback mode (step 8).

## 2. Install PocketBase on the VPS

1. Open the VPS terminal (Hostinger hPanel > VPS > Browser terminal, or SSH).
2. Download the latest Linux release from https://github.com/pocketbase/pocketbase/releases
   (for example `pocketbase_0.xx.x_linux_amd64.zip`), unzip it into `/opt/owl-pb`.
3. Start it once to test: `/opt/owl-pb/pocketbase serve --http=0.0.0.0:8090`
4. For production, run it as a service (systemd) and put it behind HTTPS on your domain
   (`owl.pdfsimpler.com`), e.g. with Caddy or Nginx. PocketBase can also do HTTPS itself:
   `pocketbase serve owl.pdfsimpler.com` (ports 80 and 443 must be free).
5. Point the domain's DNS `A` record at the VPS IP address.

## 3. Create the superuser

On first start PocketBase prints a link to create the first superuser. Alternatively run:

```
/opt/owl-pb/pocketbase superuser upsert you@example.com 'a-long-random-password'
```

Keep these credentials in a password manager. Never put them in a file in the repository.

## 4. Upload the hooks (daily limit + Owl Pro webhook)

1. Create the folder `/opt/owl-pb/pb_hooks/` (next to the `pocketbase` binary).
2. Upload **all three** files from this repository:
   - `backend/pb_hooks/usage.pb.js`
   - `backend/pb_hooks/revenuecat.pb.js`
   - `backend/pb_hooks/owl_lib.js`
3. Restart PocketBase (`systemctl restart owl-pb` or stop and start it again).
4. Check: opening `https://owl.pdfsimpler.com/api/owl/usage` in a browser should answer
   **401** (sign-in required), not 404.

The limit (6) lives in `src/config/plans.ts` and is copied into `owl_lib.js` and
`fallback_rules.json`. A jest test fails if the copies differ. After changing the limit,
re-upload `owl_lib.js` and run step 5 again.

### Owl Pro webhook (RevenueCat)

`revenuecat.pb.js` answers `POST /api/owl/revenuecat` and turns RevenueCat subscription
events into `entitlements` rows (which make the user Pro). It needs one secret, set only
as a server environment variable (never in the repository or the app):

1. Make up a long random value, e.g. `openssl rand -hex 32`.
2. Add it to the PocketBase service environment, e.g. in the systemd unit:
   `Environment=REVENUECAT_WEBHOOK_SECRET=<the value>` (optional for testers:
   `Environment=OWL_ACCEPT_SANDBOX=1` also counts sandbox / license-tester purchases).
   Then `systemctl daemon-reload` and `systemctl restart owl-pb`.
3. RevenueCat dashboard > Project > Integrations > Webhooks > Add: URL
   `https://owl.pdfsimpler.com/api/owl/revenuecat`, Authorization header value = the same
   secret. Press "Send test event": the answer should be 200 `{"ok":true,"ignored":"test"}`.
   503 means the secret is not set on the server, 401 means the two values differ.

## 5. Run the setup script (from your PC, PowerShell)

This creates or updates all collections, rules and auth options. It is safe to run again.

```powershell
cd Owl-Scanner
$env:POCKETBASE_URL = "https://owl.pdfsimpler.com"
$env:PB_ADMIN_EMAIL = "you@example.com"
$env:PB_ADMIN_PASSWORD = Read-Host "Superuser password"
npm run backend:setup
Remove-Item Env:PB_ADMIN_PASSWORD
```

Termux / bash:

```bash
POCKETBASE_URL=https://owl.pdfsimpler.com PB_ADMIN_EMAIL=you@example.com \
PB_ADMIN_PASSWORD="$(read -rsp 'Password: ' p; echo "$p")" npm run backend:setup
```

Optional variables: `PB_APP_NAME` (default "Owl Scanner"), `PB_APP_URL` (default = the
server URL), `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (step 6), `PB_USAGE_MODE=rules`
(step 8). The script never prints the password or the auth token. At the end it shows a
checklist of what is done and what still needs you. It exits with a non-zero code on any error.

## 6. Google sign-in (optional)

1. Go to https://console.cloud.google.com/ > create a project (free).
2. APIs & Services > OAuth consent screen: External, app name "Owl Scanner", your support email.
3. Credentials > Create credentials > OAuth client ID > **Web application**.
4. Authorized redirect URI: `https://owl.pdfsimpler.com/api/oauth2-redirect`
5. Copy the client ID and client secret, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
   in the same terminal as step 5, and run `npm run backend:setup` again.

## 7. Email (SMTP) for verification and password reset

Admin UI (`https://owl.pdfsimpler.com/_/`) > Settings > Mail settings:
enable SMTP and enter your mailbox details (for example a Hostinger mailbox:
host `smtp.hostinger.com`, port 465, TLS, the mailbox address and its password).
Set the sender name to "Owl Scanner" and send a test email. Without SMTP, users cannot
verify their email or reset their password.

## 8. Fallback: host without hooks

If you cannot upload `pb_hooks`, run step 5 with `PB_USAGE_MODE=rules`
(PowerShell: `$env:PB_USAGE_MODE = "rules"`). Clients may then write their own
`usage_daily` row, but the rules only let the count go up and cap it at 6 for free users.
This is **weaker**: a modified app could skip counting. Switch back to the hook as soon as
you can (upload the files, then run setup again without `PB_USAGE_MODE`).

## 9. Connect the app

In your local `.env` (never committed): `EXPO_PUBLIC_API_URL=https://owl.pdfsimpler.com`.
For EAS builds: `eas env:create --name EXPO_PUBLIC_API_URL --value https://owl.pdfsimpler.com`.

## 10. Backups

Admin UI > Settings > Backups: enable scheduled backups (for example daily, keep 7).
Download a backup now and then, or configure S3-compatible storage there. Also keep a copy
of `/opt/owl-pb/pb_data` before PocketBase upgrades.

## 11. Legal pages (privacy, terms, delete account)

Google Play needs public links to a privacy policy and to an account deletion page. Drafts
(English + German) are in `docs/web/`: `privacy.html`, `terms.html`, `delete-account.html`
and `legal.css`. **They are drafts: replace every `[PLACEHOLDER]` and have them reviewed
before publishing.**

PocketBase serves every file in the `pb_public/` folder next to the binary, so no extra web
server is needed. Upload the four files to `/opt/owl-pb/pb_public/` (same way as the hooks
in step 4, e.g. with the Hostinger file manager or from PowerShell:
`scp docs/web/* root@<your-vps-ip>:/opt/owl-pb/pb_public/`). They are then available at:

- https://owl.pdfsimpler.com/privacy.html
- https://owl.pdfsimpler.com/terms.html
- https://owl.pdfsimpler.com/delete-account.html

These are the URLs the app opens (src/config/brand.ts) and the ones to enter in the Play
Console (App content > Privacy policy, and Data safety > Delete account URL).
