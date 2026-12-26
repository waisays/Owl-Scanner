// owl_lib.js - Shared logic for Owl Scanner's PocketBase hooks (loaded with require() from
// usage.pb.js and revenuecat.pb.js; files without ".pb.js" are not registered as hooks by PocketBase).
// PocketBase runs each hook handler in an isolated context, so handlers cannot see
// top-level variables of usage.pb.js. That is why this module exists: every handler calls
// require(`${__hooks}/owl_lib.js`). Upload ALL THREE files to pb_hooks/.
//
// FREE_DAILY_TASKS must equal src/config/plans.ts and backend/fallback_rules.json; the
// jest test __tests__/backendLimit.test.ts checks all three.

const FREE_DAILY_TASKS = 6;
// Must equal the product ids of PRO_PLANS in src/config/plans.ts (checked by __tests__/revenuecatHook.test.ts).
// Google Play product ids from RevenueCat can carry the base plan ("owl_pro_monthly:monthly").
const PRO_PRODUCT_IDS = ['owl_pro_yearly', 'owl_pro_monthly', 'owl_pro_lifetime'];

/** Today's date (UTC) as YYYY-MM-DD, the key of usage_daily rows. */
function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * The valid Pro entitlement that lasts longest, or null. "grace" still counts as Pro; an
 * empty end date (lifetime) beats every date.
 */
function activeEntitlement(app, userId) {
  try {
    const rows = app.findRecordsByFilter(
      'entitlements',
      "user = {:user} && (status = 'active' || status = 'grace') && (expires = '' || expires > @now)",
      '-expires',
      20,
      0,
      { user: userId },
    );
    for (let i = 0; i < rows.length; i++) if (!rows[i].getString('expires')) return rows[i];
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

// ---------------------------------------------------------------------------------------
// RevenueCat webhook (revenuecat.pb.js)
// ---------------------------------------------------------------------------------------

/** Compares two strings in constant time (the webhook secret must not leak by timing). */
function safeEqual(a, b) {
  a = String(a || '');
  b = String(b || '');
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** RevenueCat sends the configured Authorization value as-is; "Bearer <secret>" also works. */
function webhookAuthorized(header, secret) {
  if (!secret) return false;
  const value = String(header || '').trim();
  return safeEqual(value, secret) || safeEqual(value, 'Bearer ' + secret);
}

const STORES = { PLAY_STORE: 'play', APP_STORE: 'appstore', MAC_APP_STORE: 'appstore' };
const ACTIVE_EVENTS = [
  'INITIAL_PURCHASE',
  'RENEWAL',
  'PRODUCT_CHANGE',
  'UNCANCELLATION',
  'NON_RENEWING_PURCHASE',
  'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT',
];

const isoFromMs = (ms) => (typeof ms === 'number' && ms > 0 ? new Date(ms).toISOString() : '');

/**
 * Turns one RevenueCat event into the entitlement change it means, or { ignore: reason }.
 *   purchase / renewal / extension -> active until expiration_at_ms
 *   CANCELLATION (auto-renew turned off) -> still active until the paid period ends;
 *     a refund (cancel_reason CUSTOMER_SUPPORT) ends Pro now -> canceled
 *   BILLING_ISSUE -> grace (Pro stays) until the store's grace period ends
 *   EXPIRATION -> expired
 * Other events (TEST, TRANSFER, SUBSCRIPTION_PAUSED, ...) change nothing.
 */
function entitlementFromEvent(event, acceptSandbox) {
  if (!event || typeof event !== 'object') return { ignore: 'no_event' };
  const type = String(event.type || '');
  if (type === 'TEST') return { ignore: 'test' };
  if (event.environment === 'SANDBOX' && !acceptSandbox) return { ignore: 'sandbox' };
  const product = String(event.product_id || '').split(':')[0];
  if (PRO_PRODUCT_IDS.indexOf(product) < 0) return { ignore: 'other_product' };
  const source = STORES[String(event.store || '')];
  if (!source) return { ignore: 'other_store' };
  const userId = String(event.app_user_id || '');
  // Anonymous RevenueCat ids are never our accounts (the app always logs in with the user id).
  if (!userId || userId.indexOf('$RCAnonymousID') === 0) return { ignore: 'anonymous' };
  const expires = isoFromMs(event.expiration_at_ms);
  const base = { user: userId, product: product, source: source, eventId: String(event.id || '') };
  if (ACTIVE_EVENTS.indexOf(type) >= 0) return Object.assign(base, { status: 'active', expires: expires });
  if (type === 'CANCELLATION') {
    if (event.cancel_reason === 'CUSTOMER_SUPPORT') return Object.assign(base, { status: 'canceled', expires: expires });
    return Object.assign(base, { status: 'active', expires: expires });
  }
  if (type === 'BILLING_ISSUE') {
    const grace = isoFromMs(event.grace_period_expiration_at_ms) || expires;
    return Object.assign(base, { status: 'grace', expires: grace });
  }
  if (type === 'EXPIRATION') return Object.assign(base, { status: 'expired', expires: expires });
  return { ignore: 'unhandled_' + type.toLowerCase() };
}

/**
 * Should a change replace the stored row? Webhooks can arrive late or twice: an older
 * "expired" must not end a renewal that already moved the end date further out, and an
 * active row is never shortened by a replayed older purchase event.
 */
function shouldApply(stored, change) {
  if (!stored) return true;
  const storedExpires = stored.expires || '';
  // Only an "active" row is protected: a grace row stores the grace end (later than the
  // paid period end that EXPIRATION carries), and an EXPIRATION after a billing issue is
  // exactly the event that must end it.
  if (change.status === 'expired' && stored.status === 'active' && storedExpires && change.expires && storedExpires > change.expires) {
    return false;
  }
  if (change.status === 'active' && stored.status === 'active' && storedExpires && change.expires && storedExpires > change.expires) {
    return false;
  }
  return true;
}

/**
 * TRANSFER: a store account restored its purchase under another Owl account (for example
 * after deleting and re-creating the account). Pro moves with it, so the entitlement rows
 * change their owner. Returns { from, to } account ids, or null for any other event.
 */
function transferFromEvent(event, acceptSandbox) {
  if (!event || event.type !== 'TRANSFER') return null;
  if (event.environment === 'SANDBOX' && !acceptSandbox) return null;
  const real = (ids) => (Array.isArray(ids) ? ids : []).map(String).filter((id) => id && id.indexOf('$RCAnonymousID') !== 0);
  const to = real(event.transferred_to)[0];
  return to ? { from: real(event.transferred_from), to: to } : null;
}

module.exports = {
  transferFromEvent,
  FREE_DAILY_TASKS,
  PRO_PRODUCT_IDS,
  today,
  activeEntitlement,
  usageRow,
  syncPlan,
  webhookAuthorized,
  entitlementFromEvent,
  shouldApply,
};
