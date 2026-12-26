# Owl Scanner backend schema (PocketBase v0.23+)

This file explains the data model and the API rules. The machine-readable source is
`backend/pb_schema.json`. `backend/setup.mjs` reads that file, so the server always gets
exactly the rules described here. If you change a rule, change `pb_schema.json` and
update this page to match.

Minimum PocketBase version: **0.23.0**. That release introduced the `fields` array,
`_superusers`, and the JSVM hook API used in `pb_hooks/usage.pb.js`.

## Principles

- Every user reads and writes **only their own records**. No rule lets one account
  see another account's data.
- **Pro status is decided on the server.** It comes from `entitlements`. Clients cannot
  write `entitlements`, `users.plan` or `users.plan_until`.
- The **6 tasks per day** limit is counted on the server by the `pb_hooks/usage.pb.js`
  hook (see "Daily limit" below). The number 6 is defined in `src/config/plans.ts`
  (`FREE_DAILY_TASKS`) and copied into `pb_hooks/owl_lib.js` and `fallback_rules.json`. A jest test
  (`__tests__/backendLimit.test.ts`) fails if those copies drift apart.
- Deleting a user deletes their documents, usage and entitlements (`cascadeDelete`).
  The in-app "Delete account" flow relies on this.

Rule syntax reminder: `null` means superusers only, and `""` means anyone (including
signed-out visitors).

## users (auth collection, built in)

| field | type | notes |
|---|---|---|
| email, password, verified, ... | built in | email + password login is enabled by setup.mjs |
| name | text (max 100) | display name |
| language | select en, de, ur, es, fr, pt, ru, zh, hi, ar, id | the app language, used for emails later |
| plan | select free / pro | **server-managed** mirror of the active entitlement |
| plan_until | date | **server-managed** end of the paid period |

| rule | value | meaning |
|---|---|---|
| list / view | `id = @request.auth.id` | only yourself |
| create | `""` | anyone can sign up (email verification is required by the app) |
| update | `id = @request.auth.id && @request.body.plan:isset = false && @request.body.plan_until:isset = false && @request.body.verified:isset = false` | your own profile, but never plan fields or `verified` |
| delete | `id = @request.auth.id` | delete your own account |

Auth options set by setup.mjs: password auth (identity field `email`) and, when
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, OAuth2 with the `google` provider.

## documents

Metadata of synced documents. The page images stay on the phone for now; cloud file
storage and its per-user quota (`src/config/plans.ts`) come in a later step.

| field | type | notes |
|---|---|---|
| owner | relation -> users (required, cascade delete) | |
| title | text (required, max 200) | |
| kind | select scan / pdf (required) | |
| pages | number (integer, >= 0) | page count |
| ocr_text | text (max 500000) | recognised text, used for search |
| created / updated | autodate | `updated` drives sync |

| rule | value |
|---|---|
| list / view / delete | `owner = @request.auth.id` |
| create | `@request.auth.id != "" && @request.body.owner = @request.auth.id` |
| update | `owner = @request.auth.id && (@request.body.owner:isset = false \|\| @request.body.owner = @request.auth.id)` (you cannot hand a document to someone else) |

## usage_daily

One row per user per UTC day. A unique index on `(user, date)` prevents duplicate rows.

| field | type | notes |
|---|---|---|
| user | relation -> users (required, cascade delete) | |
| date | text `YYYY-MM-DD` (UTC) | |
| count | number (integer, >= 0) | tasks used that day |

| rule | hook mode (default) | fallback mode (no hooks) |
|---|---|---|
| list / view | `user = @request.auth.id` | same |
| create | `null` (only the hook writes) | see `fallback_rules.json`: own row, `count = 1` |
| update | `null` | own row, count may only go **up**, and at most 6 unless `@request.auth.plan = "pro"` and `plan_until` is in the future |
| delete | `null` | `null` |

## entitlements

Written only by the server: a superuser, a future purchase-verification function, or the
admin UI. Clients can only read their own rows.

| field | type | notes |
|---|---|---|
| user | relation -> users (required, cascade delete) | |
| product | text | `owl_pro_yearly`, `owl_pro_monthly` or `owl_pro_lifetime` (`PRO_PLANS` in plans.ts; lifetime has no end date) |
| status | select active / grace / canceled / expired | `active` and `grace` count as Pro |
| expires | date | empty = no end date (e.g. a manual promo) |
| source | select play / appstore / manual / promo | |

| rule | value |
|---|---|
| list / view | `user = @request.auth.id` |
| create / update / delete | `null` (read-only for clients) |

The hook keeps `users.plan` / `users.plan_until` in step whenever an entitlement changes.

## Daily limit

**Hook mode (recommended).** `pb_hooks/usage.pb.js` adds two endpoints for signed-in users:

- `GET  /api/owl/usage` returns `{ count, limit, remaining, pro, date }`
- `POST /api/owl/usage/consume` books one task. It returns `200 { allowed: true, ... }`,
  or `429 { allowed: false, code: "daily_limit", ... }` once a free user has used 6 tasks.

Pro users (an `active` or `grace` entitlement that has not expired) are never limited.

**Fallback mode.** Use this when the host cannot run hooks: run
`PB_USAGE_MODE=rules node backend/setup.mjs`. The rules above keep the counter honest: it can
only go up, it is capped at 6 for free users, and it cannot be reset or deleted. The weakness:
without a hook the server cannot force the app to call it. A modified app could skip
counting. So this mode is weaker than the hook and is documented as such.
