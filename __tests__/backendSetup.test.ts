/**
 * @jest-environment node
 */
// backendSetup.test.ts - Runs backend/setup.mjs (as a real `node` child process) against a
// small in-memory mock of the PocketBase v0.23 REST API. Checks: collections and rules are
// created, a second run is idempotent, Google OAuth2 and fallback mode are applied, errors
// exit non-zero with clear messages, and no secret ever appears in the output.
import { spawn } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

type Field = { id?: string; name: string; type: string; collectionId?: string; [key: string]: unknown };
type Collection = {
  id: string;
  name: string;
  type: string;
  fields: Field[];
  indexes: string[];
  listRule?: string | null;
  viewRule?: string | null;
  createRule?: string | null;
  updateRule?: string | null;
  deleteRule?: string | null;
  passwordAuth?: unknown;
  oauth2?: { enabled: boolean; providers: { name: string; clientId: string; clientSecret: string }[] };
};

const PASSWORD = 'pa55-Very-Secret-xyz';
const TOKEN = 'tok-SUPER-secret-token-123';
const GOOGLE_SECRET = 'google-Secret-abc-987';
const SETUP = join(__dirname, '..', 'backend', 'setup.mjs');

/** In-memory PocketBase mock. `legacy` = pre-0.23 server without _superusers. */
function mockPocketBase(opts: { legacy?: boolean; hook?: boolean } = {}) {
  let nextId = 1;
  const collections = new Map<string, Collection>();
  let settings: Record<string, unknown> = { meta: {}, smtp: { enabled: false } };
  const users: Collection = {
    id: '_pb_users_auth_',
    name: 'users',
    type: 'auth',
    fields: [
      { id: 'f_id', name: 'id', type: 'text' },
      { id: 'f_email', name: 'email', type: 'email' },
      { id: 'f_name', name: 'name', type: 'text', max: 255 },
      { id: 'f_avatar', name: 'avatar', type: 'file' },
    ],
    indexes: [],
  };
  collections.set('users', users);

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const readBody = (req: IncomingMessage) =>
    new Promise<Record<string, unknown>>((resolve) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {}));
    });
  const byIdOrName = (key: string) => [...collections.values()].find((c) => c.id === key || c.name === key);
  const withFieldIds = (fields: Field[]) => fields.map((f) => ({ ...f, id: f.id ?? `fld${nextId++}` }));

  const server: Server = createServer(async (req, res) => {
    const url = req.url ?? '';
    const body = await readBody(req);
    if (url === '/api/owl/usage') return send(res, opts.hook ? 401 : 404, { message: 'x' });
    if (url === '/api/collections/_superusers/auth-with-password' && req.method === 'POST') {
      if (opts.legacy) return send(res, 404, { message: 'The requested resource wasn\'t found.' });
      if (body.password !== PASSWORD) return send(res, 400, { message: 'Failed to authenticate.', data: {} });
      return send(res, 200, { token: TOKEN, record: { id: 'su1' } });
    }
    if (req.headers.authorization !== TOKEN) return send(res, 401, { message: 'Unauthorized.' });

    if (url === '/api/settings') {
      if (req.method === 'PATCH') settings = { ...settings, ...body };
      return send(res, 200, settings);
    }
    const match = /^\/api\/collections(?:\/([^/?]+))?$/.exec(url);
    if (match) {
      const key = match[1] ? decodeURIComponent(match[1]) : undefined;
      if (req.method === 'POST' && !key) {
        const created = { ...(body as unknown as Collection), id: `col${nextId++}` };
        created.fields = withFieldIds(created.fields);
        collections.set(created.name, created);
        return send(res, 200, created);
      }
      const found = key ? byIdOrName(key) : undefined;
      if (!found) return send(res, 404, { message: 'Missing collection context.' });
      if (req.method === 'GET') return send(res, 200, found);
      if (req.method === 'PATCH') {
        const merged = { ...found, ...(body as Partial<Collection>) } as Collection;
        merged.fields = withFieldIds(merged.fields);
        collections.set(merged.name, merged);
        return send(res, 200, merged);
      }
    }
    return send(res, 404, { message: 'Not found.' });
  });

  return {
    collections,
    getSettings: () => settings,
    start: () =>
      new Promise<string>((resolve) =>
        server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
      ),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Runs setup.mjs with the given env (no inherited secrets) and collects its output. */
function runSetup(env: Record<string, string>) {
  return new Promise<{ code: number | null; out: string }>((resolve) => {
    const child = spawn(process.execPath, [SETUP], { env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '', ...env } });
    let out = '';
    child.stdout.on('data', (c: Buffer) => (out += c.toString()));
    child.stderr.on('data', (c: Buffer) => (out += c.toString()));
    child.on('close', (code) => resolve({ code, out }));
  });
}

const expectNoSecrets = (out: string) => {
  expect(out).not.toContain(PASSWORD);
  expect(out).not.toContain(TOKEN);
  expect(out).not.toContain(GOOGLE_SECRET);
};

jest.setTimeout(30000);

describe('backend/setup.mjs', () => {
  it('creates collections, rules, auth options and settings, and is idempotent', async () => {
    const pb = mockPocketBase();
    const url = await pb.start();
    try {
      const env = { POCKETBASE_URL: url, PB_ADMIN_EMAIL: 'admin@example.com', PB_ADMIN_PASSWORD: PASSWORD };
      const first = await runSetup(env);
      expect(first.code).toBe(0);
      expectNoSecrets(first.out);
      expect(first.out).toContain('documents created');
      expect(first.out).toContain('SMTP');
      expect(first.out).toContain('usage.pb.js');

      const users = pb.collections.get('users')!;
      const names = users.fields.map((f) => f.name);
      expect(names).toEqual(expect.arrayContaining(['email', 'avatar', 'name', 'language', 'plan', 'plan_until']));
      expect(users.updateRule).toContain('@request.body.plan:isset = false');
      expect(users.passwordAuth).toEqual({ enabled: true, identityFields: ['email'] });

      const docs = pb.collections.get('documents')!;
      expect(docs.listRule).toBe('owner = @request.auth.id');
      expect(docs.fields.find((f) => f.name === 'owner')?.collectionId).toBe(users.id);

      const ent = pb.collections.get('entitlements')!;
      expect([ent.createRule, ent.updateRule, ent.deleteRule]).toEqual([null, null, null]);
      expect(ent.listRule).toBe('user = @request.auth.id');
      expect(pb.collections.get('usage_daily')!.createRule).toBeNull();
      // Nobody may sign up as Pro.
      expect(pb.collections.get('users')!.createRule).toContain('@request.body.plan:isset = false');
      expect(pb.getSettings().meta).toEqual({ appName: 'Owl Scanner', appURL: url });

      // Second run: everything "updated", no duplicated fields or indexes.
      const fieldCount = docs.fields.length;
      const second = await runSetup(env);
      expect(second.code).toBe(0);
      expect(second.out).toContain('documents updated');
      const docsAgain = pb.collections.get('documents')!;
      expect(docsAgain.fields).toHaveLength(fieldCount);
      expect(docsAgain.indexes).toHaveLength(1);
      expect(pb.collections.get('users')!.fields.filter((f) => f.name === 'name')).toHaveLength(1);
    } finally {
      await pb.stop();
    }
  });

  it('enables Google OAuth2 and the fallback rules when asked', async () => {
    const pb = mockPocketBase({ hook: true });
    const url = await pb.start();
    try {
      const result = await runSetup({
        POCKETBASE_URL: url,
        PB_ADMIN_EMAIL: 'admin@example.com',
        PB_ADMIN_PASSWORD: PASSWORD,
        GOOGLE_CLIENT_ID: 'client-id-1',
        GOOGLE_CLIENT_SECRET: GOOGLE_SECRET,
        PB_USAGE_MODE: 'rules',
      });
      expect(result.code).toBe(0);
      expectNoSecrets(result.out);
      expect(pb.collections.get('users')!.oauth2).toEqual({
        enabled: true,
        providers: [{ name: 'google', clientId: 'client-id-1', clientSecret: GOOGLE_SECRET }],
      });
      expect(pb.collections.get('usage_daily')!.updateRule).toContain('@request.body.count <= 6');
      expect(result.out).toContain('Fallback mode');
    } finally {
      await pb.stop();
    }
  });

  it('fails clearly on a wrong password without printing it', async () => {
    const pb = mockPocketBase();
    const url = await pb.start();
    try {
      const wrong = 'wrong-Password-555';
      const result = await runSetup({ POCKETBASE_URL: url, PB_ADMIN_EMAIL: 'a@b.c', PB_ADMIN_PASSWORD: wrong });
      expect(result.code).toBe(1);
      expect(result.out).toContain('Superuser login failed');
      expect(result.out).not.toContain(wrong);
    } finally {
      await pb.stop();
    }
  });

  it('detects servers older than PocketBase 0.23', async () => {
    const pb = mockPocketBase({ legacy: true });
    const url = await pb.start();
    try {
      const result = await runSetup({ POCKETBASE_URL: url, PB_ADMIN_EMAIL: 'a@b.c', PB_ADMIN_PASSWORD: PASSWORD });
      expect(result.code).toBe(1);
      expect(result.out).toContain('0.23');
      expectNoSecrets(result.out);
    } finally {
      await pb.stop();
    }
  });

  it('reports missing variables and unreachable servers', async () => {
    const missing = await runSetup({});
    expect(missing.code).toBe(1);
    expect(missing.out).toContain('POCKETBASE_URL, PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD');

    const offline = await runSetup({ POCKETBASE_URL: 'http://127.0.0.1:9', PB_ADMIN_EMAIL: 'a@b.c', PB_ADMIN_PASSWORD: PASSWORD });
    expect(offline.code).toBe(1);
    expect(offline.out).toContain('Cannot reach');
    expectNoSecrets(offline.out);
  });
});
