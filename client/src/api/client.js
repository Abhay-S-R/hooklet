let onUnauthorized = () => {};

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function setUnauthorizedHandler(handler) {
  onUnauthorized = typeof handler === 'function' ? handler : () => {};
}

export async function apiRequest(path, { token, method = 'GET', body, signal } = {}) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Could not reach Hooklet. Check that the server is running.', {
      code: 'NETWORK_ERROR',
    });
  }

  if (response.status === 204) return null;

  let payload;
  try {
    payload = await response.json();
  } catch (_error) {
    payload = null;
  }

  if (!response.ok) {
    if (response.status === 401) onUnauthorized();
    const error = payload?.error;
    throw new ApiError(error?.message || `Request failed (${response.status}).`, {
      status: response.status,
      code: error?.code || 'REQUEST_FAILED',
      details: error?.details,
    });
  }

  return payload;
}
