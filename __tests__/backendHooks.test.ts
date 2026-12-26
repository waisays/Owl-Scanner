/**
 * @jest-environment node
 */
// backendHooks.test.ts - Runs the real PocketBase hook files (backend/pb_hooks/usage.pb.js
// and owl_lib.js) inside a Node `vm` sandbox that imitates the parts of PocketBase's JSVM
// they use ($app, Record, routerAdd, record events, require). Checks the server side of the
// plan: the daily task counter (the free tasks, then 429 "daily_limit"), unlimited Pro from
// entitlements (also in "grace"; never when expired or cancelled), and the users.plan mirror.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { FREE_DAILY_TASKS } from '../src/config/plans';

const HOOKS = join(__dirname, '..', 'backend', 'pb_hooks');

type Data = Record<string, string | number>;

/** Minimal PocketBase record. */
class FakeRecord {
  data: Data = {};
  constructor(readonly collection: string, data: Data = {}) {
    this.data = { ...data };
  }
  get id(): string {
    return String(this.data.id ?? '');
  }
  set(key: string, value: string | number) {
    this.data[key] = value;
  }
  getInt(key: string): number {
    return Number(this.data[key] ?? 0);
  }
  getString(key: string): string {
    return String(this.data[key] ?? '');
  }
}

class NotFound extends Error {}

/** In-memory $app with the query shapes owl_lib.js uses. */
function fakeApp(now: () => Date) {
  const tables: Record<string, FakeRecord[]> = { users: [], usage_daily: [], entitlements: [] };
  let nextId = 1;
  const filters: string[] = [];
  const app = {
    tables,
    filters,
    findRecordById(collection: string, id: string) {
      const hit = tables[collection].find((r) => r.id === id);
      if (!hit) throw new NotFound(`${collection}/${id}`);
      return hit;
    },
    findFirstRecordByFilter(collection: string, filter: string, params: Data) {
      filters.push(filter);
      if (collection !== 'usage_daily') throw new Error(`unexpected ${collection}`);
      const hit = tables.usage_daily.find((r) => r.data.user === params.user && r.data.date === params.date);
      if (!hit) throw new NotFound('no rows');
      return hit;
    },
    findRecordsByFilter(collection: string, filter: string, sort: string, limit: number, _offset: number, params: Data) {
      filters.push(filter);
      if (collection !== 'entitlements') throw new Error(`unexpected ${collection}`);
      // Same meaning as the filter string (checked separately below).
      const nowIso = now().toISOString();
      return tables.entitlements
        .filter((r) => r.data.user === params.user)
        .filter((r) => r.data.status === 'active' || r.data.status === 'grace')
        .filter((r) => !r.data.expires || String(r.data.expires) > nowIso)
        .sort((a, b) => (sort === '-expires' ? b.getString('expires').localeCompare(a.getString('expires')) : 0))
        .slice(0, limit);
    },
    findCollectionByNameOrId(name: string) {
      return name;
    },
    save(record: FakeRecord) {
      if (!record.id) {
        record.set('id', `id${nextId++}`);
        tables[record.collection].push(record);
      }
    },
    runInTransaction(fn: (tx: unknown) => void) {
      fn(app);
    },
  };
  return app;
}

type Handler = (e: unknown) => unknown;

/** Loads the hook files into a sandbox and collects their routes and event handlers. */
function loadHooks(now: () => Date) {
  const app = fakeApp(now);
  const routes = new Map<string, Handler>();
  const events = new Map<string, Handler>();
  const libSource = readFileSync(join(HOOKS, 'owl_lib.js'), 'utf8');
  const RealDate = Date;
  // `new Date()` inside the hooks returns the test clock.
  class ClockDate extends RealDate {
    constructor(...args: []) {
      super(...(args.length ? args : [now().getTime()]) as []);
    }
  }
  const sandbox: Record<string, unknown> = {
    __hooks: HOOKS,
    $app: app,
    $apis: { requireAuth: () => 'requireAuth' },
    Record: class extends FakeRecord {
      constructor(collection: string) {
        super(collection);
      }
    },
    Date: ClockDate,
    routerAdd: (method: string, path: string, handler: Handler) => routes.set(`${method} ${path}`, handler),
    onRecordAfterCreateSuccess: (handler: Handler, collection: string) => events.set(`create ${collection}`, handler),
    onRecordAfterUpdateSuccess: (handler: Handler, collection: string) => events.set(`update ${collection}`, handler),
    onRecordAfterDeleteSuccess: (handler: Handler, collection: string) => events.set(`delete ${collection}`, handler),
    Math,
    Object,
    console,
  };
  // Each require() runs owl_lib.js in the same sandbox, like PocketBase does.
  sandbox.require = (path: string) => {
    if (!path.endsWith('owl_lib.js')) throw new Error(`unexpected require ${path}`);
    const module = { exports: {} as unknown };
    vm.runInContext(`(function (module, exports) {${libSource}\n})`, context)(module, module.exports);
    return module.exports;
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(readFileSync(join(HOOKS, 'usage.pb.js'), 'utf8'), context);

  /** Calls a route as the given user; returns { status, body }. */
  const call = (route: string, userId: string) => {
    const handler = routes.get(route);
    if (!handler) throw new Error(`route ${route} missing`);
    let out: { status: number; body: Record<string, unknown> } | null = null;
    handler({ auth: { id: userId }, json: (status: number, body: Record<string, unknown>) => (out = { status, body }) });
    return out as unknown as { status: number; body: Record<string, unknown> };
  };
  /** Fires a record event like PocketBase would after a successful write. */
  const fire = (event: string, record: FakeRecord) => {
    const handler = events.get(event);
    if (!handler) throw new Error(`event ${event} missing`);
    handler({ app, record, next: () => undefined });
  };
  return { app, call, fire, routes, events };
}

const NOW = new Date('2026-12-15T10:00:00.000Z');
const clock = () => NOW;
const addUser = (app: ReturnType<typeof fakeApp>, id: string) =>
  app.tables.users.push(new FakeRecord('users', { id, plan: 'free', plan_until: '' }));
const addEntitlement = (app: ReturnType<typeof fakeApp>, data: Data) => {
  const record = new FakeRecord('entitlements', { id: `e${app.tables.entitlements.length + 1}`, ...data });
  app.tables.entitlements.push(record);
  return record;
};

describe('daily task counter (usage.pb.js)', () => {
  it('registers the two routes behind requireAuth and the entitlement events', () => {
    const { routes, events } = loadHooks(clock);
    expect([...routes.keys()].sort()).toEqual(['GET /api/owl/usage', 'POST /api/owl/usage/consume']);
    expect([...events.keys()].sort()).toEqual(['create entitlements', 'delete entitlements', 'update entitlements']);
  });

  it('starts every day at 0 of the free limit', () => {
    const { call } = loadHooks(clock);
    expect(call('GET /api/owl/usage', 'u1')).toEqual({
      status: 200,
      body: { date: '2026-12-15', count: 0, limit: FREE_DAILY_TASKS, remaining: FREE_DAILY_TASKS, pro: false },
    });
  });

  it(`allows ${FREE_DAILY_TASKS} tasks, then answers 429 daily_limit`, () => {
    const { call, app } = loadHooks(clock);
    for (let i = 1; i <= FREE_DAILY_TASKS; i++) {
      const res = call('POST /api/owl/usage/consume', 'u1');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ allowed: true, count: i, remaining: FREE_DAILY_TASKS - i });
    }
    const blocked = call('POST /api/owl/usage/consume', 'u1');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ code: 'daily_limit', allowed: false, remaining: 0, count: FREE_DAILY_TASKS });
    // One row per user and day, never more than the limit.
    expect(app.tables.usage_daily).toHaveLength(1);
    expect(app.tables.usage_daily[0].getInt('count')).toBe(FREE_DAILY_TASKS);
    expect(call('GET /api/owl/usage', 'u1').body).toMatchObject({ count: FREE_DAILY_TASKS, remaining: 0 });
  });

  it('counts per user and starts again the next UTC day', () => {
    let now = NOW;
    const { call, app } = loadHooks(() => now);
    call('POST /api/owl/usage/consume', 'u1');
    call('POST /api/owl/usage/consume', 'u2');
    call('POST /api/owl/usage/consume', 'u2');
    expect(call('GET /api/owl/usage', 'u2').body).toMatchObject({ count: 2 });
    now = new Date('2026-12-16T00:00:01.000Z');
    expect(call('GET /api/owl/usage', 'u2').body).toMatchObject({ date: '2026-12-16', count: 0 });
    call('POST /api/owl/usage/consume', 'u2');
    expect(app.tables.usage_daily).toHaveLength(3);
  });
});

describe('entitlements decide Pro', () => {
  it('gives unlimited tasks to active and grace entitlements', () => {
    for (const status of ['active', 'grace']) {
      const { call, app } = loadHooks(clock);
      addEntitlement(app, { user: 'u1', status, expires: '2027-01-15T00:00:00.000Z' });
      for (let i = 0; i < FREE_DAILY_TASKS + 5; i++) expect(call('POST /api/owl/usage/consume', 'u1').status).toBe(200);
      expect(call('GET /api/owl/usage', 'u1').body).toMatchObject({ pro: true, limit: null, remaining: null });
    }
  });

  it('ignores expired, cancelled and other users’ entitlements', () => {
    const { call, app } = loadHooks(clock);
    addEntitlement(app, { user: 'u1', status: 'active', expires: '2026-12-01T00:00:00.000Z' });
    addEntitlement(app, { user: 'u1', status: 'cancelled', expires: '2027-12-01T00:00:00.000Z' });
    addEntitlement(app, { user: 'u2', status: 'active', expires: '2027-12-01T00:00:00.000Z' });
    expect(call('GET /api/owl/usage', 'u1').body).toMatchObject({ pro: false, limit: FREE_DAILY_TASKS });
  });

  it('queries only valid entitlements of the user', () => {
    const { call, app } = loadHooks(clock);
    call('GET /api/owl/usage', 'u1');
    const filter = app.filters.find((f) => f.includes('status'))!;
    expect(filter).toContain('user = {:user}');
    expect(filter).toContain("status = 'active'");
    expect(filter).toContain("status = 'grace'");
    expect(filter).toContain('expires > @now');
  });

  it('mirrors the entitlement into users.plan and plan_until', () => {
    const { app, fire } = loadHooks(clock);
    addUser(app, 'u1');
    const ent = addEntitlement(app, { user: 'u1', status: 'active', expires: '2027-01-15T00:00:00.000Z' });
    fire('create entitlements', ent);
    expect(app.tables.users[0].data).toMatchObject({ plan: 'pro', plan_until: '2027-01-15T00:00:00.000Z' });

    ent.set('status', 'cancelled');
    fire('update entitlements', ent);
    expect(app.tables.users[0].data).toMatchObject({ plan: 'free', plan_until: '' });
  });

  it('does not fail when the user was deleted (cascade)', () => {
    const { app, fire } = loadHooks(clock);
    const ent = addEntitlement(app, { user: 'gone', status: 'active', expires: '' });
    expect(() => fire('delete entitlements', ent)).not.toThrow();
  });
});
