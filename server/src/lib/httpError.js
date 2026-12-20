/** An error that is safe to show to the client, with the status and code to send. */
export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message, fields) =>
  new HttpError(400, 'VALIDATION_FAILED', message, fields);
export const unauthorized = (message = 'Sign in to continue.') =>
  new HttpError(401, 'UNAUTHENTICATED', message);
export const notFound = (message) => new HttpError(404, 'NOT_FOUND', message);
export const conflict = (message, fields) => new HttpError(409, 'CONFLICT', message, fields);
