/**
 * @jest-environment node
 */
// revenuecatHook.test.ts - Runs the real RevenueCat webhook (backend/pb_hooks/revenuecat.pb.js
// + owl_lib.js) in a Node `vm` imitation of PocketBase's JSVM: secret check, event -> entitlement
// mapping (purchase, renewal, cancel, refund, billing issue, expiration), late or repeated
// events, sandbox / anonymous / other products ignored, and the users.plan mirror.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { PRO_PERIODS, PRO_PLANS } from '../src/config/plans';

const PRO_PRODUCT_ID = PRO_PLANS.month.productId;

const HOOKS = join(__dirname, '..', 'backend', 'pb_hooks');
type Data = Record<string, string | number>;

class FakeRecord {
  data: Data;
  constructor(readonly collection: string, data: Data = {}) {
    this.data = { ...data };
  }
  get id(): string {
    return String(this.data.id ?? '');
  }
  set(key: string, value: string | number) {
    this.data[key] = value;
  }
  getString(key: string): string {
    return String(this.data[key] ?? '');
  }
  getInt(key: string): number {
    return Number(this.data[key] ?? 0);
  }
}

const NOW = new Date('2026-12-15T10:00:00.000Z');
const DAY = 86_400_000;

function setup(env: Record<string, string> = { REVENUECAT_WEBHOOK_SECRET: 'hook-secret' }) {
  const tables: Record<string, FakeRecord[]> = {
    users: [new FakeRecord('users', { id: 'u1', plan: 'free', plan_until: '' })],
    entitlements: [],
  };
  let nextId = 1;
  const app = {
    findRecordById(collection: string, id: string) {
      const hit = tables[collection].find((r) => r.id === id);
      if (!hit) throw new Error('not found');
      return hit;
    },
    findFirstRecordByFilter(collection: string, _filter: string, params: Data) {
      const hit = tables[collection].find((r) => r.data.user === params.user && r.data.product === params.product);
      if (!hit) throw new Error('no rows');
      return hit;
    },
    findRecordsByFilter(collection: string, _f: string, _s: string, limit: number, _o: number, params: Data) {
      const now = NOW.toISOString();
      return tables[collection]
        .filter((r) => r.data.user === params.user)
        .filter((r) => r.data.status === 'active' || r.data.status === 'grace')
        .filter((r) => !r.data.expires || String(r.data.expires) > now)
        .slice(0, limit);
    },
    findCollectionByNameOrId: (name: string) => name,
    save(record: FakeRecord) {
      if (!record.id) {
        record.set('id', `r${nextId++}`);
        tables[record.collection].push(record);
      }
    },
    runInTransaction(fn: (tx: unknown) => void) {
      fn(app);
    },
  };
  let route: ((e: unknown) => unknown) | null = null;
  const libSource = readFileSync(join(HOOKS, 'owl_lib.js'), 'utf8');
  const sandbox: Record<string, unknown> = {
    __hooks: HOOKS,
    $app: app,
    $os: { getenv: (k: string) => env[k] ?? '' },
    Record: class extends FakeRecord {
      constructor(collection: string) {
        super(collection);
      }
    },
    routerAdd: (method: string, path: string, handler: (e: unknown) => unknown) => {
      expect(`${method} ${path}`).toBe('POST /api/owl/revenuecat');
      route = handler;
    },
    Date,
    Math,
    Object,
    String,
  };
  const context = vm.createContext(sandbox);
  sandbox.require = (path: string) => {
    if (!path.endsWith('owl_lib.js')) throw new Error(`unexpected require ${path}`);
    const module = { exports: {} as unknown };
    vm.runInContext(`(function (module, exports) {${libSource}\n})`, context)(module, module.exports);
    return module.exports;
  };
  vm.runInContext(readFileSync(join(HOOKS, 'revenuecat.pb.js'), 'utf8'), context);

  const post = (event: Record<string, unknown> | undefined, auth = 'hook-secret') => {
    let out: { status: number; body: Record<string, unknown> } | null = null;
    route!({
      request: { header: { get: (k: string) => (k === 'Authorization' ? auth : '') } },
      requestInfo: () => ({ body: event === undefined ? {} : { api_version: '1.0', event } }),
      json: (status: number, body: Record<string, unknown>) => (out = { status, body }),
    });
    return out as unknown as { status: number; body: Record<string, unknown> };
  };
  return { tables, post, user: () => tables.users[0].data };
}

const event = (type: string, extra: Record<string, unknown> = {}) => ({
  id: `ev-${type}`,
  type,
  app_user_id: 'u1',
  product_id: `${PRO_PRODUCT_ID}:monthly`,
  store: 'PLAY_STORE',
  environment: 'PRODUCTION',
  expiration_at_ms: NOW.getTime() + 30 * DAY,
  ...extra,
});

describe('RevenueCat webhook', () => {
  test('product ids in owl_lib.js equal plans.ts', () => {
    expect(readFileSync(join(HOOKS, 'owl_lib.js'), 'utf8')).toContain(
      `const PRO_PRODUCT_IDS = [${PRO_PERIODS.map((p) => `'${PRO_PLANS[p].productId}'`).join(', ')}];`,
    );
  });

  test('yearly plan and lifetime purchase make the user Pro; lifetime has no end and outlasts a subscription', () => {
    const s = setup();
    s.post(event('INITIAL_PURCHASE', { product_id: `${PRO_PLANS.year.productId}:yearly`, expiration_at_ms: NOW.getTime() + 365 * DAY }));
    expect(s.user()).toMatchObject({ plan: 'pro', plan_until: new Date(NOW.getTime() + 365 * DAY).toISOString() });
    s.post(event('NON_RENEWING_PURCHASE', { product_id: PRO_PLANS.lifetime.productId, expiration_at_ms: null }));
    expect(s.tables.entitlements).toHaveLength(2);
    expect(s.user()).toMatchObject({ plan: 'pro', plan_until: '' });
    s.post(event('EXPIRATION', { product_id: `${PRO_PLANS.year.productId}:yearly`, expiration_at_ms: NOW.getTime() + 365 * DAY }));
    expect(s.user().plan).toBe('pro');
    // A refunded lifetime purchase ends Pro.
    s.post(event('CANCELLATION', { product_id: PRO_PLANS.lifetime.productId, cancel_reason: 'CUSTOMER_SUPPORT', expiration_at_ms: null }));
    expect(s.user().plan).toBe('free');
  });

  test('secret missing -> 503, wrong secret -> 401, nothing written', () => {
    expect(setup({}).post(event('INITIAL_PURCHASE')).status).toBe(503);
    const s = setup();
    expect(s.post(event('INITIAL_PURCHASE'), 'wrong').status).toBe(401);
    expect(s.post(event('INITIAL_PURCHASE'), '').status).toBe(401);
    expect(s.tables.entitlements).toHaveLength(0);
    expect(s.post(event('INITIAL_PURCHASE'), 'Bearer hook-secret').status).toBe(200);
  });

  test('purchase makes the user Pro until the paid period ends', () => {
    const s = setup();
    expect(s.post(event('INITIAL_PURCHASE')).body).toEqual({ ok: true, applied: 'active' });
    expect(s.tables.entitlements[0].data).toMatchObject({ user: 'u1', product: PRO_PRODUCT_ID, status: 'active', source: 'play' });
    expect(s.user()).toMatchObject({ plan: 'pro', plan_until: new Date(NOW.getTime() + 30 * DAY).toISOString() });
  });

  test('renewal updates the same row; auto-renew off keeps Pro to the end', () => {
    const s = setup();
    s.post(event('INITIAL_PURCHASE'));
    s.post(event('RENEWAL', { expiration_at_ms: NOW.getTime() + 60 * DAY }));
    s.post(event('CANCELLATION', { cancel_reason: 'UNSUBSCRIBE', expiration_at_ms: NOW.getTime() + 60 * DAY }));
    expect(s.tables.entitlements).toHaveLength(1);
    expect(s.user().plan).toBe('pro');
  });

  test('refund ends Pro now, billing issue keeps it in grace, expiration ends it', () => {
    let s = setup();
    s.post(event('INITIAL_PURCHASE'));
    s.post(event('CANCELLATION', { cancel_reason: 'CUSTOMER_SUPPORT' }));
    expect(s.tables.entitlements[0].data.status).toBe('canceled');
    expect(s.user()).toMatchObject({ plan: 'free', plan_until: '' });

    s = setup();
    s.post(event('INITIAL_PURCHASE', { expiration_at_ms: NOW.getTime() - DAY }));
    s.post(event('BILLING_ISSUE', { expiration_at_ms: NOW.getTime() - DAY, grace_period_expiration_at_ms: NOW.getTime() + 3 * DAY }));
    expect(s.tables.entitlements[0].data.status).toBe('grace');
    expect(s.user().plan).toBe('pro');
    s.post(event('EXPIRATION', { expiration_at_ms: NOW.getTime() - DAY }));
    expect(s.user().plan).toBe('free');
  });

  test('a late EXPIRATION does not end a newer renewal', () => {
    const s = setup();
    s.post(event('RENEWAL', { expiration_at_ms: NOW.getTime() + 30 * DAY }));
    const late = s.post(event('EXPIRATION', { expiration_at_ms: NOW.getTime() - DAY }));
    expect(late.body).toEqual({ ok: true, ignored: 'older_event' });
    expect(s.user().plan).toBe('pro');
  });

  test('ignored with 200: test event, sandbox, anonymous id, other product, unknown user', () => {
    const s = setup();
    expect(s.post(event('TEST')).body.ignored).toBe('test');
    expect(s.post(event('INITIAL_PURCHASE', { environment: 'SANDBOX' })).body.ignored).toBe('sandbox');
    expect(s.post(event('INITIAL_PURCHASE', { app_user_id: '$RCAnonymousID:abc' })).body.ignored).toBe('anonymous');
    expect(s.post(event('INITIAL_PURCHASE', { product_id: 'other_product' })).body.ignored).toBe('other_product');
    expect(s.post(event('INITIAL_PURCHASE', { app_user_id: 'ghost' })).body.ignored).toBe('unknown_user');
    expect(s.post(undefined).body.ignored).toBe('no_event');
    expect(s.tables.entitlements).toHaveLength(0);
    expect(s.user().plan).toBe('free');
  });

  test('a restored purchase moves Pro to the new account', () => {
    const s = setup();
    s.tables.users.push(new FakeRecord('users', { id: 'u2', plan: 'free', plan_until: '' }));
    s.post(event('NON_RENEWING_PURCHASE', { product_id: PRO_PLANS.lifetime.productId, expiration_at_ms: null }));
    const res = s.post({ type: 'TRANSFER', store: 'PLAY_STORE', transferred_from: ['u1', '$RCAnonymousID:x'], transferred_to: ['u2'] });
    expect(res.body).toEqual({ ok: true, moved: 1 });
    expect(s.tables.users.map((u) => u.data.plan)).toEqual(['free', 'pro']);
  });

  test('sandbox purchases count when OWL_ACCEPT_SANDBOX=1', () => {
    const s = setup({ REVENUECAT_WEBHOOK_SECRET: 'hook-secret', OWL_ACCEPT_SANDBOX: '1' });
    expect(s.post(event('INITIAL_PURCHASE', { environment: 'SANDBOX' })).body.applied).toBe('active');
  });
});
