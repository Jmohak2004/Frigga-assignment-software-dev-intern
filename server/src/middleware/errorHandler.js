import mongoose from 'mongoose';
import { HttpError, notFound } from '../lib/httpError.js';

export function unknownRoute(req, _res, next) {
  next(notFound(`No route for ${req.method} ${req.path}`));
}

function toHttpError(err) {
  if (err instanceof HttpError) return err;
  if (err.type === 'entity.parse.failed') {
    return new HttpError(400, 'INVALID_JSON', 'The request body is not valid JSON.');
  }
  if (err.type === 'entity.too.large') {
    return new HttpError(413, 'BODY_TOO_LARGE', 'The request body is too large.');
  }
  if (
    err instanceof mongoose.mongo.MongoNetworkError ||
    err instanceof mongoose.mongo.MongoServerSelectionError
  ) {
    return new HttpError(503, 'DATABASE_UNAVAILABLE', 'The database is unavailable. Try again.');
  }
  // Remaining body-parser and router errors, such as a malformed URL, carry a 4xx status.
  if (err.status >= 400 && err.status < 500) {
    return new HttpError(err.status, 'BAD_REQUEST', 'The request could not be understood.');
  }
  return new HttpError(500, 'INTERNAL', 'Something went wrong on our side.');
}

// Express recognises error handlers by their four-argument signature.
export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);

  const { status, code, message, fields } = toHttpError(err);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: { code, message, ...(fields && { fields }) } });
}
