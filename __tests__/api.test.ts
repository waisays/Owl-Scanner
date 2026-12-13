// api.test.ts - The backend client turns every failure into a typed ApiError (no crash when
// the server is down), applies its timeout, sends the token and reads validation errors.
import { ApiError, apiRequest, checkServer, setApiBaseUrl } from '../src/services/api';

const json = (status: number, body?: unknown) =>
  Promise.resolve(new Response(body === undefined ? '' : JSON.stringify(body), { status }));

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  setApiBaseUrl('https://pb.test/');
});

async function errorOf(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return e;
    throw e;
  }
  throw new Error('expected an ApiError');
}

describe('apiRequest', () => {
  it('sends JSON, the token and returns the parsed body', async () => {
    fetchMock.mockReturnValueOnce(json(200, { ok: 1 }));
    const result = await apiRequest<{ ok: number }>('/api/x', { method: 'POST', body: { a: 1 }, token: 'tkn' });
    expect(result).toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://pb.test/api/x');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
    expect((init.headers as Record<string, string>).Authorization).toBe('tkn');
  });

  it('returns undefined for 204', async () => {
    fetchMock.mockReturnValueOnce(Promise.resolve(new Response(null, { status: 204 })));
    await expect(apiRequest('/api/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('maps a network failure to offline', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    const err = await errorOf(apiRequest('/api/x'));
    expect(err.kind).toBe('offline');
    expect(err.isNetwork).toBe(true);
  });

  it('maps a slow server to timeout', async () => {
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const err = await errorOf(apiRequest('/api/x', { timeoutMs: 20 }));
    expect(err.kind).toBe('timeout');
  });

  it('reads status kinds, field errors and codes', async () => {
    fetchMock.mockReturnValueOnce(
      json(400, { status: 400, message: 'Failed', data: { email: { code: 'validation_not_unique', message: 'x' } } }),
    );
    const bad = await errorOf(apiRequest('/api/x'));
    expect(bad.kind).toBe('badRequest');
    expect(bad.fieldErrors).toEqual({ email: 'validation_not_unique' });

    fetchMock.mockReturnValueOnce(json(429, { allowed: false, code: 'daily_limit' }));
    const limit = await errorOf(apiRequest('/api/x'));
    expect(limit.kind).toBe('rateLimit');
    expect(limit.code).toBe('daily_limit');

    fetchMock.mockReturnValueOnce(json(401, { message: 'x' }));
    expect((await errorOf(apiRequest('/api/x'))).kind).toBe('auth');
  });

  it('treats an HTML proxy page as a server error', async () => {
    fetchMock.mockReturnValueOnce(Promise.resolve(new Response('<html>502</html>', { status: 502 })));
    expect((await errorOf(apiRequest('/api/x'))).kind).toBe('server');
  });

  it('reports notConfigured without a URL', async () => {
    setApiBaseUrl('');
    expect((await errorOf(apiRequest('/api/x'))).kind).toBe('notConfigured');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('checkServer', () => {
  it('is true for a healthy server and false (never throws) when it is down', async () => {
    fetchMock.mockReturnValueOnce(json(200, { message: 'API is healthy.' }));
    await expect(checkServer()).resolves.toBe(true);
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(checkServer()).resolves.toBe(false);
  });
});
