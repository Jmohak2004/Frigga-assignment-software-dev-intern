import { rateLimit } from 'express-rate-limit';
import { HttpError } from '../lib/httpError.js';

export function rateLimiter({ windowMinutes, limit, ...options }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new HttpError(429, 'RATE_LIMITED', 'Too many attempts. Wait a few minutes.')),
    ...options,
  });
}
