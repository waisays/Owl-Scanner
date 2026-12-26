/// <reference path="../pb_data/types.d.ts" />
// revenuecat.pb.js - RevenueCat webhook for Owl Pro (PocketBase v0.23+ JSVM).
// Upload this file next to owl_lib.js and usage.pb.js in pb_hooks/, then restart.
//
//   POST /api/owl/revenuecat
//
// RevenueCat (free tier) calls this after every subscription event. The app logs in to
// RevenueCat with the PocketBase user id, so `app_user_id` is our users.id. Each event
// becomes one `entitlements` row per user + product (created or updated); the record
// events in usage.pb.js then mirror it into users.plan / users.plan_until.
//
// Server environment (never in the app or the repository):
//   REVENUECAT_WEBHOOK_SECRET  the "Authorization header value" set in RevenueCat
//   OWL_ACCEPT_SANDBOX=1       optional: also count test purchases (license testers)
// Answers: 200 { ok, applied | ignored }, 401 wrong secret, 503 secret not set,
// 400 broken body. RevenueCat retries on non-2xx, so "ignored" events still return 200.

routerAdd('POST', '/api/owl/revenuecat', (e) => {
  const lib = require(`${__hooks}/owl_lib.js`);
  const secret = $os.getenv('REVENUECAT_WEBHOOK_SECRET');
  if (!secret) return e.json(503, { ok: false, code: 'webhook_not_configured' });
  if (!lib.webhookAuthorized(e.request.header.get('Authorization'), secret)) {
    return e.json(401, { ok: false, code: 'unauthorized' });
  }

  let body;
  try {
    body = e.requestInfo().body;
  } catch (_) {
    return e.json(400, { ok: false, code: 'bad_body' });
  }
  const move = lib.transferFromEvent(body && body.event, $os.getenv('OWL_ACCEPT_SANDBOX') === '1');
  if (move) {
    try {
      $app.findRecordById('users', move.to);
    } catch (_) {
      return e.json(200, { ok: true, ignored: 'unknown_user' });
    }
    let moved = 0;
    $app.runInTransaction((txApp) => {
      for (const from of move.from) {
        const rows = txApp.findRecordsByFilter('entitlements', 'user = {:user}', '', 50, 0, { user: from });
        for (const row of rows) {
          row.set('user', move.to);
          txApp.save(row);
          moved++;
        }
      }
    });
    for (const id of move.from.concat([move.to])) lib.syncPlan($app, id);
    return e.json(200, { ok: true, moved: moved });
  }
  const change = lib.entitlementFromEvent(body && body.event, $os.getenv('OWL_ACCEPT_SANDBOX') === '1');
  if (change.ignore) return e.json(200, { ok: true, ignored: change.ignore });

  // Only real accounts: an unknown id (deleted account, typo in a test event) is ignored.
  try {
    $app.findRecordById('users', change.user);
  } catch (_) {
    return e.json(200, { ok: true, ignored: 'unknown_user' });
  }

  let applied = false;
  $app.runInTransaction((txApp) => {
    let row = null;
    try {
      row = txApp.findFirstRecordByFilter('entitlements', 'user = {:user} && product = {:product}', {
        user: change.user,
        product: change.product,
      });
    } catch (_) {
      row = null;
    }
    const stored = row ? { status: row.getString('status'), expires: row.getString('expires') } : null;
    if (!lib.shouldApply(stored, change)) return;
    if (!row) {
      row = new Record(txApp.findCollectionByNameOrId('entitlements'));
      row.set('user', change.user);
      row.set('product', change.product);
    }
    row.set('status', change.status);
    row.set('expires', change.expires);
    row.set('source', change.source);
    txApp.save(row);
    applied = true;
  });
  // The record events also do this; calling it here keeps the plan right even if they are off.
  if (applied) lib.syncPlan($app, change.user);
  return e.json(200, applied ? { ok: true, applied: change.status } : { ok: true, ignored: 'older_event' });
});
