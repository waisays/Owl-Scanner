/// <reference path="../pb_data/types.d.ts" />
// usage.pb.js - Server-side daily task limit for Owl Scanner (PocketBase v0.23+ JSVM).
// Upload this file AND owl_lib.js into the server's pb_hooks/ folder, then restart.
//
// Endpoints (signed-in users only):
//   GET  /api/owl/usage          -> { date, count, limit, remaining, pro }
//   POST /api/owl/usage/consume  -> 200 { allowed: true, ... } or
//                                   429 { allowed: false, code: "daily_limit", ... }
//
// Free users get FREE_DAILY_TASKS (owl_lib.js) tasks per UTC day; users with an active or
// grace entitlement are unlimited. Clients cannot write usage_daily or entitlements
// (their collection rules are null), so only this hook counts.
// Handlers run in isolated contexts: shared code is loaded with require() inside each one.

routerAdd(
  'GET',
  '/api/owl/usage',
  (e) => {
    const lib = require(`${__hooks}/owl_lib.js`);
    const userId = e.auth.id;
    const date = lib.today();
    const pro = lib.activeEntitlement($app, userId) !== null;
    const row = lib.usageRow($app, userId, date);
    const count = row ? row.getInt('count') : 0;
    return e.json(200, {
      date: date,
      count: count,
      limit: pro ? null : lib.FREE_DAILY_TASKS,
      remaining: pro ? null : Math.max(0, lib.FREE_DAILY_TASKS - count),
      pro: pro,
    });
  },
  $apis.requireAuth('users'),
);

routerAdd(
  'POST',
  '/api/owl/usage/consume',
  (e) => {
    const lib = require(`${__hooks}/owl_lib.js`);
    const userId = e.auth.id;
    const date = lib.today();
    const pro = lib.activeEntitlement($app, userId) !== null;
    let result = null;

    // Transaction + unique (user, date) index: two parallel requests cannot both pass
    // the check with the same count.
    $app.runInTransaction((txApp) => {
      let row = lib.usageRow(txApp, userId, date);
      if (!row) {
        row = new Record(txApp.findCollectionByNameOrId('usage_daily'));
        row.set('user', userId);
        row.set('date', date);
        row.set('count', 0);
      }
      const count = row.getInt('count');
      if (!pro && count >= lib.FREE_DAILY_TASKS) {
        result = { allowed: false, count: count, limit: lib.FREE_DAILY_TASKS, remaining: 0, pro: false, date: date };
        return;
      }
      row.set('count', count + 1);
      txApp.save(row);
      result = {
        allowed: true,
        count: count + 1,
        limit: pro ? null : lib.FREE_DAILY_TASKS,
        remaining: pro ? null : Math.max(0, lib.FREE_DAILY_TASKS - count - 1),
        pro: pro,
        date: date,
      };
    });

    if (!result.allowed) return e.json(429, Object.assign({ code: 'daily_limit' }, result));
    return e.json(200, result);
  },
  $apis.requireAuth('users'),
);

// Keep users.plan / plan_until in step with entitlements (source of truth stays entitlements).
onRecordAfterCreateSuccess((e) => {
  e.next();
  require(`${__hooks}/owl_lib.js`).syncPlan(e.app, e.record.getString('user'));
}, 'entitlements');

onRecordAfterUpdateSuccess((e) => {
  e.next();
  require(`${__hooks}/owl_lib.js`).syncPlan(e.app, e.record.getString('user'));
}, 'entitlements');

onRecordAfterDeleteSuccess((e) => {
  e.next();
  require(`${__hooks}/owl_lib.js`).syncPlan(e.app, e.record.getString('user'));
}, 'entitlements');
