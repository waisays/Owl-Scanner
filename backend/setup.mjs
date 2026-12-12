#!/usr/bin/env node
// setup.mjs - Configures a fresh (or existing) PocketBase v0.23+ server for Owl Scanner
// through its REST API, so nobody has to click through the admin UI.
//
//   POCKETBASE_URL=https://owl.example.com PB_ADMIN_EMAIL=... PB_ADMIN_PASSWORD=... \
//     npm run backend:setup
//
// Required env:  POCKETBASE_URL, PB_ADMIN_EMAIL, PB_ADMIN_PASSWORD
// Optional env:  GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET  (enables Google sign-in)
//                PB_APP_NAME   (default "Owl Scanner")
//                PB_APP_URL    (default = POCKETBASE_URL)
//                PB_USAGE_MODE "hook" (default) or "rules" (no pb_hooks on the host)
//
// What it does (idempotent, safe to run many times):
//   1. logs in as superuser (POST /api/collections/_superusers/auth-with-password)
//   2. creates or updates the collections from backend/pb_schema.json, merging fields by
//      name so existing data and extra fields are kept
//   3. enables email+password login (and Google OAuth2 if configured) on `users`
//   4. sets the app name and URL (PATCH /api/settings)
//   5. prints a checklist of what is done and what still needs a human
//
// Secrets: credentials come from the environment ONLY. The password, the auth token and
// the Google client secret are never printed, not even inside error messages.
// No dependencies: Node 18+ (global fetch) only.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
/** Placeholder id of the built-in users collection inside pb_schema.json. */
const USERS_PLACEHOLDER = '_pb_users_auth_';
const REQUEST_TIMEOUT_MS = 20000;

/** Error with a message that is already safe and clear to show to the user. */
export class SetupError extends Error {}

// ---------------------------------------------------------------------------------------
// Secret redaction: every message printed passes through redact().
const secrets = new Set();
function addSecret(value) {
  if (typeof value === 'string' && value.length >= 4) secrets.add(value);
}
export function redact(text) {
  let out = String(text);
  for (const s of secrets) out = out.split(s).join('***');
  return out;
}

// ---------------------------------------------------------------------------------------
// HTTP helper.

/** Flattens PocketBase validation errors ({ field: { code, message } }, nested) to lines. */
function describeFieldErrors(data, prefix = '') {
  if (!data || typeof data !== 'object') return [];
  const lines = [];
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && typeof value.message === 'string') {
      lines.push(`${prefix}${key}: ${value.message}`);
    } else if (value && typeof value === 'object') {
      lines.push(...describeFieldErrors(value, `${prefix}${key}.`));
    }
  }
  return lines;
}

export function createClient(baseUrl) {
  const root = baseUrl.replace(/\/+$/, '');
  let token = null;

  async function request(method, path, body, what) {
    let res;
    try {
      res = await fetch(`${root}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: token } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      const cause = err && err.cause;
      const code = cause && (cause.code || (Array.isArray(cause.errors) && cause.errors[0] && cause.errors[0].code));
      const reason = err && err.name === 'TimeoutError' ? 'timed out' : code || 'network error';
      throw new SetupError(
        `Cannot reach ${root} while trying to ${what} (${reason}). Check POCKETBASE_URL and that the server is running.`,
      );
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (res.ok) return json;

    const message = (json && typeof json.message === 'string' && json.message) || res.statusText || 'no details';
    const details = describeFieldErrors(json && json.data);
    const err = new SetupError(
      `Could not ${what}: HTTP ${res.status} ${message}` + (details.length ? `\n    - ${details.join('\n    - ')}` : ''),
    );
    err.status = res.status;
    throw err;
  }

  return {
    get: (path, what) => request('GET', path, undefined, what),
    post: (path, body, what) => request('POST', path, body, what),
    patch: (path, body, what) => request('PATCH', path, body, what),
    setToken(value) {
      token = value;
      addSecret(value);
    },
  };
}

// ---------------------------------------------------------------------------------------
// Steps.

async function loginSuperuser(api, email, password) {
  try {
    const auth = await api.post(
      '/api/collections/_superusers/auth-with-password',
      { identity: email, password },
      'log in as superuser',
    );
    if (!auth || typeof auth.token !== 'string') throw new SetupError('Superuser login returned no token.');
    api.setToken(auth.token);
  } catch (err) {
    if (err.status === 404) {
      // _superusers does not exist -> PocketBase older than 0.23 (it used /api/admins).
      throw new SetupError(
        'This server has no "_superusers" collection, so it is older than PocketBase 0.23 (or the URL does not point to PocketBase). Please upgrade to PocketBase 0.23 or newer.',
      );
    }
    if (err.status === 400 || err.status === 401) {
      throw new SetupError('Superuser login failed: check PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD (create the superuser first, see backend/SETUP.md).');
    }
    throw err;
  }
}

/** Fetches a collection by name, or null when it does not exist yet. */
async function findCollection(api, name) {
  try {
    return await api.get(`/api/collections/${encodeURIComponent(name)}`, `read collection "${name}"`);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

/**
 * Merges desired fields into existing ones by name. Existing fields keep their id (so no
 * data is lost) and fields we do not know are kept untouched. A type change is refused,
 * because PocketBase would drop the column's data.
 */
export function mergeFields(collectionName, existing, desired) {
  const result = existing.map((f) => ({ ...f }));
  for (const field of desired) {
    const index = result.findIndex((f) => f.name === field.name);
    if (index === -1) {
      result.push({ ...field });
    } else if (result[index].type !== field.type) {
      throw new SetupError(
        `Field "${field.name}" in "${collectionName}" has type "${result[index].type}" but Owl Scanner needs "${field.type}". Rename or remove that field in the admin UI, then run setup again.`,
      );
    } else {
      result[index] = { ...result[index], ...field, id: result[index].id };
    }
  }
  return result;
}

/** Index lists merged by index name ("CREATE [UNIQUE] INDEX <name> ON ..."). */
export function mergeIndexes(existing = [], desired = []) {
  const nameOf = (sql) => (/INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?(\w+)/i.exec(sql) || [])[1] || sql;
  const known = new Set(existing.map(nameOf));
  return [...existing, ...desired.filter((sql) => !known.has(nameOf(sql)))];
}

/** Copies a schema entry, pointing relation fields at the real users collection id. */
function resolveRelations(def, usersId) {
  return {
    ...def,
    fields: def.fields.map((f) =>
      f.type === 'relation' && f.collectionId === USERS_PLACEHOLDER ? { ...f, collectionId: usersId } : { ...f },
    ),
  };
}

const RULE_KEYS = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule'];

async function upsertCollection(api, def, extra = {}) {
  const existing = await findCollection(api, def.name);
  const rules = Object.fromEntries(RULE_KEYS.map((k) => [k, def[k] === undefined ? null : def[k]]));
  if (!existing) {
    const created = await api.post(
      '/api/collections',
      { name: def.name, type: def.type, fields: def.fields, indexes: def.indexes || [], ...rules, ...extra },
      `create collection "${def.name}"`,
    );
    return { collection: created, action: 'created' };
  }
  if (existing.type !== def.type) {
    throw new SetupError(`Collection "${def.name}" exists with type "${existing.type}", expected "${def.type}".`);
  }
  const updated = await api.patch(
    `/api/collections/${encodeURIComponent(existing.id)}`,
    {
      fields: mergeFields(def.name, existing.fields || [], def.fields),
      indexes: mergeIndexes(existing.indexes, def.indexes),
      ...rules,
      ...extra,
    },
    `update collection "${def.name}"`,
  );
  return { collection: updated, action: 'updated' };
}

/** Auth options for the users collection (v0.23 keeps them on the collection itself). */
function usersAuthOptions(existing, google) {
  const options = { passwordAuth: { enabled: true, identityFields: ['email'] } };
  if (google) {
    const others = ((existing && existing.oauth2 && existing.oauth2.providers) || []).filter((p) => p.name !== 'google');
    options.oauth2 = {
      enabled: true,
      providers: [...others, { name: 'google', clientId: google.clientId, clientSecret: google.clientSecret }],
    };
  }
  return options;
}

/** True when the usage hook is deployed (its route answers 401 instead of 404). */
async function hookDeployed(baseUrl) {
  try {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/owl/usage`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    return res.status !== 404;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------------------

export async function run(env = process.env, log = console.log) {
  const say = (line = '') => log(redact(line));
  const url = (env.POCKETBASE_URL || '').trim();
  const email = (env.PB_ADMIN_EMAIL || '').trim();
  const password = env.PB_ADMIN_PASSWORD || '';
  addSecret(password);
  addSecret(env.GOOGLE_CLIENT_SECRET);

  const missing = [
    !url && 'POCKETBASE_URL',
    !email && 'PB_ADMIN_EMAIL',
    !password && 'PB_ADMIN_PASSWORD',
  ].filter(Boolean);
  if (missing.length) {
    throw new SetupError(`Missing environment variable(s): ${missing.join(', ')}. See backend/SETUP.md.`);
  }
  if (!/^https?:\/\//i.test(url)) throw new SetupError('POCKETBASE_URL must start with https:// (or http:// for a local test).');

  const mode = (env.PB_USAGE_MODE || 'hook').trim().toLowerCase();
  if (mode !== 'hook' && mode !== 'rules') throw new SetupError('PB_USAGE_MODE must be "hook" or "rules".');
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID.trim(), clientSecret: env.GOOGLE_CLIENT_SECRET.trim() }
      : null;
  const appName = (env.PB_APP_NAME || 'Owl Scanner').trim();
  const appUrl = (env.PB_APP_URL || url).trim();

  const schema = JSON.parse(readFileSync(join(HERE, 'pb_schema.json'), 'utf8'));
  const fallback = JSON.parse(readFileSync(join(HERE, 'fallback_rules.json'), 'utf8'));
  const api = createClient(url);
  const done = [];

  say(`Owl Scanner backend setup -> ${url}`);
  await loginSuperuser(api, email, password);
  say('  ok  logged in as superuser');

  // users first: its id is needed by every relation field.
  const usersDef = schema.find((c) => c.name === 'users');
  const existingUsers = await findCollection(api, 'users');
  const usersResult = await upsertCollection(api, usersDef, usersAuthOptions(existingUsers, google));
  const usersId = usersResult.collection && usersResult.collection.id;
  if (!usersId) throw new SetupError('The users collection has no id in the server response.');
  done.push(`users collection ${usersResult.action} (name, language, plan, plan_until; own-record rules)`);
  done.push('email + password login enabled');
  if (google) done.push('Google OAuth2 sign-in enabled');
  say(`  ok  users ${usersResult.action}`);

  for (const raw of schema.filter((c) => c.name !== 'users')) {
    let def = resolveRelations(raw, usersId);
    if (def.name === 'usage_daily' && mode === 'rules') def = { ...def, ...fallback.usage_daily };
    const result = await upsertCollection(api, def);
    done.push(`${def.name} collection ${result.action}`);
    say(`  ok  ${def.name} ${result.action}`);
  }

  await api.patch('/api/settings', { meta: { appName, appURL: appUrl } }, 'save app name and URL');
  done.push(`app name "${appName}" and URL ${appUrl} saved`);
  say('  ok  settings saved');

  // Checklist inputs (read-only checks; failures here never abort the setup).
  let smtpEnabled = false;
  try {
    const settings = await api.get('/api/settings', 'read settings');
    smtpEnabled = Boolean(settings && settings.smtp && settings.smtp.enabled);
  } catch {
    smtpEnabled = false;
  }
  const hook = mode === 'hook' ? await hookDeployed(url) : false;

  const todo = [];
  if (!smtpEnabled) {
    todo.push('SMTP: Admin UI > Settings > Mail settings. Needed for verification and password-reset emails.');
  }
  if (!google) todo.push('Google sign-in: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and run this script again (backend/SETUP.md, step 6).');
  if (mode === 'hook' && !hook) {
    todo.push('Daily limit hook: upload backend/pb_hooks/usage.pb.js and owl_lib.js to the server\'s pb_hooks folder and restart PocketBase.');
    todo.push('   If your host cannot run hooks: run again with PB_USAGE_MODE=rules (weaker fallback, see backend/schema.md).');
  }
  if (mode === 'rules') todo.push('Fallback mode is active: the daily limit relies on collection rules (weaker than the hook).');
  todo.push('Backups: Admin UI > Settings > Backups (schedule daily backups).');

  say('');
  say('Done:');
  for (const line of done) say(`  [x] ${line}`);
  if (mode === 'hook' && hook) say('  [x] daily limit hook is deployed (/api/owl/usage answers)');
  say('');
  say('Still needs you:');
  for (const line of todo) say(`  [ ] ${line}`);
  return { done, todo, hook };
}

// Run only when executed directly (not when imported by a test).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((err) => {
    const message = err instanceof SetupError ? err.message : `Unexpected error: ${err && err.message ? err.message : String(err)}`;
    console.error(redact(`\nSetup failed. ${message}`));
    process.exit(1);
  });
}
