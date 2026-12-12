// owl_lib.js - Shared logic for Owl Scanner's PocketBase hooks (loaded with require() from
// usage.pb.js; files without ".pb.js" are not registered as hooks by PocketBase).
// PocketBase runs each hook handler in an isolated context, so handlers cannot see
// top-level variables of usage.pb.js. That is why this module exists: every handler calls
// require(`${__hooks}/owl_lib.js`). Upload BOTH files to pb_hooks/.
//
// FREE_DAILY_TASKS must equal src/config/plans.ts and backend/fallback_rules.json; the
// jest test __tests__/backendLimit.test.ts checks all three.

const FREE_DAILY_TASKS = 20;

/** Today's date (UTC) as YYYY-MM-DD, the key of usage_daily rows. */
function today() {
  return new Date().toISOString().slice(0, 10);
}

/** The newest valid Pro entitlement of a user, or null. "grace" still counts as Pro. */
function activeEntitlement(app, userId) {
  try {
    const rows = app.findRecordsByFilter(
      'entitlements',
      "user = {:user} && (status = 'active' || status = 'grace') && (expires = '' || expires > @now)",
      '-expires',
      1,
      0,
      { user: userId },
    );
    return rows.length > 0 ? rows[0] : null;
  } catch (_) {
    return null;
  }
}

/** Today's usage row of a user, or null when there is none yet. */
function usageRow(app, userId, date) {
  try {
    return app.findFirstRecordByFilter('usage_daily', 'user = {:user} && date = {:date}', {
      user: userId,
      date: date,
    });
  } catch (_) {
    return null;
  }
}

/** Mirrors the entitlement state into users.plan / users.plan_until. */
function syncPlan(app, userId) {
  let user;
  try {
    user = app.findRecordById('users', userId);
  } catch (_) {
    return; // user deleted (cascade) - nothing to sync
  }
  const ent = activeEntitlement(app, userId);
  user.set('plan', ent ? 'pro' : 'free');
  user.set('plan_until', ent ? ent.getString('expires') : '');
  app.save(user);
}

module.exports = { FREE_DAILY_TASKS, today, activeEntitlement, usageRow, syncPlan };
