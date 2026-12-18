import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError, apiRequest, setUnauthorizedHandler } from './client';

afterEach(() => {
  vi.restoreAllMocks();
  setUnauthorizedHandler(null);
});

describe('apiRequest', () => {
  test('adds a bearer token and serializes a JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ endpoint: { id: 'endpoint-1' } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiRequest('/api/endpoints', {
      token: 'jwt-token',
      method: 'POST',
      body: { name: 'Payments' },
    });

    expect(result.endpoint.id).toBe('endpoint-1');
    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers.get('Authorization')).toBe('Bearer jwt-token');
    expect(options.headers.get('Content-Type')).toBe('application/json');
    expect(options.body).toBe('{"name":"Payments"}');
  });

  test('normalizes API errors and clears the session on 401', async () => {
    const logout = vi.fn();
    setUnauthorizedHandler(logout);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }),
      }),
    );

    await expect(apiRequest('/api/endpoints')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Authentication required',
    });
    expect(logout).toHaveBeenCalledOnce();
  });

  test('returns null for successful no-content responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204 }));
    await expect(apiRequest('/api/endpoints/endpoint-1', { method: 'DELETE' })).resolves.toBeNull();
  });

  test('turns network failures into a clear, actionable error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await expect(apiRequest('/api/endpoints')).rejects.toBeInstanceOf(ApiError);
    await expect(apiRequest('/api/endpoints')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
