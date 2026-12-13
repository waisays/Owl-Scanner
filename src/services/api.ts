// api.ts - Small typed client for the Owl Scanner backend (PocketBase REST API).
// Every request has a timeout and every failure becomes an ApiError with a `kind`, so the
// UI can show a translated message ("server not reachable", "wrong password", ...) and a
// retry button. Nothing here throws anything else, and an unreachable server never crashes
// the app: callers decide what to do with the error (offline mode, retry, message).
import { appConfig } from './config';

export type ApiErrorKind =
  | 'notConfigured' // no API URL in the build
  | 'offline' // no connection / DNS / TLS failure
  | 'timeout' // the server did not answer in time
  | 'badRequest' // 400: validation failed (see fieldErrors)
  | 'auth' // 401: missing or expired session, or wrong credentials
  | 'forbidden' // 403
  | 'notFound' // 404
  | 'rateLimit' // 429 (also the daily task limit, see `code`)
  | 'server'; // 5xx or an unreadable answer

/** PocketBase validation codes per field, e.g. { email: 'validation_not_unique' }. */
export type FieldErrors = Record<string, string>;

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly fieldErrors: FieldErrors;
  /** Optional machine code from the server body (e.g. "daily_limit"). */
  readonly code?: string;

  constructor(kind: ApiErrorKind, status = 0, fieldErrors: FieldErrors = {}, code?: string) {
    // The message never contains request data (passwords, tokens), only the kind/status.
    super(`api ${kind}${status ? ` (${status})` : ''}`);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }

  /** True when the problem is the connection, not the request (worth retrying later). */
  get isNetwork(): boolean {
    return this.kind === 'offline' || this.kind === 'timeout' || this.kind === 'notConfigured';
  }
}

export const DEFAULT_TIMEOUT_MS = 15000;

export type ApiRequest = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** JSON body (sent with Content-Type: application/json). */
  body?: unknown;
  /** Session token; sent as the Authorization header. */
  token?: string | null;
  timeoutMs?: number;
};

/** Base URL of the backend; overridable in tests. */
let baseUrl = appConfig.apiUrl;
export function setApiBaseUrl(url: string): void {
  baseUrl = url.replace(/\/+$/, '');
}
export function getApiBaseUrl(): string {
  return baseUrl;
}

const statusKind = (status: number): ApiErrorKind => {
  if (status === 400) return 'badRequest';
  if (status === 401) return 'auth';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 429) return 'rateLimit';
  return 'server';
};

/** Reads PocketBase's `{ data: { field: { code } } }` validation shape. */
function readFieldErrors(body: unknown): FieldErrors {
  const out: FieldErrors = {};
  if (!body || typeof body !== 'object') return out;
  const data = (body as { data?: unknown }).data;
  if (!data || typeof data !== 'object') return out;
  for (const [field, value] of Object.entries(data as Record<string, unknown>)) {
    const code = value && typeof value === 'object' ? (value as { code?: unknown }).code : undefined;
    if (typeof code === 'string') out[field] = code;
  }
  return out;
}

/**
 * Sends one request and returns the parsed JSON (or undefined for 204 / empty bodies).
 * Throws ApiError only.
 */
export async function apiRequest<T>(path: string, req: ApiRequest = {}): Promise<T> {
  if (!baseUrl) throw new ApiError('notConfigured');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, req.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';
  if (req.token) headers.Authorization = req.token;

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: req.method ?? 'GET',
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: controller.signal,
    });
  } catch {
    // fetch only rejects for network problems or our abort.
    throw new ApiError(timedOut ? 'timeout' : 'offline');
  } finally {
    clearTimeout(timer);
  }

  let text = '';
  try {
    text = await response.text();
  } catch {
    throw new ApiError(timedOut ? 'timeout' : 'offline', response.status);
  }
  let body: unknown;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      // A proxy error page (HTML) instead of JSON: treat it as a server problem.
      throw new ApiError('server', response.status);
    }
  }

  if (!response.ok) {
    const code = body && typeof body === 'object' ? (body as { code?: unknown }).code : undefined;
    throw new ApiError(
      statusKind(response.status),
      response.status,
      readFieldErrors(body),
      typeof code === 'string' ? code : undefined,
    );
  }
  return body as T;
}

/** True when the backend answers its health check. Never throws. */
export async function checkServer(timeoutMs = 8000): Promise<boolean> {
  try {
    await apiRequest<unknown>('/api/health', { timeoutMs });
    return true;
  } catch {
    return false;
  }
}
