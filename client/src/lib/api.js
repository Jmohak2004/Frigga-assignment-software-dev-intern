export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
  }
}

const GENERIC_MESSAGE = 'Something went wrong. Try again.';

/** Calls the API and returns its JSON. Every failure becomes an ApiError with a message to show. */
export async function api(method, path, { body, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }

  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (response.ok && payload) return payload;

  const { message = GENERIC_MESSAGE, fields } = payload?.error ?? {};
  throw new ApiError(response.status, message, fields);
}
